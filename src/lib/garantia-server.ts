// #357: pedir la garantía de 7 días (Mi plan) y marcarla como reembolsada (/admin/pagos). service_role solo aquí.
// Pedirla corta el plan en el momento (sin más cobros ni acceso) y deja la solicitud; el dinero lo devuelve el equipo a mano
// en el panel del procesador, porque desde la app no se mueve dinero.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import type { Viewer } from "@/lib/supabase/server";
import { BillingError, isIntroSub, recordAppEvent, syncProfilePlan, SUB_COLS } from "@/lib/billing";
import { OnvoError, cancelSubscription } from "@/lib/onvo";
import { amountMinorFor } from "@/lib/trial";
import { guaranteeFor, type GuaranteeRequest, type GuaranteeSub } from "@/lib/garantia";
import { enqueueAdminEvent, kickAdminDispatch } from "@/lib/admin-avisos-server";
import { notifyInApp } from "@/lib/email";
import type { Billing, PlanId } from "@/lib/plans";

const log = (msg: string, meta?: Record<string, unknown>) => console.info(JSON.stringify({ scope: "garantia", msg, ...meta }));
const NOT_READY = "No pudimos registrar tu solicitud. Escríbenos a hola@bananaburn.app y la atendemos hoy.";

function db(): SupabaseClient {
  const d = adminClient();
  if (!d) throw new BillingError(NOT_READY, 503);
  return d;
}

/** Lo que Mi plan necesita para mostrar el botón (o el estado de la solicitud). */
export async function loadGuarantee(sb: SupabaseClient, userId: string, createdAt: string | null, now = new Date()) {
  const [{ data: subs }, { data: req }] = await Promise.all([
    sb.from("subscriptions").select("id,status,created_at,provider,plan,billing,provider_subscription_id").eq("user_id", userId),
    sb.from("refund_requests").select("status,requested_at").eq("user_id", userId).maybeSingle(),
  ]);
  return guaranteeFor({ createdAt, subs: (subs as GuaranteeSub[] | null) ?? [], request: (req as GuaranteeRequest) ?? null, now });
}

/** Monto del primer cobro: el que guardó el cobro de la tarjeta (con su 50 %), o el precio del plan si no lo hay. */
async function paidAmount(d: SupabaseClient, userId: string, plan: PlanId, billing: Billing, subRef: string | null = null): Promise<number> {
  // #357: pagado en la página de Tilopay (sin trial_charges): el monto verificado de ese cobro.
  if (subRef) {
    const { data: ev } = await d.from("payment_events").select("amount_minor").eq("provider_subscription_id", subRef).eq("type", "charge.approved").eq("status", "processed").order("id", { ascending: true }).limit(1);
    const m = Number((ev as { amount_minor: number | null }[] | null)?.[0]?.amount_minor ?? 0);
    if (m > 0) return m;
  }
  const { data } = await d.from("trial_charges").select("amount_minor,plan,billing,status").eq("user_id", userId).maybeSingle();
  const r = data as { amount_minor: number; plan: string; billing: string; status: string } | null;
  return r && r.status === "succeeded" && r.plan === plan && r.billing === billing && r.amount_minor > 0 ? r.amount_minor : amountMinorFor(plan, billing);
}

export async function requestGuarantee(v: Viewer, reason?: string | null, now = new Date()): Promise<{ amountMinor: number }> {
  const d = db();
  const { data: prof } = await d.from("profiles").select("created_at").eq("id", v.id).maybeSingle();
  const g = await loadGuarantee(d, v.id, (prof?.created_at as string | undefined) ?? null, now);
  if (g.state === "pedida") throw new BillingError("Ya pediste tu devolución. Te escribimos cuando quede hecha.", 409);
  if (g.state !== "disponible") throw new BillingError("La garantía de 7 días ya no aplica a tu plan. Si crees que es un error, escríbenos a hola@bananaburn.app.", 400);
  const { data: rows } = await d.from("subscriptions").select(SUB_COLS).eq("id", g.sub.id).maybeSingle();
  const sub = rows as { id: number; provider: string; provider_subscription_id: string | null; plan: PlanId | null; billing: Billing | null } | null;
  if (!sub || !sub.plan || !sub.billing) throw new BillingError(NOT_READY, 500);
  const provider = sub.provider === "tilopay" || sub.provider === "stripe" ? sub.provider : "onvo";
  // Tilopay y Stripe (0081): el monto verificado de ese cobro. El equipo devuelve en el panel de ese procesador.
  const amountMinor = await paidAmount(d, v.id, sub.plan, sub.billing, provider !== "onvo" ? sub.provider_subscription_id : null);
  const at = now.toISOString();

  // Primero la solicitud: si no queda registrada, no se corta nada (y la única por cuenta frena un doble toque).
  const ins = await d.from("refund_requests").insert({
    user_id: v.id, subscription_id: sub.id, provider, reference: sub.provider_subscription_id, plan: sub.plan, billing: sub.billing,
    amount_minor: amountMinor, paid_at: g.paidAt, reason: reason?.trim().slice(0, 300) || null, requested_at: at, status: "pendiente",
  });
  if (ins.error) {
    if (/duplicate|unique/i.test(ins.error.message)) throw new BillingError("Ya pediste tu devolución. Te escribimos cuando quede hecha.", 409);
    log("no se pudo guardar la solicitud", { userId: v.id, code: (ins.error as { code?: string }).code ?? null });
    throw new BillingError(NOT_READY, 503);
  }

  // Sin más cobros: en ONVO la suscripción recurrente se cancela allá; Tilopay y el primer mes con 50 % los renovamos nosotros.
  if (sub.provider_subscription_id && provider === "onvo" && !isIntroSub(sub.provider_subscription_id)) {
    try { await cancelSubscription(sub.provider_subscription_id); } catch (e) {
      if (!(e instanceof OnvoError && e.status === 404)) log("no se pudo cancelar en ONVO: queda para el equipo", { userId: v.id, subscriptionId: sub.provider_subscription_id });
    }
  }
  await d.from("subscriptions").update({ status: "canceled", cancel_at_period_end: true, canceled_at: at, current_period_end: at, updated_at: at }).eq("id", sub.id);
  await syncProfilePlan(d, v.id);
  await recordAppEvent(d, `app.guarantee_requested:${sub.provider_subscription_id ?? sub.id}`, "app.guarantee_requested", v.id, sub.provider_subscription_id, { amount_minor: amountMinor, reason: reason?.slice(0, 200) ?? null });
  await enqueueAdminEvent(d, { key: `garantia:${v.id}`, kind: "sistema", userId: v.id, amountMinor, currency: "USD", data: { motivo: "garantia", plan: sub.plan, billing: sub.billing, provider } });
  await kickAdminDispatch();
  await notifyInApp(v.id, { kind: "garantia", title: "Recibimos tu solicitud de devolución", body: `Te devolvemos $${(amountMinor / 100).toFixed(2)} a la misma tarjeta. Según tu banco, puede tardar de 5 a 10 días hábiles en verse.`, url: "/app/suscripcion" }).catch(() => false);
  log("garantía pedida", { userId: v.id, subscriptionId: sub.id, amountMinor, provider });
  return { amountMinor };
}

/** /admin/pagos: el equipo ya devolvió el dinero en el panel del procesador (o la rechaza con un motivo). */
export async function resolveGuarantee(id: number, by: string, status: "reembolsado" | "rechazado", note: string | null, now = new Date()) {
  const d = db();
  const { data, error } = await d.from("refund_requests").update({ status, resolved_at: now.toISOString(), resolved_by: by, note: note?.slice(0, 300) || null }).eq("id", id).eq("status", "pendiente").select("user_id,amount_minor").maybeSingle();
  if (error) throw new BillingError("No pudimos actualizar la solicitud.", 500);
  if (!data) throw new BillingError("Esa solicitud ya estaba resuelta.", 409);
  if (status === "reembolsado") {
    await notifyInApp(data.user_id as string, { kind: "garantia", title: "Tu devolución quedó hecha", body: `Devolvimos $${(Number(data.amount_minor) / 100).toFixed(2)} a tu tarjeta. Según tu banco, puede tardar unos días en verse. Cuando quieras volver, tu plan te espera.`, url: "/app/suscripcion" }).catch(() => false);
  }
  return data;
}
