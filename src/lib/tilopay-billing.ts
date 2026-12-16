import "server-only";
// Tilopay (0042): SOLO para cerrar lo que ya existía. Desde el 16 dic 2026 nada nuevo empieza aquí (todo pago nuevo es de Stripe).
// sweepTilopayRenewals(), en el cron diario, renueva las suscripciones que se abrieron con Tilopay, reintenta hasta 3 veces y
// consulta las compras que quedaron por confirmar. Cuando no quede ninguna fila con provider = 'tilopay', este archivo sobra.
// Regla de oro: solo la respuesta de Tilopay servidor a servidor (cobro o consulta) da acceso, vía activateVerified().
// Llave única (0062, charge-keys.ts): antes de cobrar una renovación se reserva (usuario, inicio del periodo, "tilopay").
// Simulacro (dryRun): previewRenewal() dice qué se cobraría, solo leyendo y sin llamar a Tilopay.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import type { SubscriptionRow } from "@/lib/entitlements";
import { PLANS, type PlanId } from "@/lib/plans";
import { SUB_COLS, activateVerified, syncProfilePlan } from "@/lib/billing";
import { emailOf } from "@/lib/trial-billing";
import { amountMinorFor, discountedMinor } from "@/lib/trial";
import { recordServerError } from "@/lib/monitor/server";
import { estimatePeriodEnd, expectedAmountMinor } from "@/lib/onvo";
import { chargeSavedCard, consultOrder, isPromoOrder, isTilopayConfigured, renewalOrderNumber, tilopayCustomerId, tilopaySubId, type ChargeOutcome } from "@/lib/tilopay";
import { sendPaymentFailed, sendSubscriptionCanceled } from "@/lib/email";
import { errInfo } from "@/lib/security/log";
import { recordPaymentFailed } from "@/lib/pago-fallo-server";
import { type FailKind } from "@/lib/pago-fallo";
import { PENDING_PREFIX, RENEWAL_REVIEW_AFTER_MS, REVIEW_PREFIX, pendingRef, releaseKeyAfter, renewalNext, type RenewalStep } from "@/lib/tilopay-renewal";
import { chargeKeyHeld, periodOf, releaseChargeKey, reserveChargeKey } from "@/lib/charge-keys";
import { readOnly } from "@/lib/supabase/read-only";
import { readAll, type PlannedCharge } from "@/lib/cobros-simulacro";
export { RENEWAL_MAX_ATTEMPTS, renewalNext, type RenewalStep } from "@/lib/tilopay-renewal";

const log = (msg: string, meta?: Record<string, unknown>) => console.info(JSON.stringify({ scope: "tilopay", msg, ...meta }));
const alert = (msg: string, meta?: Record<string, unknown>) => console.error(JSON.stringify({ scope: "tilopay", msg: `ALERTA ${msg}`, ...meta }));
const nowIso = () => new Date().toISOString();
const planName = (p: PlanId | null) => PLANS.find((x) => x.id === p)?.name ?? "Banana Burn";

type ReturnResult = { outcome: "pago_ok" | "confirmando" | "rechazada"; kind?: FailKind };

/** Sin respuesta de Tilopay pasado este tiempo, la orden ya no está en curso (Tilopay la da por error a las 2 horas). */
export const CHECKOUT_ABANDON_MS = 2 * 3600_000;

/**
 * Confirma una compra directa consultando la orden en Tilopay. Aprobada y con el monto esperado: activa y guarda la tarjeta
 * para las renovaciones. Rechazada: la suscripción pendiente vence. Sin respuesta clara: queda pendiente (el cron insiste).
 */
async function confirmCheckout(db: SupabaseClient, order: string, now: Date): Promise<ReturnResult> {
  const subId = tilopaySubId(order);
  const { data } = await db.from("subscriptions").select(SUB_COLS).eq("provider_subscription_id", subId).maybeSingle();
  const sub0 = data as SubscriptionRow | null;
  if (!sub0) return { outcome: "rechazada", kind: "error" };
  if (sub0.status !== "incomplete") return { outcome: "pago_ok" };
  const fail = (code: string) => recordPaymentFailed(db, { userId: sub0.user_id, provider: "tilopay", stage: "confirmacion", code, subId, plan: sub0.plan, billing: sub0.billing }, now);
  const res = await consultOrder(order);
  if (res.state === "declined") {
    await db.from("subscriptions").update({ status: "expired", updated_at: nowIso() }).eq("id", sub0.id).eq("status", "incomplete");
    return { outcome: "rechazada", kind: await fail(res.code ?? "rechazada") };
  }
  if (res.state !== "approved") {
    // Más de 2 horas y Tilopay no conoce la orden: la persona no terminó el pago (cerró la página o la verificación del banco).
    if (now.getTime() - Date.parse(sub0.created_at) > CHECKOUT_ABANDON_MS) await fail(res.why === "sin_orden" ? "abandono" : "sin_confirmar");
    return { outcome: "confirmando", kind: "sin_confirmar" };
  }
  const token = res.token;
  if (token) {
    const { error } = await db.from("payment_methods").upsert({
      user_id: sub0.user_id, provider: "tilopay", provider_customer_id: tilopayCustomerId(sub0.user_id), provider_payment_method_id: token,
      brand: null, last4: null, exp_month: null, exp_year: null, status: "active", disconnected_at: null, updated_at: now.toISOString(),
    }, { onConflict: "user_id" });
    if (error) alert("compra Tilopay aprobada pero no se pudo guardar la tarjeta: no podrá renovarse sola", { userId: sub0.user_id });
  } else alert("compra Tilopay aprobada sin token de tarjeta: no podrá renovarse sola", { userId: sub0.user_id });
  // #357: la orden del pago de hoy con el 50 % se valida contra el monto con descuento (lo calcula el servidor, no el navegador).
  const expectedMinor = isPromoOrder(order) && sub0.plan && sub0.billing === "mes" ? discountedMinor(amountMinorFor(sub0.plan, "mes")) : undefined;
  const r = await activateVerified(db, sub0, {
    periodStart: now.toISOString(), periodEnd: estimatePeriodEnd(now, sub0.billing ?? "mes").toISOString(),
    amountMinor: res.amountMinor, currency: res.currency, reference: order, provider: "tilopay", expectedMinor,
  });
  return r.ok ? { outcome: "pago_ok" } : { outcome: "confirmando" };
}

// ───────────────────────── 3. Renovaciones ─────────────────────────
//
// Nunca se cobra dos veces una renovación: el MISMO UPDATE que reclama la fila (un solo proceso gana) deja la marca
// "por confirmar:<orden>" antes de llamar a Tilopay. Si el proceso se cae (tiempo de la función, error al activar), la
// próxima corrida ve la marca y solo CONSULTA esa orden. La marca se quita al saber el resultado. Más de un día sin
// respuesta: "revisar:<orden>", alerta y fila en app_errors (/admin/salud); se sigue consultando cada 6 horas.

type RenewalRow = SubscriptionRow & { renewal_attempts: number; next_renewal_attempt_at: string | null; last_renewal_error: string | null };
const RENEW_COLS = `${SUB_COLS},renewal_attempts,next_renewal_attempt_at,last_renewal_error`;

export type RenewalStats = { due: number; renewed: number; failed: number; canceled: number; pending: number; checkouts: number; errors: number; planned?: PlannedCharge[] };

type SweepOpts = { deadline?: number; limit?: number; chargeBy?: number; dryRun?: boolean };

/** Cobros por confirmar (aunque la persona haya cancelado después): de ellos, los que tienen marca (pendingRef). */
const pendingDue = (db: SupabaseClient, at: string) => db.from("subscriptions").select(RENEW_COLS).eq("provider", "tilopay").in("status", ["active", "past_due"])
  .not("last_renewal_error", "is", null).lte("next_renewal_attempt_at", at);
/** Renovaciones que vencieron (sin cancelar): de ellas, las que no tienen un cobro por confirmar. */
const renewalsDue = (db: SupabaseClient, at: string) => db.from("subscriptions").select(RENEW_COLS).eq("provider", "tilopay").in("status", ["active", "past_due"]).eq("cancel_at_period_end", false)
  .lte("current_period_end", at).or(`next_renewal_attempt_at.is.null,next_renewal_attempt_at.lte.${at}`);
/** Llave única del cobro (0062): la persona, el inicio del periodo que se cobra y Tilopay. */
const keyOf = (r: RenewalRow) => ({ userId: r.user_id, periodo: periodOf(r.current_period_end!), procesador: "tilopay" as const });

/** Cron diario de renovaciones. dryRun: solo calcula y reporta (planned) con un cliente de solo lectura, sin llamar a Tilopay. */
export async function sweepTilopayRenewals(now = new Date(), opts: SweepOpts = {}): Promise<RenewalStats | null> {
  const out: RenewalStats = { due: 0, renewed: 0, failed: 0, canceled: 0, pending: 0, checkouts: 0, errors: 0 };
  if (!opts.dryRun && !isTilopayConfigured()) return null;
  const db = adminClient();
  if (!db) return null;
  if (opts.dryRun) {
    try {
      out.planned = await planRenewals(readOnly(db), now);
    } catch (e) {
      out.errors++;
      log("simulacro falló", { error: errInfo(e) });
    }
    return out;
  }
  const time = () => !opts.deadline || Date.now() < opts.deadline;
  // Un cobro nuevo puede tardar hasta 20 s: no se empieza si no alcanza el tiempo de la función. Las consultas sí.
  const canCharge = () => time() && (!opts.chargeBy || Date.now() < opts.chargeBy);
  const limit = Math.min(opts.limit ?? 100, 500);
  const at = now.toISOString();
  const count = (res: string | null) => {
    if (res === "renewed") out.renewed++;
    else if (res === "retry") out.failed++;
    else if (res === "cancel") out.canceled++;
    else if (res === "wait") out.pending++;
  };
  try {
    // 1) Cobros por confirmar, aunque la persona haya cancelado después: se resuelven primero (solo consulta).
    const { data: pend, error: e1 } = await pendingDue(db, at).order("next_renewal_attempt_at").limit(limit);
    if (e1) throw new Error(e1.message);
    for (const r of ((pend as RenewalRow[] | null) ?? []).filter((x) => pendingRef(x.last_renewal_error))) {
      if (!time()) break;
      out.due++;
      count(await renewOne(db, r, now, canCharge).catch((e) => { out.errors++; log("renovación falló", { subId: r.id, error: errInfo(e) }); return null; }));
    }
    // 2) Renovaciones que vencieron (sin cancelar).
    const { data, error } = await renewalsDue(db, at).order("current_period_end").limit(limit);
    if (error) throw new Error(error.message);
    for (const r of ((data as RenewalRow[] | null) ?? []).filter((x) => !pendingRef(x.last_renewal_error))) {
      if (!canCharge()) break;
      out.due++;
      count(await renewOne(db, r, now, canCharge).catch((e) => { out.errors++; log("renovación falló", { subId: r.id, error: errInfo(e) }); return null; }));
    }
    // 3) Canceladas por la persona que ya llegaron al fin del periodo: quedan canceladas (con ONVO lo hace su webhook).
    //    Las que tienen un cobro por confirmar esperan a saber el resultado (paso 1).
    const { data: ending } = await db.from("subscriptions").select("id,user_id,last_renewal_error").eq("provider", "tilopay").in("status", ["active", "past_due"]).eq("cancel_at_period_end", true).lte("current_period_end", at).limit(limit);
    for (const e of ((ending as { id: number; user_id: string; last_renewal_error: string | null }[] | null) ?? []).filter((x) => !pendingRef(x.last_renewal_error))) {
      if (!time()) break;
      const { data: done } = await db.from("subscriptions").update({ status: "canceled", next_renewal_attempt_at: null, last_event_at: at, updated_at: at }).eq("id", e.id).eq("cancel_at_period_end", true).in("status", ["active", "past_due"]).select("id");
      if (done?.length) { out.canceled++; await syncProfilePlan(db, e.user_id); }
    }
    // 4) Compras directas pendientes del último día: se vuelve a consultar la orden. 26 horas y no 24: el cron es diario y
    //    una compra de pocos minutos antes de la corrida tiene que entrar en la siguiente. Sin respuesta pasadas 2 horas, se
    //    guarda el motivo (abandono o sin confirmar) para /admin/pagos.
    const { data: inc } = await db.from("subscriptions").select("provider_subscription_id,created_at").eq("provider", "tilopay").eq("status", "incomplete").like("provider_subscription_id", "tlp:bbc-%")
      .gte("created_at", new Date(now.getTime() - 26 * 3600_000).toISOString()).lte("created_at", new Date(now.getTime() - 10 * 60_000).toISOString()).limit(limit);
    for (const s of (inc as { provider_subscription_id: string }[] | null) ?? []) {
      if (!time()) break;
      out.checkouts++;
      await confirmCheckout(db, s.provider_subscription_id.slice(4), now).catch((e) => { out.errors++; log("consulta de compra falló", { error: errInfo(e) }); });
    }
  } catch (e) {
    out.errors++;
    log("barrido de renovaciones falló", { error: errInfo(e) });
  }
  if (out.due || out.checkouts) log("barrido de renovaciones", out);
  return out;
}

/** Reintento inmediato de las renovaciones de una persona (p. ej. justo después de cambiar la tarjeta). Nunca lanza. */
export async function renewDueForUser(userId: string, now = new Date()): Promise<void> {
  const db = adminClient();
  if (!db || !isTilopayConfigured()) return;
  const at = now.toISOString();
  const { data } = await db.from("subscriptions").select(RENEW_COLS).eq("user_id", userId).eq("provider", "tilopay").in("status", ["active", "past_due"])
    .lte("current_period_end", at).lte("next_renewal_attempt_at", at).limit(5);
  for (const r of (data as RenewalRow[] | null) ?? []) {
    if (r.cancel_at_period_end && !pendingRef(r.last_renewal_error)) continue;
    await renewOne(db, r, now, () => true).catch((e) => log("renovación inmediata falló", { subId: r.id, error: errInfo(e) }));
  }
}

async function renewOne(db: SupabaseClient, r: RenewalRow, now: Date, canCharge: () => boolean): Promise<RenewalStep["do"] | "omitido"> {
  if (!r.plan || !r.billing || !r.current_period_end) return "omitido";
  const at = now.toISOString();
  const waiting = pendingRef(r.last_renewal_error);
  if (!waiting && (r.cancel_at_period_end || !canCharge())) return "omitido";
  // Reclamo: un solo proceso gana (los intentos y el próximo intento tienen que seguir igual). Un cobro NUEVO deja en el
  // mismo UPDATE la marca "por confirmar:<orden>" y exige que la persona no haya cancelado.
  const attempt = waiting ? r.renewal_attempts : r.renewal_attempts + 1;
  const order = waiting ?? renewalOrderNumber(r.id, r.current_period_end, attempt);
  const claimFields: Record<string, unknown> = { renewal_attempts: attempt, next_renewal_attempt_at: new Date(now.getTime() + 15 * 60_000).toISOString(), updated_at: at };
  if (!waiting) claimFields.last_renewal_error = `${PENDING_PREFIX}${order}`;
  let claim = db.from("subscriptions").update(claimFields).eq("id", r.id).eq("renewal_attempts", r.renewal_attempts).eq("current_period_end", r.current_period_end);
  claim = r.next_renewal_attempt_at ? claim.eq("next_renewal_attempt_at", r.next_renewal_attempt_at) : claim.is("next_renewal_attempt_at", null);
  if (!waiting) claim = claim.eq("cancel_at_period_end", false);
  const { data: won } = await claim.select("id");
  if (!won?.length) return "omitido";

  const amount = expectedAmountMinor(r.plan, r.billing);
  let outcome: ChargeOutcome["state"] | "sin_tarjeta";
  let reason = "";
  if (waiting) {
    const c = await consultOrder(order);
    outcome = c.state;
    reason = c.state === "declined" ? "rechazado (consulta)" : "sin respuesta de la consulta";
  } else {
    const { data: card } = await db.from("payment_methods").select("provider,provider_payment_method_id,status").eq("user_id", r.user_id).maybeSingle();
    const email = await emailOf(db, r.user_id);
    if (!card || card.provider !== "tilopay" || card.status !== "active" || !email) {
      outcome = "sin_tarjeta";
      reason = "sin tarjeta de Tilopay guardada";
    } else {
      // Llave única (0062) justo antes de cobrar: si ya hay un cobro de este periodo, no se cobra y el intento se devuelve.
      if ((await reserveChargeKey(db, { ...keyOf(r), origen: "renovacion", referencia: order })) !== "reservada") {
        await db.from("subscriptions").update({ renewal_attempts: r.renewal_attempts, last_renewal_error: r.last_renewal_error, next_renewal_attempt_at: new Date(now.getTime() + 3600_000).toISOString(), updated_at: nowIso() }).eq("id", r.id);
        return "omitido";
      }
      const c = await chargeSavedCard({ token: card.provider_payment_method_id as string, email, amountMinor: amount, orderNumber: order });
      outcome = c.state;
      reason = c.state === "declined" ? c.description : c.state === "unknown" ? c.error : "";
    }
  }

  const step = renewalNext(attempt, outcome, now);
  if (releaseKeyAfter(step)) await releaseChargeKey(db, keyOf(r), outcome === "sin_tarjeta" ? "sin tarjeta" : "rechazado");
  if (step.do === "renewed") {
    const start = r.current_period_end;
    const end = estimatePeriodEnd(new Date(start), r.billing).toISOString();
    // activateVerified es idempotente por la orden (payment_events): si se cae aquí, la consulta lo vuelve a activar sin cobrar.
    await activateVerified(db, r, { periodStart: start, periodEnd: end, amountMinor: amount, currency: "USD", reference: order, provider: "tilopay", auto: true });
    await db.from("subscriptions").update({ renewal_attempts: 0, next_renewal_attempt_at: null, last_renewal_error: null, updated_at: nowIso() }).eq("id", r.id);
    log("renovación cobrada", { userId: r.user_id, subId: r.id });
    return "renewed";
  }
  if (step.do === "wait") {
    // Más de un día sin respuesta: revisión del equipo (se sigue consultando cada 6 horas, nunca se cobra de nuevo).
    const stuck = now.getTime() - Date.parse(r.current_period_end) > RENEWAL_REVIEW_AFTER_MS;
    await db.from("subscriptions").update({
      next_renewal_attempt_at: stuck ? new Date(now.getTime() + 6 * 3600_000).toISOString() : step.nextAt,
      last_renewal_error: `${stuck ? REVIEW_PREFIX : PENDING_PREFIX}${order}`, updated_at: nowIso(),
    }).eq("id", r.id);
    alert(stuck ? "renovación Tilopay sin confirmar hace más de un día: revisar en el portal de Tilopay" : "renovación Tilopay por confirmar", { subId: r.id, order });
    if (stuck) recordServerError("pagos/renovacion-por-confirmar", "renewal_review");
    return "wait";
  }
  const pn = planName(r.plan);
  if (step.do === "retry") {
    await db.from("subscriptions").update({ status: "past_due", next_renewal_attempt_at: step.nextAt, last_renewal_error: reason.slice(0, 300) || "rechazado", last_event_at: nowIso(), updated_at: nowIso() }).eq("id", r.id);
    await syncProfilePlan(db, r.user_id);
    await sendPaymentFailed({ userId: r.user_id, plan: pn, amount: amount / 100, currency: "USD", reference: `${order}:rechazo`, retryDate: step.nextAt, updateUrl: "/app/suscripcion#tarjeta" }).catch(() => null);
    log("renovación rechazada", { userId: r.user_id, subId: r.id, attempt });
    return "retry";
  }
  await db.from("subscriptions").update({ status: "canceled", cancel_at_period_end: false, canceled_at: nowIso(), next_renewal_attempt_at: null, last_renewal_error: reason.slice(0, 300) || "rechazado", last_event_at: nowIso(), updated_at: nowIso() }).eq("id", r.id);
  await syncProfilePlan(db, r.user_id);
  await sendSubscriptionCanceled({ userId: r.user_id, plan: pn, accessUntil: r.current_period_end, subscriptionId: r.provider_subscription_id ?? undefined }).catch(() => null);
  log("renovación cancelada tras los reintentos", { userId: r.user_id, subId: r.id });
  return "cancel";
}

// ───────────────────────── Simulacro (dryRun) ─────────────────────────

/** Todas las renovaciones que tocaría el barrido (sin el límite de una corrida), solo leyendo. */
async function planRenewals(db: SupabaseClient, now: Date): Promise<PlannedCharge[]> {
  const at = now.toISOString();
  const out: PlannedCharge[] = [];
  for (const r of (await readAll<RenewalRow>((a, b) => pendingDue(db, at).order("id").range(a, b))).filter((x) => pendingRef(x.last_renewal_error))) {
    const p = await previewRenewal(db, r);
    if (p) out.push(p);
  }
  for (const r of (await readAll<RenewalRow>((a, b) => renewalsDue(db, at).order("id").range(a, b))).filter((x) => !pendingRef(x.last_renewal_error))) {
    const p = await previewRenewal(db, r);
    if (p) out.push(p);
  }
  return out;
}

/** Lo que haría renewOne con esta fila, SOLO leyendo: sin reclamarla, sin leer el correo y sin llamar a Tilopay. */
export async function previewRenewal(db: SupabaseClient, r: RenewalRow): Promise<PlannedCharge | null> {
  if (!r.plan || !r.billing || !r.current_period_end) return null;
  const waiting = pendingRef(r.last_renewal_error);
  if (!waiting && r.cancel_at_period_end) return null;
  const amount = expectedAmountMinor(r.plan, r.billing);
  const p: PlannedCharge = {
    userId: r.user_id, fila: r.id, origen: "renovacion", procesador: "tilopay", plan: r.plan, billing: r.billing, montoMinor: amount, montoEsperadoMinor: amount,
    promo50: false, periodo: periodOf(r.current_period_end), accion: "cobrar", motivo: null, cortesia: false, temporadaIncluida: r.billing === "anual",
  };
  if (waiting) return { ...p, accion: "consultar", motivo: "por confirmar" };
  const { data: card } = await db.from("payment_methods").select("provider,status").eq("user_id", r.user_id).maybeSingle();
  if (!card || card.provider !== "tilopay" || card.status !== "active") return { ...p, accion: "omitir", motivo: "sin_tarjeta" };
  const held = await chargeKeyHeld(db, keyOf(r));
  if (held === null) return { ...p, accion: "omitir", motivo: "sin_llaves_0062" };
  if (held) return { ...p, accion: "omitir", motivo: "llave_ocupada" };
  return p;
}
