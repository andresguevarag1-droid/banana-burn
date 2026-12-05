import "server-only";
// Stripe (0081): tarjetas de fuera de Costa Rica, Apple Pay y Google Pay, cuenta de Atlas Solutions CR LLC. Servidor, service_role.
// Mismo motor que Tilopay (tilopay-billing.ts), con las mismas reglas:
//   1. startStripePayToday(): pago desde el día 1. Guarda el consentimiento, crea la suscripción "incomplete" y un
//      PaymentIntent que guarda la tarjeta. El navegador lo confirma con el formulario de Stripe (el número nunca pasa por aquí).
//   2. confirmStripePayment(): CONSULTA el PaymentIntent en Stripe (nunca le creemos al navegador). Aprobado y con el monto
//      esperado: guarda la tarjeta para renovar y activa con activateVerified() (idempotente por la orden).
//      El webhook firmado (payment_intent.succeeded) llama lo mismo: si la persona cierra la página, igual se activa.
//   3. sweepStripeRenewals(): cron diario. Cobra con la tarjeta guardada al vencer; rechazo → past_due y reintento diario
//      (3 intentos) → cancelación. La llave única (0062) y la marca "por confirmar:<orden>" evitan cobrar dos veces; repetir
//      la orden en Stripe (Idempotency-Key) devuelve el mismo cobro, así se "consulta".
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import type { Viewer } from "@/lib/supabase/server";
import type { SubscriptionRow } from "@/lib/entitlements";
import { PLANS, type Billing, type PlanId } from "@/lib/plans";
import { BillingError, SUB_COLS, activateVerified, recordAppEvent, syncProfilePlan } from "@/lib/billing";
import { cardSaveContext, checkConsent, promoBeforeCard, recordConsent, type Consent } from "@/lib/trial-billing";
import { amountMinorFor, discountedMinor } from "@/lib/trial";
import { estimatePeriodEnd, expectedAmountMinor, profilePlanFor } from "@/lib/onvo";
import {
  StripeError, chargeSavedCard, createCustomer, createPayTodayIntent, getPaymentIntent, intentOutcome, isPromoOrder, isStripeConfigured, isStripeTestMode,
  orderFromSubId, payTodayOrder, publishableKey, renewalOrder, stripeOfferedTo, stripeSubId, type ChargeOutcome, type SavedStripeCard, type StripeEvent,
} from "@/lib/stripe";
import { recordPaymentFailed } from "@/lib/pago-fallo-server";
import { failKind, type FailKind } from "@/lib/pago-fallo";
import { sendPaymentFailed, sendSubscriptionCanceled } from "@/lib/email";
import { recordServerError } from "@/lib/monitor/server";
import { errInfo } from "@/lib/security/log";
import { PENDING_PREFIX, RENEWAL_REVIEW_AFTER_MS, REVIEW_PREFIX, pendingRef, releaseKeyAfter, renewalNext, type RenewalStep } from "@/lib/tilopay-renewal";
import { periodOf, releaseChargeKey, reserveChargeKey } from "@/lib/charge-keys";

const log = (msg: string, meta?: Record<string, unknown>) => console.info(JSON.stringify({ scope: "stripe", msg, ...meta }));
const alert = (msg: string, meta?: Record<string, unknown>) => console.error(JSON.stringify({ scope: "stripe", msg: `ALERTA ${msg}`, ...meta }));
const nowIso = () => new Date().toISOString();
const planName = (p: PlanId | null) => PLANS.find((x) => x.id === p)?.name ?? "Banana Burn";

function admin(): SupabaseClient {
  const a = adminClient();
  if (!a) throw new BillingError("Pagos no configurados: falta SUPABASE_SERVICE_ROLE_KEY.", 503);
  return a;
}

const NOT_READY = "Los pagos con tarjetas de otros países aún no están activos.";

// ───────────────────────── 1. Pago de hoy ─────────────────────────

export type PayTodayStart = { clientSecret: string; publishableKey: string; amountMinor: number; order: string; test: boolean };

/**
 * #357 con Stripe: solo para una cuenta nueva que empieza su plan pagando hoy (la bienvenida). Cambiar la tarjeta de un plan
 * que ya se cobra con ONVO/Tilopay sigue por su procesador.
 */
export async function startStripePayToday(v: Viewer, plan: PlanId, billing: Billing, consent: Consent, now = new Date()): Promise<PayTodayStart> {
  if (!isStripeConfigured() || !stripeOfferedTo(v.role)) throw new BillingError(NOT_READY, 503);
  if (!v.email) throw new BillingError("Tu cuenta no tiene correo. Escríbenos a soporte.", 400);
  const db = admin();
  const ctx = await cardSaveContext(db, v, now, "stripe");
  if (!(ctx.mode === "trial" && ctx.plan.do === "create" && ctx.plan.kind === "inmediato")) throw new BillingError("Con tu plan actual, cambia la tarjeta desde Mi plan.", 409);
  const promo = await promoBeforeCard(db, v.id, ctx.plan, ctx.row);
  checkConsent(consent, plan, billing, promo);
  const withPromo = promo !== null && billing === "mes";
  const full = amountMinorFor(plan, billing);
  const amountMinor = withPromo ? discountedMinor(full) : full;
  await recordConsent(db, v.id, { plan, billing, firstMinor: amountMinor, fullMinor: full, firstChargeAt: now.toISOString(), processor: "stripe", ipCountry: consent.ipCountry ?? null }, now);

  const customerId = await customerFor(db, v);
  const order = payTodayOrder(randomBytes(10).toString("hex"), withPromo);
  const subId = stripeSubId(order);
  const { error } = await db.from("subscriptions").insert({
    user_id: v.id, provider: "stripe", provider_customer_id: customerId, provider_subscription_id: subId, status: "incomplete", price_id: null, plan, billing,
  });
  if (error) throw new BillingError("No se pudo iniciar el pago. Intenta de nuevo.", 500);
  const pi = await createPayTodayIntent({ amountMinor, customerId, order, userId: v.id, plan, billing, promo: withPromo });
  if (!pi.client_secret) throw new BillingError("Stripe no devolvió el pago. Intenta de nuevo.", 502);
  await recordAppEvent(db, `app.checkout_started:${subId}`, "app.checkout_started", v.id, subId, { plan, billing, provider: "stripe", pay_today: true, promo: withPromo, payment_intent: pi.id });
  log("pago de hoy iniciado", { userId: v.id, plan, billing, promo: withPromo });
  return { clientSecret: pi.client_secret, publishableKey: publishableKey(), amountMinor, order, test: isStripeTestMode() };
}

/** Cliente de Stripe de la persona: el de su tarjeta de Stripe guardada o uno nuevo (idempotente por usuario en Stripe). */
async function customerFor(db: SupabaseClient, v: Viewer): Promise<string> {
  const { data } = await db.from("subscriptions").select("provider_customer_id").eq("user_id", v.id).eq("provider", "stripe").not("provider_customer_id", "is", null).order("created_at", { ascending: false }).limit(1);
  const prev = (data as { provider_customer_id: string }[] | null)?.[0]?.provider_customer_id;
  if (prev?.startsWith("cus_")) return prev;
  const c = await createCustomer({ email: v.email!, name: v.name, userId: v.id });
  return c.id;
}

// ───────────────────────── 2. Confirmar ─────────────────────────

export type ConfirmOutcome = "pago_ok" | "confirmando" | "rechazada";
export type ConfirmResult = { outcome: ConfirmOutcome; kind?: FailKind };

/**
 * Confirma el pago de hoy consultando el PaymentIntent. `viewerId`: quien lo pide desde el navegador (debe ser el dueño);
 * null desde el webhook firmado. Nunca activa sin la respuesta de Stripe.
 */
export async function confirmStripePayment(paymentIntentId: string, viewerId: string | null, now = new Date()): Promise<ConfirmResult> {
  if (!isStripeConfigured()) throw new BillingError(NOT_READY, 503);
  if (!/^pi_[A-Za-z0-9]{8,80}$/.test(paymentIntentId)) return { outcome: "rechazada", kind: "error" };
  const db = admin();
  let pi;
  try {
    pi = await getPaymentIntent(paymentIntentId);
  } catch (e) {
    log("consulta del pago falló", { error: errInfo(e) });
    return { outcome: "confirmando", kind: "sin_confirmar" };
  }
  const order = pi.metadata?.order ?? "";
  if (pi.metadata?.kind !== "pago_hoy" || !order) return { outcome: "rechazada", kind: "error" };
  const subId = stripeSubId(order);
  const { data } = await db.from("subscriptions").select(SUB_COLS).eq("provider_subscription_id", subId).maybeSingle();
  const sub0 = data as SubscriptionRow | null;
  if (!sub0) { alert("pago de Stripe sin suscripción", { order }); return { outcome: "rechazada", kind: "error" }; }
  if (viewerId && sub0.user_id !== viewerId) { alert("confirmación de un pago de otra cuenta", { userId: viewerId }); return { outcome: "rechazada", kind: "error" }; }
  if (pi.metadata?.user_id !== sub0.user_id || (sub0.provider_customer_id && pi.customer && pi.customer !== sub0.provider_customer_id)) {
    alert("el pago de Stripe no coincide con la suscripción", { order });
    return { outcome: "rechazada", kind: "error" };
  }
  if (sub0.status === "active") return { outcome: "pago_ok" };

  const res = intentOutcome(pi);
  if (res.state === "declined") {
    // El mismo PaymentIntent acepta otra tarjeta: la fila sigue pendiente (no se vence) y solo se guarda el motivo.
    const kind = await recordPaymentFailed(db, { userId: sub0.user_id, provider: "stripe", stage: "confirmacion", code: res.code, subId, plan: sub0.plan, billing: sub0.billing }, now);
    return { outcome: "rechazada", kind };
  }
  if (res.state !== "approved") return { outcome: "confirmando", kind: "sin_confirmar" };

  let sub = sub0;
  if (sub0.status !== "incomplete") {
    // Aprobado pero la fila ya no está pendiente. Con otro plan pagado vigente pagó dos veces: alerta de reembolso.
    const { data: others } = await db.from("subscriptions").select(SUB_COLS).eq("user_id", sub0.user_id).neq("id", sub0.id).in("status", ["active", "trialing", "past_due"]);
    if (((others as SubscriptionRow[] | null) ?? []).some((o) => profilePlanFor(o) !== "free")) {
      alert("pago de Stripe aprobado con otro plan ya activo: revisar reembolso", { userId: sub0.user_id, order });
      recordServerError("pagos/reembolso", "refund_review");
      return { outcome: "pago_ok" };
    }
    const { data: back } = await db.from("subscriptions").update({ status: "incomplete", cancel_at_period_end: false, canceled_at: null, updated_at: nowIso() }).eq("id", sub0.id).in("status", ["expired", "canceled"]).select(SUB_COLS);
    const row = (back as SubscriptionRow[] | null)?.[0];
    if (!row) return { outcome: "confirmando" };
    sub = row;
  }
  await saveCard(db, sub.user_id, sub.provider_customer_id ?? (typeof pi.customer === "string" ? pi.customer : ""), res.card, now);
  const expectedMinor = isPromoOrder(order) && sub.plan && sub.billing === "mes" ? discountedMinor(amountMinorFor(sub.plan, "mes")) : undefined;
  const r = await activateVerified(db, sub, {
    periodStart: now.toISOString(), periodEnd: estimatePeriodEnd(now, sub.billing ?? "mes").toISOString(),
    amountMinor: res.amountMinor, currency: res.currency, reference: order, provider: "stripe", expectedMinor,
  });
  if (r.ok) log("pago de hoy confirmado", { userId: sub.user_id });
  return r.ok ? { outcome: "pago_ok" } : { outcome: "confirmando" };
}

/** Tarjeta para renovar (una por persona, como ONVO y Tilopay). Si falla, el plan se activa igual y queda la alerta. */
async function saveCard(db: SupabaseClient, userId: string, customerId: string, card: SavedStripeCard | null, now: Date) {
  if (!card || !customerId) { alert("pago de Stripe aprobado sin tarjeta guardada: no podrá renovarse solo", { userId }); return; }
  const { error } = await db.from("payment_methods").upsert({
    user_id: userId, provider: "stripe", provider_customer_id: customerId, provider_payment_method_id: card.paymentMethodId,
    brand: card.brand, last4: card.last4, exp_month: card.expMonth, exp_year: card.expYear, status: "active", disconnected_at: null, updated_at: now.toISOString(),
  }, { onConflict: "user_id" });
  if (error) alert("pago de Stripe aprobado pero no se pudo guardar la tarjeta: no podrá renovarse solo", { userId });
}

/** Webhook firmado. Solo el pago de hoy: las renovaciones se resuelven en el mismo cron que las cobra. */
export async function handleStripeEvent(evt: StripeEvent, now = new Date()): Promise<"procesado" | "ignorado"> {
  const pi = evt.data.object;
  if (pi.metadata?.kind !== "pago_hoy") return "ignorado";
  if (evt.type === "payment_intent.succeeded" || evt.type === "payment_intent.payment_failed") {
    await confirmStripePayment(pi.id, null, now);
    return "procesado";
  }
  return "ignorado";
}

// ───────────────────────── 3. Renovaciones ─────────────────────────

type RenewalRow = SubscriptionRow & { renewal_attempts: number; next_renewal_attempt_at: string | null; last_renewal_error: string | null };
const RENEW_COLS = `${SUB_COLS},renewal_attempts,next_renewal_attempt_at,last_renewal_error`;
export type StripeRenewalStats = { due: number; renewed: number; failed: number; canceled: number; pending: number; errors: number };

const pendingDue = (db: SupabaseClient, at: string) => db.from("subscriptions").select(RENEW_COLS).eq("provider", "stripe").in("status", ["active", "past_due"])
  .not("last_renewal_error", "is", null).lte("next_renewal_attempt_at", at);
const renewalsDue = (db: SupabaseClient, at: string) => db.from("subscriptions").select(RENEW_COLS).eq("provider", "stripe").in("status", ["active", "past_due"]).eq("cancel_at_period_end", false)
  .lte("current_period_end", at).or(`next_renewal_attempt_at.is.null,next_renewal_attempt_at.lte.${at}`);
const keyOf = (r: RenewalRow) => ({ userId: r.user_id, periodo: periodOf(r.current_period_end!), procesador: "stripe" as const });

export async function sweepStripeRenewals(now = new Date(), opts: { deadline?: number; chargeBy?: number; limit?: number } = {}): Promise<StripeRenewalStats | null> {
  if (!isStripeConfigured()) return null;
  const db = adminClient();
  if (!db) return null;
  const out: StripeRenewalStats = { due: 0, renewed: 0, failed: 0, canceled: 0, pending: 0, errors: 0 };
  const time = () => !opts.deadline || Date.now() < opts.deadline;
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
    const { data: pend, error: e1 } = await pendingDue(db, at).order("next_renewal_attempt_at").limit(limit);
    if (e1) throw new Error(e1.message);
    for (const r of ((pend as RenewalRow[] | null) ?? []).filter((x) => pendingRef(x.last_renewal_error))) {
      if (!time()) break;
      out.due++;
      count(await renewOne(db, r, now, canCharge).catch((e) => { out.errors++; log("renovación falló", { subId: r.id, error: errInfo(e) }); return null; }));
    }
    const { data, error } = await renewalsDue(db, at).order("current_period_end").limit(limit);
    if (error) throw new Error(error.message);
    for (const r of ((data as RenewalRow[] | null) ?? []).filter((x) => !pendingRef(x.last_renewal_error))) {
      if (!canCharge()) break;
      out.due++;
      count(await renewOne(db, r, now, canCharge).catch((e) => { out.errors++; log("renovación falló", { subId: r.id, error: errInfo(e) }); return null; }));
    }
    // Canceladas por la persona que llegaron al fin del periodo.
    const { data: ending } = await db.from("subscriptions").select("id,user_id,last_renewal_error").eq("provider", "stripe").in("status", ["active", "past_due"]).eq("cancel_at_period_end", true).lte("current_period_end", at).limit(limit);
    for (const e of ((ending as { id: number; user_id: string; last_renewal_error: string | null }[] | null) ?? []).filter((x) => !pendingRef(x.last_renewal_error))) {
      if (!time()) break;
      const { data: done } = await db.from("subscriptions").update({ status: "canceled", next_renewal_attempt_at: null, last_event_at: at, updated_at: at }).eq("id", e.id).eq("cancel_at_period_end", true).in("status", ["active", "past_due"]).select("id");
      if (done?.length) { out.canceled++; await syncProfilePlan(db, e.user_id); }
    }
    // Pagos de hoy pendientes del último día (la persona cerró antes de confirmar y el webhook no llegó): se consultan.
    const { data: inc } = await db.from("subscriptions").select("provider_subscription_id").eq("provider", "stripe").eq("status", "incomplete")
      .gte("created_at", new Date(now.getTime() - 26 * 3600_000).toISOString()).lte("created_at", new Date(now.getTime() - 10 * 60_000).toISOString()).limit(limit);
    for (const s of (inc as { provider_subscription_id: string }[] | null) ?? []) {
      if (!time()) break;
      const pi = await piOfOrder(db, orderFromSubId(s.provider_subscription_id));
      if (pi) await confirmStripePayment(pi, null, now).catch((e) => { out.errors++; log("consulta de pago pendiente falló", { error: errInfo(e) }); });
    }
  } catch (e) {
    out.errors++;
    log("barrido de renovaciones falló", { error: errInfo(e) });
  }
  if (out.due) log("barrido de renovaciones", out);
  return out;
}

/** PaymentIntent del pago de hoy (lo guardó app.checkout_started). */
async function piOfOrder(db: SupabaseClient, order: string | null): Promise<string | null> {
  if (!order) return null;
  const { data } = await db.from("payment_events").select("payload").eq("event_key", `app.checkout_started:${stripeSubId(order)}`).maybeSingle();
  const pi = (data as { payload?: { payment_intent?: string } } | null)?.payload?.payment_intent;
  return typeof pi === "string" ? pi : null;
}

async function renewOne(db: SupabaseClient, r: RenewalRow, now: Date, canCharge: () => boolean): Promise<RenewalStep["do"] | "omitido"> {
  if (!r.plan || !r.billing || !r.current_period_end) return "omitido";
  const at = now.toISOString();
  const waiting = pendingRef(r.last_renewal_error);
  if (!waiting && (r.cancel_at_period_end || !canCharge())) return "omitido";
  const attempt = waiting ? r.renewal_attempts : r.renewal_attempts + 1;
  const order = waiting ?? renewalOrder(r.id, r.current_period_end, attempt);
  const claimFields: Record<string, unknown> = { renewal_attempts: attempt, next_renewal_attempt_at: new Date(now.getTime() + 15 * 60_000).toISOString(), updated_at: at };
  if (!waiting) claimFields.last_renewal_error = `${PENDING_PREFIX}${order}`;
  let claim = db.from("subscriptions").update(claimFields).eq("id", r.id).eq("renewal_attempts", r.renewal_attempts).eq("current_period_end", r.current_period_end);
  claim = r.next_renewal_attempt_at ? claim.eq("next_renewal_attempt_at", r.next_renewal_attempt_at) : claim.is("next_renewal_attempt_at", null);
  if (!waiting) claim = claim.eq("cancel_at_period_end", false);
  const { data: won } = await claim.select("id");
  if (!won?.length) return "omitido";

  const amount = expectedAmountMinor(r.plan, r.billing);
  const { data: card } = await db.from("payment_methods").select("provider,provider_customer_id,provider_payment_method_id,status").eq("user_id", r.user_id).maybeSingle();
  let outcome: ChargeOutcome["state"] | "sin_tarjeta";
  let reason = "";
  if (!card || card.provider !== "stripe" || card.status !== "active" || !card.provider_customer_id) {
    outcome = waiting ? "unknown" : "sin_tarjeta";
    reason = "sin tarjeta de Stripe guardada";
  } else {
    // Un cobro nuevo reserva antes la llave única (0062). Repetir la orden pendiente no la necesita: Stripe devuelve el mismo cobro.
    if (!waiting && (await reserveChargeKey(db, { ...keyOf(r), origen: "renovacion", referencia: order })) !== "reservada") {
      await db.from("subscriptions").update({ renewal_attempts: r.renewal_attempts, last_renewal_error: r.last_renewal_error, next_renewal_attempt_at: new Date(now.getTime() + 3600_000).toISOString(), updated_at: nowIso() }).eq("id", r.id);
      return "omitido";
    }
    const c = await chargeSavedCard({ customerId: card.provider_customer_id as string, paymentMethodId: card.provider_payment_method_id as string, amountMinor: amount, order, userId: r.user_id });
    outcome = c.state;
    reason = c.state === "declined" ? `${c.code}: ${c.description}` : c.state === "unknown" ? c.error : "";
  }

  const step = renewalNext(attempt, outcome, now);
  if (releaseKeyAfter(step)) await releaseChargeKey(db, keyOf(r), outcome === "sin_tarjeta" ? "sin tarjeta" : "rechazado");
  if (step.do === "renewed") {
    const start = r.current_period_end;
    const end = estimatePeriodEnd(new Date(start), r.billing).toISOString();
    await activateVerified(db, r, { periodStart: start, periodEnd: end, amountMinor: amount, currency: "USD", reference: order, provider: "stripe", auto: true });
    await db.from("subscriptions").update({ renewal_attempts: 0, next_renewal_attempt_at: null, last_renewal_error: null, updated_at: nowIso() }).eq("id", r.id);
    log("renovación cobrada", { userId: r.user_id, subId: r.id });
    return "renewed";
  }
  if (step.do === "wait") {
    const stuck = now.getTime() - Date.parse(r.current_period_end) > RENEWAL_REVIEW_AFTER_MS;
    await db.from("subscriptions").update({
      next_renewal_attempt_at: stuck ? new Date(now.getTime() + 6 * 3600_000).toISOString() : step.nextAt,
      last_renewal_error: `${stuck ? REVIEW_PREFIX : PENDING_PREFIX}${order}`, updated_at: nowIso(),
    }).eq("id", r.id);
    alert(stuck ? "renovación Stripe sin confirmar hace más de un día: revisar en el panel de Stripe" : "renovación Stripe por confirmar", { subId: r.id, order });
    if (stuck) recordServerError("pagos/renovacion-por-confirmar", "renewal_review");
    return "wait";
  }
  const pn = planName(r.plan);
  if (step.do === "retry") {
    await db.from("subscriptions").update({ status: "past_due", next_renewal_attempt_at: step.nextAt, last_renewal_error: reason.slice(0, 300) || "rechazado", last_event_at: nowIso(), updated_at: nowIso() }).eq("id", r.id);
    await syncProfilePlan(db, r.user_id);
    await sendPaymentFailed({ userId: r.user_id, plan: pn, amount: amount / 100, currency: "USD", reference: `${order}:rechazo`, retryDate: step.nextAt, updateUrl: "/app/suscripcion#tarjeta" }).catch(() => null);
    log("renovación rechazada", { userId: r.user_id, subId: r.id, attempt, kind: failKind(reason) });
    return "retry";
  }
  await db.from("subscriptions").update({ status: "canceled", cancel_at_period_end: false, canceled_at: nowIso(), next_renewal_attempt_at: null, last_renewal_error: reason.slice(0, 300) || "rechazado", last_event_at: nowIso(), updated_at: nowIso() }).eq("id", r.id);
  await syncProfilePlan(db, r.user_id);
  await sendSubscriptionCanceled({ userId: r.user_id, plan: pn, accessUntil: r.current_period_end, subscriptionId: r.provider_subscription_id ?? undefined }).catch(() => null);
  log("renovación cancelada tras los reintentos", { userId: r.user_id, subId: r.id });
  return "cancel";
}

export { StripeError };
