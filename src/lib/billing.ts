import "server-only";
// Planes pagados (servidor) + Supabase con service_role. Los cobros los hace Stripe (stripe-billing.ts y trial-billing.ts).
// Regla de oro: solo un cobro que Stripe confirmó servidor a servidor sube a un usuario a plan pagado (activateVerified).
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import type { Viewer } from "@/lib/supabase/server";
import type { SubscriptionRow } from "@/lib/entitlements";
import { PLANS, type Billing, type PlanId } from "@/lib/plans";
import { sendPaymentReceipt, sendSubscriptionCanceled } from "@/lib/email";
import { markCardsPaid } from "@/lib/card-fingerprint";
import { recordServerError } from "@/lib/monitor/server";
import { sendChargeSubscribe } from "@/lib/meta-capi";
import { purchaseEventId } from "@/lib/meta-pixel";
import { payNowFor } from "@/lib/card-required";
import { GUARANTEE_DAYS } from "@/lib/garantia";
import { estimatePeriodEnd, expectedAmountMinor, profilePlanFor } from "@/lib/plan-period";
import type { PayProvider } from "@/lib/pay-provider";

export const SUB_COLS = "id,user_id,provider,provider_customer_id,provider_subscription_id,status,price_id,plan,billing,cancel_at_period_end,canceled_at,current_period_start,current_period_end,created_at";

export class BillingError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

function admin(): SupabaseClient {
  const a = adminClient();
  if (!a) throw new BillingError("Pagos no configurados: falta SUPABASE_SERVICE_ROLE_KEY.", 503);
  return a;
}

const log = (msg: string, meta?: Record<string, unknown>) => console.info(JSON.stringify({ scope: "pagos", msg, ...meta }));

// ───────────────────────── Cancelación ─────────────────────────

/** Cancela al final del periodo: no se cobra la próxima renovación y conserva el acceso hasta current_period_end. */
export async function cancelAtPeriodEnd(v: Viewer, reason?: string): Promise<{ endsAt: string | null }> {
  return cancelAtPeriodEndFor(v.id, reason);
}

/** Igual que cancelAtPeriodEnd, por id de cuenta (el panel del superadmin, 0056). */
export async function cancelAtPeriodEndFor(userId: string, reason?: string): Promise<{ endsAt: string | null }> {
  const v = { id: userId };
  const db = admin();
  const { data: rows } = await db.from("subscriptions").select(SUB_COLS).eq("user_id", v.id).in("status", ["active", "trialing", "past_due"]).eq("cancel_at_period_end", false);
  const subs = (rows as SubscriptionRow[] | null) ?? [];
  if (!subs.length) throw new BillingError("No tienes una suscripción activa para cancelar.", 404);
  let endsAt: string | null = null;
  for (const r of subs) {
    await db.from("subscriptions").update({ cancel_at_period_end: true, canceled_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", r.id);
    await recordAppEvent(db, `app.cancel_requested:${r.provider_subscription_id ?? r.id}`, "app.cancel_requested", v.id, r.provider_subscription_id, { reason: reason?.slice(0, 200) ?? null });
    if (r.current_period_end && (!endsAt || r.current_period_end > endsAt)) endsAt = r.current_period_end;
    // #326: confirmación por correo con la fecha hasta la que tiene acceso y cómo volver.
    await sendSubscriptionCanceled({ userId: v.id, plan: planName(r.plan), accessUntil: r.current_period_end, byUser: true, subscriptionId: `${r.provider_subscription_id ?? r.id}:pedido` }).catch(() => null);
  }
  log("cancelación al final del periodo", { userId: v.id, endsAt });
  return { endsAt };
}

export async function recordAppEvent(db: SupabaseClient, key: string, type: string, userId: string, subId: string | null, payload: Record<string, unknown>) {
  const { error } = await db.from("payment_events").insert({ event_key: key, type, user_id: userId, provider_subscription_id: subId, status: "processed", payload, processed_at: new Date().toISOString() });
  if (error && !/duplicate|unique/i.test(error.message)) log("no se pudo registrar evento de app", { key, error: error.message });
}

// ───────────────────────── Activación ─────────────────────────

async function setProfilePlan(db: SupabaseClient, userId: string, plan: "entreno" | "completo" | "free") {
  const { error } = await db.from("profiles").update({ plan }).eq("id", userId);
  if (error) throw new Error(`profiles.plan: ${error.message}`);
}

/**
 * Recalcula el plan del perfil a partir de TODAS sus suscripciones y cortesías vigentes (el mejor plan gana).
 * Los regalos y recompensas por referidos (0025) no cuentan: la app y la base los leen directo de comp_grants, y si
 * subieran el plan del perfil nadie lo bajaría al vencer.
 */
export async function syncProfilePlan(db: SupabaseClient, userId: string) {
  const now = new Date().toISOString();
  const [{ data }, { data: comps }] = await Promise.all([
    db.from("subscriptions").select(SUB_COLS).eq("user_id", userId),
    db.from("comp_grants").select("*").eq("user_id", userId).is("revoked_at", null).gt("expires_at", now).lte("starts_at", now),
  ]);
  const legacy = ((comps as { plan: string; source?: string | null }[] | null) ?? []).filter((c) => !c.source || c.source === "cortesia");
  const plans: string[] = [...((data as SubscriptionRow[] | null) ?? []).map((r) => profilePlanFor(r)), ...legacy.map((c) => c.plan)];
  const plan = plans.includes("completo") ? "completo" : plans.includes("entreno") ? "entreno" : "free";
  await setProfilePlan(db, userId, plan);
  return plan;
}

/** Al activarse un plan nuevo, cancela los demás del usuario (cambio de plan). */
async function cancelOthers(db: SupabaseClient, keep: SubscriptionRow) {
  const { data } = await db.from("subscriptions").select(SUB_COLS).eq("user_id", keep.user_id).neq("id", keep.id).in("status", ["active", "trialing", "past_due", "incomplete"]);
  const now = Date.now();
  for (const r of (data as SubscriptionRow[] | null) ?? []) {
    // Un plan PAGADO hace poco se reemplaza (dos cobros casi juntos: compra directa y cobro de la tarjeta, o dos pestañas):
    // el equipo revisa si corresponde un reembolso. Queda en los registros y en app_errors (/admin/salud).
    const paidRecently = r.status !== "incomplete" && !!r.current_period_start && now - Date.parse(r.current_period_start) < 3 * 864e5 && !!r.current_period_end && Date.parse(r.current_period_end) > now + 864e5;
    if (paidRecently) {
      console.error(JSON.stringify({ scope: "pagos", msg: "ALERTA plan pagado hace menos de 3 días reemplazado por otro: revisar reembolso", userId: keep.user_id, replaced: r.provider_subscription_id, by: keep.provider_subscription_id }));
      recordServerError("pagos/reembolso", "refund_review");
    }
    await db.from("subscriptions").update({ status: r.status === "incomplete" ? "expired" : "canceled", cancel_at_period_end: false, canceled_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", r.id);
    log("plan anterior reemplazado", { userId: keep.user_id, replaced: r.provider_subscription_id, by: keep.provider_subscription_id });
  }
}

async function activate(db: SupabaseClient, row: SubscriptionRow, a: { periodStart: string | null; periodEnd: string | null; customerId: string | null }) {
  const now = new Date();
  const start = a.periodStart ?? row.current_period_start ?? now.toISOString();
  const end = a.periodEnd ?? estimatePeriodEnd(new Date(start), row.billing ?? "mes").toISOString();
  // Eventos fuera de orden: nunca retrocedemos el fin de periodo.
  const keepEnd = row.current_period_end && row.current_period_end > end ? row.current_period_end : end;
  const { error } = await db.from("subscriptions").update({
    status: "active", current_period_start: start, current_period_end: keepEnd,
    provider_customer_id: a.customerId ?? row.provider_customer_id, last_event_at: now.toISOString(), updated_at: now.toISOString(),
  }).eq("id", row.id);
  if (error) throw new Error(`subscriptions: ${error.message}`);
  const updated = { ...row, status: "active", current_period_end: keepEnd };
  await cancelOthers(db, updated);
  // Primer cobro de la prueba (0026): queda cobrado; o, si pagó por otro lado, el cobro programado ya no se hace.
  const { trialOnActivated } = await import("@/lib/trial-billing");
  await trialOnActivated(db, row);
  const plan = await syncProfilePlan(db, row.user_id);
  // 0045: sus tarjetas quedan como "ya pagó" (la promoción del primer mes no vuelve con la misma tarjeta en otra cuenta).
  await markCardsPaid(db, row.user_id);
  await referralPaid(db, row.user_id, row.billing === "anual");
  return plan;
}

/**
 * Referidos (0064): el primer cobro verificado de un plan (mensual o anual) hace que la persona referida
 * cuente para quien la invitó; si es anual, puede subir la recompensa de 1 mes a un trimestre. Va después de markCardsPaid
 * para que la base compare tarjetas. Idempotente en la base (renovaciones y reintentos no suman). Nunca hace fallar el cobro.
 */
async function referralPaid(db: SupabaseClient, userId: string, annual: boolean) {
  const { data, error } = await db.rpc("referral_paid", { p_user: userId, p_annual: annual });
  if (error && !["PGRST202", "42883"].includes(error.code ?? "")) log("referidos: no se pudo anotar el pago", { userId, code: error.code ?? null });
  else if (data && data !== "sin_referido") log("referidos: pago", { userId, annual, result: String(data) });
}

/**
 * Valida el cobro informado por Stripe contra el precio del servidor (plans.ts). Pura y testeada.
 * - Moneda distinta de USD o monto menor al esperado: no se activa.
 * - Monto mayor (p. ej. impuestos): se activa con nota.
 * - Sin monto informado: se activa (el cobro ya viene verificado y el monto lo puso el servidor).
 */
export function checkPaidAmount(row: { plan: PlanId | null; billing: Billing | null }, amountMinor: number | null, currency: string | null, expectedMinor?: number | null): { ok: boolean; note?: string } {
  if (currency && currency.toUpperCase() !== "USD") return { ok: false, note: `moneda ${currency} (se esperaba USD)` };
  if (!row.plan || !row.billing || amountMinor === null) return { ok: true };
  // `expectedMinor`: solo el primer cobro con el 50 % del primer mes (0043), calculado por el servidor desde trial_charges.
  const expected = expectedMinor ?? expectedAmountMinor(row.plan, row.billing);
  if (amountMinor < expected) return { ok: false, note: `monto ${amountMinor} < ${expected} centavos USD de plans.ts` };
  if (amountMinor > expected) return { ok: true, note: `monto ${amountMinor} > ${expected} centavos USD de plans.ts (revisa el cobro en Stripe)` };
  return { ok: true };
}

const planName = (p: PlanId | null) => PLANS.find((x) => x.id === p)?.name ?? "Banana Burn";
const paidMinor = (row: SubscriptionRow) => (row.plan && row.billing ? expectedAmountMinor(row.plan, row.billing) : 0);

/**
 * Activa (o renueva) una suscripción con un cobro YA verificado servidor a servidor (la respuesta de
 * Stripe o su consulta). Valida el monto contra plans.ts, deja el evento en payment_events (idempotente
 * por `reference`), cancela los otros planes, cierra el cobro de la prueba, recalcula el plan y manda el recibo.
 */
export async function activateVerified(db: SupabaseClient, row: SubscriptionRow, a: { periodStart: string; periodEnd: string; amountMinor: number | null; currency: string | null; reference: string; provider: PayProvider; expectedMinor?: number | null; auto?: boolean }): Promise<{ ok: boolean; plan?: string; note?: string }> {
  const check = checkPaidAmount(row, a.amountMinor, a.currency, a.expectedMinor);
  const key = `${a.provider}.charge.approved:${a.reference}`;
  const ins = await db.from("payment_events").insert({
    provider: a.provider, event_key: key, type: "charge.approved", user_id: row.user_id, provider_subscription_id: row.provider_subscription_id,
    amount_minor: a.amountMinor, currency: a.currency, period_start: a.periodStart, period_end: a.periodEnd, status: "received", payload: { reference: a.reference },
  }).select("id").single();
  if (ins.error) {
    const { data: prev } = await db.from("payment_events").select("id,status").eq("event_key", key).maybeSingle();
    if (prev?.status === "processed") return { ok: true, note: "duplicado" };
    if (!prev) throw new Error(`payment_events: ${ins.error.message}`);
  }
  const done = async (status: "processed" | "ignored", note: string | null) => { await db.from("payment_events").update({ status, note, processed_at: new Date().toISOString() }).eq("event_key", key); };
  if (!check.ok) {
    console.error(JSON.stringify({ scope: "pagos", msg: "ALERTA monto inválido: no se activa", provider: a.provider, userId: row.user_id, subscriptionId: row.provider_subscription_id, note: check.note }));
    await done("ignored", `NO ACTIVADA: ${check.note}`);
    return { ok: false, note: check.note };
  }
  // Renovación: el periodo nuevo empieza donde terminó el anterior (activate nunca retrocede el fin).
  const plan = await activate(db, row, { periodStart: a.periodStart, periodEnd: a.periodEnd, customerId: null });
  await notifyPaid(db, a.provider, row, a.amountMinor, a.currency, a.periodEnd, a.reference, a.expectedMinor != null && row.plan && row.billing ? expectedAmountMinor(row.plan, row.billing) / 100 : null);
  await done("processed", check.note ? `${check.note}, plan=${plan}` : `plan=${plan}`);
  // Subscribe a Meta una vez por cobro (un duplicado ya salió arriba). Cobro automático (prueba, primer mes, renovación):
  // event_id por cobro. Pago de hoy: event_id de la suscripción, igual al del píxel.
  const eventId = a.auto || !row.provider_subscription_id ? key : purchaseEventId(row.provider_subscription_id);
  await sendChargeSubscribe({ userId: row.user_id, amountMinor: a.amountMinor ?? a.expectedMinor ?? paidMinor(row), eventId });
  log("cobro verificado activado", { provider: a.provider, userId: row.user_id, subscriptionId: row.provider_subscription_id, plan });
  return { ok: true, plan };
}

/**
 * Todo pago verificado pasa por aquí (pago de hoy, primer cobro, renovaciones y anuales): recibo por correo
 * (idempotente por referencia) y comisión del referidor si la persona llegó con un enlace de referidor (0051, idempotente por
 * pago). Nunca bloquea el cobro.
 */
/** #357: el recibo del primer pago de una cuenta del pago desde el día 1 dice hasta cuándo vale la garantía de 7 días. */
async function firstPaidGuarantee(db: SupabaseClient, userId: string): Promise<string | null> {
  const { data: prof } = await db.from("profiles").select("created_at").eq("id", userId).maybeSingle();
  if (!payNowFor((prof?.created_at as string | undefined) ?? null)) return null;
  const { data: subs } = await db.from("subscriptions").select("status").eq("user_id", userId);
  const paid = (subs ?? []).filter((s) => s.status !== "incomplete" && s.status !== "expired").length;
  return paid <= 1 ? new Date(Date.now() + GUARANTEE_DAYS * 86_400_000).toISOString() : null;
}

async function notifyPaid(db: SupabaseClient, provider: PayProvider, row: SubscriptionRow, amountMinor: number | null, currency: string | null, periodEnd: string | null, reference: string, promoFull: number | null = null) {
  const amount = amountMinor != null ? amountMinor / 100 : row.plan && row.billing ? expectedAmountMinor(row.plan, row.billing) / 100 : 0;
  const guaranteeUntil = await firstPaidGuarantee(db, row.user_id).catch(() => null);
  await sendPaymentReceipt({ userId: row.user_id, plan: planName(row.plan), amount, currency: currency ?? "USD", reference, nextCharge: periodEnd, promoFull, guaranteeUntil }).catch(() => {});
  const { affiliateOnPaid } = await import("@/lib/affiliates-server");
  await affiliateOnPaid(db, { userId: row.user_id, provider, reference, amountMinor, currency, plan: row.plan, billing: row.billing }).catch(() => "error");
  // Aviso al dueño (0059): idempotente por referencia; nunca bloquea el cobro.
  try {
    const { enqueueAdminEvent, kickAdminDispatch } = await import("@/lib/admin-avisos-server");
    const { paymentKey } = await import("@/lib/admin-avisos");
    await enqueueAdminEvent(db, { key: paymentKey(provider, reference), kind: "pago", userId: row.user_id, amountMinor: amountMinor ?? Math.round(amount * 100), currency: currency ?? "USD", data: { plan: row.plan, billing: row.billing, provider } });
    await kickAdminDispatch();
  } catch { /* sin aviso */ }
}
