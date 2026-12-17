import "server-only";
// Stripe: el único procesador de los pagos y tarjetas nuevos, en todos los países (cuenta de Atlas Solutions CR LLC). Servidor, service_role.
//   1. startStripePayToday(): pago desde el día 1. Guarda el consentimiento, crea la suscripción "incomplete" y un
//      PaymentIntent que guarda la tarjeta. El navegador lo confirma con el formulario de Stripe (el número nunca pasa por aquí).
//   2. confirmStripePayment(): CONSULTA el PaymentIntent en Stripe (nunca le creemos al navegador). Aprobado y con el monto
//      esperado: guarda la tarjeta para renovar y activa con activateVerified() (idempotente por la orden).
//      El webhook firmado (payment_intent.succeeded) llama lo mismo: si la persona cierra la página, igual se activa.
//   3. sweepStripeRenewals(): cron diario. Cobra con la tarjeta guardada al vencer; rechazo → past_due y reintento diario
//      (3 intentos) → cancelación. La llave única (0062) y la marca "por confirmar:<orden>" evitan cobrar dos veces; repetir
//      la orden en Stripe (Idempotency-Key) devuelve el mismo cobro, así se "consulta".
//   4. Prueba de un socio (0082, H2U): startStripeTrial() guarda la tarjeta sin cobrar (SetupIntent) y confirmStripeTrial() deja
//      la suscripción en "trialing" por 7 días. El cron la cobra al vencer como una renovación: el primer cobro con el 50 % del
//      primer mes y después el precio normal. Aviso 2 días antes (sendTrialReminders). Cancelar antes: no se cobra nada.
//   5. startStripeCard() / confirmStripeCard(): guardar una tarjeta sin cobrar hoy (condominio, dejarla lista o cambiar la de un
//      cobro programado). El primer cobro lo hace trial-billing.ts (stripeCharge) y las renovaciones, el punto 3.
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import type { Viewer } from "@/lib/supabase/server";
import type { SubscriptionRow } from "@/lib/entitlements";
import { PLANS, type Billing, type PlanId } from "@/lib/plans";
import { BillingError, SUB_COLS, activateVerified, recordAppEvent, syncProfilePlan } from "@/lib/billing";
import { CONSENT_MISSING, CHARGE_COLS, cardSaveContext, checkConsent, paidBefore, promoOffer, recordConsent, saveVerifiedCard, startsRecurring, type Consent, type SaveCardResult } from "@/lib/trial-billing";
import { chargeBusy, chargeView, type Promo, type TrialChargeRow } from "@/lib/trial";
import { PROMO_ID, REMINDER_DAYS_BEFORE, amountMinorFor, discountedMinor, firstChargeMinor } from "@/lib/trial";
import { estimatePeriodEnd, expectedAmountMinor, profilePlanFor } from "@/lib/plan-period";
import {
  StripeError, chargeSavedCard, createCardSetupIntent, createCustomer, createPayTodayIntent, createTrialSetupIntent, findIntentByOrder, getPaymentIntent, getSetupIntent, intentOutcome, isPromoOrder,
  isStripeConfigured, isStripeTestMode, isTrialOrder, orderFromSubId, payTodayOrder, publishableKey, renewalOrder, setupCardOf, stripeOfferedTo, stripeSubId,
  trialOrder, type ChargeOutcome, type SavedStripeCard, type StripeEvent, type StripeSetupIntent,
} from "@/lib/stripe";
import { SOCIOS, TRIAL_BLOCK_MESSAGE, socioOf, socioTrialEnd, trialBlockFor, type Socio, type TrialBlock } from "@/lib/socios";
import { notifyInApp, sendChargeReminder, sendTrialStarted } from "@/lib/email";
import { usd2 } from "@/lib/num";
import { recordPaymentFailed } from "@/lib/pago-fallo-server";
import { failKind, type FailKind } from "@/lib/pago-fallo";
import { sendPaymentFailed, sendSubscriptionCanceled } from "@/lib/email";
import { recordServerError } from "@/lib/monitor/server";
import { errInfo } from "@/lib/security/log";
import { PENDING_PREFIX, RENEWAL_REVIEW_AFTER_MS, REVIEW_PREFIX, pendingRef, releaseKeyAfter, renewalInFlight, renewalNext, type RenewalStep } from "@/lib/renewal-steps";
import { chargeKeyHeld, periodOf, releaseChargeKey, reserveChargeKey } from "@/lib/charge-keys";
import { readOnly } from "@/lib/supabase/read-only";
import { readAll, type PlannedCharge } from "@/lib/cobros-simulacro";
import { parseIntent } from "@/lib/checkout-intent";

const log = (msg: string, meta?: Record<string, unknown>) => console.info(JSON.stringify({ scope: "stripe", msg, ...meta }));
const alert = (msg: string, meta?: Record<string, unknown>) => console.error(JSON.stringify({ scope: "stripe", msg: `ALERTA ${msg}`, ...meta }));
const nowIso = () => new Date().toISOString();
const planName = (p: PlanId | null) => PLANS.find((x) => x.id === p)?.name ?? "Banana Burn";

function admin(): SupabaseClient {
  const a = adminClient();
  if (!a) throw new BillingError("Pagos no configurados: falta SUPABASE_SERVICE_ROLE_KEY.", 503);
  return a;
}

const NOT_READY = "Los pagos no están disponibles en este momento. Intenta más tarde o escríbenos a hola@bananaburn.app.";

function offered(v: Viewer) {
  if (!isStripeConfigured() || !stripeOfferedTo(v.role)) throw new BillingError(NOT_READY, 503);
  if (!v.email) throw new BillingError("Tu cuenta no tiene correo. Escríbenos a soporte.", 400);
}

// ───────────────────────── 1. Pago de hoy ─────────────────────────

export type PayTodayStart = { clientSecret: string; publishableKey: string; amountMinor: number; order: string; test: boolean };

/**
 * ¿Puede pagar este plan hoy, y con el 50 % del primer mes? Vale para cualquier cuenta: nueva, vieja sin plan, con la renovación
 * rechazada (paga con otra tarjeta) o que cambia de plan (al confirmarse, activateVerified reemplaza el anterior).
 * Nunca con un cobro en vuelo (de la tarjeta guardada o de una renovación): podría cobrarse dos veces.
 */
export async function payTodayTerms(db: SupabaseClient, userId: string, plan: PlanId, billing: Billing, now = new Date()): Promise<{ promo: Promo }> {
  const [{ data: subs }, { data: tc }, { data: pt }] = await Promise.all([
    db.from("subscriptions").select(RENEW_COLS).eq("user_id", userId).in("status", ["active", "trialing", "past_due"]),
    db.from("trial_charges").select("status,last_error").eq("user_id", userId).maybeSingle(),
    db.from("partner_trials").select("first_charged_at").eq("user_id", userId).maybeSingle(),
  ]);
  const live = (subs as RenewalRow[] | null) ?? [];
  if (chargeBusy(tc as { status: "unknown"; last_error: string | null } | null) || live.some((r) => renewalInFlight(r.last_renewal_error)))
    throw new BillingError("Estamos procesando un cobro de tu plan. Revisa en unos minutos.", 409);
  if (live.some((r) => r.status === "active" && !r.cancel_at_period_end && r.plan === plan && r.billing === billing && profilePlanFor(r, now) !== "free")) throw new BillingError("Ya tienes este plan activo.", 409);
  // Prueba de un socio que todavía no pagó: conserva el 50 % que se le prometió.
  const partnerUnpaid = !!pt && !(pt as { first_charged_at: string | null }).first_charged_at;
  const promo = partnerUnpaid || (!(await paidBefore(db, userId)) && (await promoOffer(db, userId, now)));
  return { promo: promo ? PROMO_ID : null };
}

/** Lo que la página de pago muestra antes de cobrar. `error`: por qué no puede pagar este plan ahora. */
export async function quotePayToday(v: Viewer, plan: PlanId, billing: Billing, now = new Date()): Promise<{ promo: boolean } | { error: string }> {
  try {
    offered(v);
    return { promo: (await payTodayTerms(admin(), v.id, plan, billing, now)).promo !== null };
  } catch (e) {
    if (e instanceof BillingError) return { error: e.message };
    throw e;
  }
}

export async function startStripePayToday(v: Viewer, plan: PlanId, billing: Billing, consent: Consent, now = new Date()): Promise<PayTodayStart> {
  offered(v);
  const db = admin();
  const { promo } = await payTodayTerms(db, v.id, plan, billing, now);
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
export async function customerFor(db: SupabaseClient, v: Pick<Viewer, "id" | "email" | "name">): Promise<string> {
  const { data } = await db.from("subscriptions").select("provider_customer_id").eq("user_id", v.id).eq("provider", "stripe").not("provider_customer_id", "is", null).order("created_at", { ascending: false }).limit(1);
  const prev = (data as { provider_customer_id: string }[] | null)?.[0]?.provider_customer_id;
  if (prev?.startsWith("cus_")) return prev;
  // Sin un plan de Stripe, el de la tarjeta que ya dejó guardada (condominio).
  const { data: card } = await db.from("payment_methods").select("provider,provider_customer_id").eq("user_id", v.id).maybeSingle();
  if (card?.provider === "stripe" && typeof card.provider_customer_id === "string" && card.provider_customer_id.startsWith("cus_")) return card.provider_customer_id;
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
  if (r.ok) {
    // Si venía de la prueba de un socio, su 50 % ya se usó.
    await db.from("partner_trials").update({ first_charged_at: nowIso(), updated_at: nowIso() }).eq("user_id", sub.user_id).is("first_charged_at", null);
    log("pago de hoy confirmado", { userId: sub.user_id });
  }
  return r.ok ? { outcome: "pago_ok" } : { outcome: "confirmando" };
}

/** Tarjeta para renovar (una por persona). Si falla, el plan se activa igual y queda la alerta. */
async function saveCard(db: SupabaseClient, userId: string, customerId: string, card: SavedStripeCard | null, now: Date) {
  if (!card || !customerId) { alert("pago de Stripe aprobado sin tarjeta guardada: no podrá renovarse solo", { userId }); return; }
  const { error } = await db.from("payment_methods").upsert({
    user_id: userId, provider: "stripe", provider_customer_id: customerId, provider_payment_method_id: card.paymentMethodId,
    brand: card.brand, last4: card.last4, exp_month: card.expMonth, exp_year: card.expYear, status: "active", disconnected_at: null, updated_at: now.toISOString(),
  }, { onConflict: "user_id" });
  if (error) alert("pago de Stripe aprobado pero no se pudo guardar la tarjeta: no podrá renovarse solo", { userId });
}

/** Webhook firmado: el pago de hoy y las compras de retos y temporadas. Las renovaciones se resuelven en el mismo cron que las cobra. */
export async function handleStripeEvent(evt: StripeEvent, now = new Date()): Promise<"procesado" | "ignorado"> {
  // Prueba de socio (0082): si la persona cerró la página después de guardar la tarjeta, el webhook la activa igual.
  if (evt.type === "setup_intent.succeeded" || evt.type === "setup_intent.setup_failed") {
    const si = evt.data.object as unknown as StripeSetupIntent;
    if (si.metadata?.kind !== "prueba_socio") return "ignorado";
    await confirmStripeTrial(si.id, null, now);
    return "procesado";
  }
  const pi = evt.data.object;
  if (pi.metadata?.kind === "compra" && evt.type === "payment_intent.succeeded") {
    const { confirmPurchase } = await import("@/lib/challenge-purchase");
    await confirmPurchase(pi.id, null);
    return "procesado";
  }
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
export type StripeRenewalStats = { due: number; renewed: number; failed: number; canceled: number; pending: number; errors: number; planned?: PlannedCharge[] };

const pendingDue = (db: SupabaseClient, at: string) => db.from("subscriptions").select(RENEW_COLS).eq("provider", "stripe").in("status", ["active", "trialing", "past_due"])
  .not("last_renewal_error", "is", null).lte("next_renewal_attempt_at", at);
const renewalsDue = (db: SupabaseClient, at: string) => db.from("subscriptions").select(RENEW_COLS).eq("provider", "stripe").in("status", ["active", "trialing", "past_due"]).eq("cancel_at_period_end", false)
  .lte("current_period_end", at).or(`next_renewal_attempt_at.is.null,next_renewal_attempt_at.lte.${at}`);
const keyOf = (r: RenewalRow) => ({ userId: r.user_id, periodo: periodOf(r.current_period_end!), procesador: "stripe" as const });

export async function sweepStripeRenewals(now = new Date(), opts: { deadline?: number; chargeBy?: number; limit?: number; dryRun?: boolean } = {}): Promise<StripeRenewalStats | null> {
  if (!opts.dryRun && !isStripeConfigured()) return null;
  const db = adminClient();
  if (!db) return null;
  const out: StripeRenewalStats = { due: 0, renewed: 0, failed: 0, canceled: 0, pending: 0, errors: 0 };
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
    // Una prueba de socio cancelada antes del día 8 termina aquí sin ningún cobro.
    const { data: ending } = await db.from("subscriptions").select("id,user_id,last_renewal_error").eq("provider", "stripe").in("status", ["active", "trialing", "past_due"]).eq("cancel_at_period_end", true).lte("current_period_end", at).limit(limit);
    for (const e of ((ending as { id: number; user_id: string; last_renewal_error: string | null }[] | null) ?? []).filter((x) => !pendingRef(x.last_renewal_error))) {
      if (!time()) break;
      const { data: done } = await db.from("subscriptions").update({ status: "canceled", next_renewal_attempt_at: null, last_event_at: at, updated_at: at }).eq("id", e.id).eq("cancel_at_period_end", true).in("status", ["active", "trialing", "past_due"]).select("id");
      if (done?.length) { out.canceled++; await syncProfilePlan(db, e.user_id); }
    }
    // Pagos de hoy pendientes del último día (la persona cerró antes de confirmar y el webhook no llegó): se consultan.
    const { data: inc } = await db.from("subscriptions").select("provider_subscription_id").eq("provider", "stripe").eq("status", "incomplete")
      .gte("created_at", new Date(now.getTime() - 26 * 3600_000).toISOString()).lte("created_at", new Date(now.getTime() - 10 * 60_000).toISOString()).limit(limit);
    for (const s of (inc as { provider_subscription_id: string }[] | null) ?? []) {
      if (!time()) break;
      const ord = orderFromSubId(s.provider_subscription_id);
      if (isTrialOrder(ord)) {
        const si = await siOfOrder(db, ord);
        if (si) await confirmStripeTrial(si, null, now).catch((e) => { out.errors++; log("consulta de prueba pendiente falló", { error: errInfo(e) }); });
        continue;
      }
      const pi = await piOfOrder(db, ord);
      if (pi) await confirmStripePayment(pi, null, now).catch((e) => { out.errors++; log("consulta de pago pendiente falló", { error: errInfo(e) }); });
    }
    if (time()) await sendTrialReminders(db, now, time).catch((e) => { out.errors++; log("avisos de prueba fallaron", { error: errInfo(e) }); });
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

/**
 * ¿Qué pasó con un cobro por confirmar? Se busca por su orden en Stripe. Repetirlo a ciegas cobraría otra vez: Stripe olvida la
 * Idempotency-Key después de 24 h. El cliente del cobro es el de la tarjeta de ese día: se mira el de la suscripción y el de la
 * tarjeta actual. null: Stripe no tiene ningún cobro de esa orden. Sin respuesta de Stripe: "unknown", y se vuelve a mirar después.
 */
async function lookupRenewal(customers: (string | null | undefined)[], order: string): Promise<ChargeOutcome | null> {
  const ids = [...new Set(customers.filter((c): c is string => !!c?.startsWith("cus_")))];
  if (!ids.length) return { state: "unknown", error: "sin cliente de Stripe para consultar el cobro" };
  try {
    for (const id of ids) {
      const pi = await findIntentByOrder(id, order);
      if (pi) return intentOutcome(pi);
    }
    return null;
  } catch (e) {
    return { state: "unknown", error: `no se pudo consultar el cobro: ${e instanceof Error ? e.message : String(e)}` };
  }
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

  // Prueba de socio (0082): su primer cobro (el día 8) lleva el 50 % del primer mes; los siguientes, el precio normal.
  const firstTrial = isTrialOrder(orderFromSubId(r.provider_subscription_id)) && !(await trialFirstCharged(db, r.user_id));
  const amount = firstTrial ? firstChargeMinor(r.plan, r.billing, PROMO_ID) : expectedAmountMinor(r.plan, r.billing);
  const { data: card } = await db.from("payment_methods").select("provider,provider_customer_id,provider_payment_method_id,status").eq("user_id", r.user_id).maybeSingle();
  let outcome: ChargeOutcome["state"] | "sin_tarjeta";
  let reason = "";
  const found = waiting ? await lookupRenewal([r.provider_customer_id, card?.provider === "stripe" ? (card.provider_customer_id as string | null) : null], order) : null;
  if (waiting && !found) {
    // Nunca llegó a Stripe: se cobra con la misma orden, salvo que la persona haya cancelado mientras tanto.
    const { data: cur } = await db.from("subscriptions").select("cancel_at_period_end").eq("id", r.id).maybeSingle();
    if (!cur || (cur as { cancel_at_period_end: boolean }).cancel_at_period_end) {
      await releaseChargeKey(db, keyOf(r), "cancelada antes de cobrar");
      await db.from("subscriptions").update({ renewal_attempts: Math.max(0, attempt - 1), last_renewal_error: null, next_renewal_attempt_at: null, updated_at: nowIso() }).eq("id", r.id);
      return "omitido";
    }
    if (!canCharge()) return "omitido";
  }
  if (found) {
    outcome = found.state;
    reason = found.state === "declined" ? `${found.code}: ${found.description}` : found.state === "unknown" ? found.error : "";
  } else if (!card || card.provider !== "stripe" || card.status !== "active" || !card.provider_customer_id) {
    outcome = "sin_tarjeta";
    reason = "sin tarjeta de Stripe guardada";
  } else {
    // Un cobro nuevo reserva antes la llave única (0062). La orden pendiente ya la tiene reservada.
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
    await activateVerified(db, r, { periodStart: start, periodEnd: end, amountMinor: amount, currency: "USD", reference: order, provider: "stripe", auto: true, expectedMinor: firstTrial ? amount : undefined });
    await db.from("subscriptions").update({ renewal_attempts: 0, next_renewal_attempt_at: null, last_renewal_error: null, updated_at: nowIso() }).eq("id", r.id);
    if (firstTrial) await db.from("partner_trials").update({ first_charged_at: nowIso(), updated_at: nowIso() }).eq("user_id", r.user_id).is("first_charged_at", null);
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

/** Simulacro: todas las renovaciones que tocaría el barrido (sin el límite de una corrida), solo leyendo. */
async function planRenewals(db: SupabaseClient, now: Date): Promise<PlannedCharge[]> {
  const at = now.toISOString();
  const pend = (await readAll<RenewalRow>((a, b) => pendingDue(db, at).order("id").range(a, b))).filter((x) => pendingRef(x.last_renewal_error));
  const due = (await readAll<RenewalRow>((a, b) => renewalsDue(db, at).order("id").range(a, b))).filter((x) => !pendingRef(x.last_renewal_error));
  const out: PlannedCharge[] = [];
  for (const r of [...pend, ...due]) { const p = await previewRenewal(db, r); if (p) out.push(p); }
  return out;
}

/** Lo que haría renewOne con esta fila, SOLO leyendo: sin reclamarla y sin llamar a Stripe. */
async function previewRenewal(db: SupabaseClient, r: RenewalRow): Promise<PlannedCharge | null> {
  if (!r.plan || !r.billing || !r.current_period_end) return null;
  const firstTrial = isTrialOrder(orderFromSubId(r.provider_subscription_id)) && !(await trialFirstCharged(db, r.user_id));
  const amount = firstTrial ? firstChargeMinor(r.plan, r.billing, PROMO_ID) : expectedAmountMinor(r.plan, r.billing);
  const p: PlannedCharge = {
    userId: r.user_id, fila: r.id, origen: "renovacion", procesador: "stripe", plan: r.plan, billing: r.billing, montoMinor: amount, montoEsperadoMinor: amount,
    promo50: firstTrial && r.billing === "mes", periodo: periodOf(r.current_period_end), accion: "cobrar", motivo: null, cortesia: false, temporadaIncluida: r.billing === "anual",
  };
  if (pendingRef(r.last_renewal_error)) return { ...p, accion: "consultar", motivo: "por confirmar" };
  const { data: card } = await db.from("payment_methods").select("provider,status").eq("user_id", r.user_id).maybeSingle();
  if (!card || card.provider !== "stripe" || card.status !== "active") return { ...p, accion: "omitir", motivo: "sin_tarjeta" };
  const held = await chargeKeyHeld(db, keyOf(r));
  if (held === null) return { ...p, accion: "omitir", motivo: "sin_llaves_0062" };
  if (held) return { ...p, accion: "omitir", motivo: "llave_ocupada" };
  return p;
}

// ───────────────────────── 4. Prueba de un socio (0082) ─────────────────────────

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("es-CR", { day: "numeric", month: "long", timeZone: "America/Costa_Rica" });

/** ¿La cuenta puede empezar la prueba del socio? (nunca tuvo un plan ni una prueba de socio). */
async function socioBlock(db: SupabaseClient, userId: string, socio: Socio | null): Promise<TrialBlock | null> {
  const [{ data: subs }, { data: pt }] = await Promise.all([
    db.from("subscriptions").select("status").eq("user_id", userId),
    db.from("partner_trials").select("id").eq("user_id", userId).maybeSingle(),
  ]);
  return trialBlockFor({ socio, subs: (subs as { status: string }[] | null) ?? [], hadSocioTrial: !!pt });
}

/**
 * La bienvenida pregunta si le ofrece la prueba del socio en vez del pago de hoy: Stripe activo para esta persona, la cookie
 * del enlace del socio y una cuenta que nunca tuvo un plan. Nunca lanza: ante cualquier duda, el pago normal.
 */
export async function socioTrialOffer(v: Viewer, cookie: string | null | undefined, now = new Date()): Promise<Socio | null> {
  try {
    const socio = socioOf(cookie, now);
    if (!socio || v.demo || !isStripeConfigured() || !stripeOfferedTo(v.role)) return null;
    const db = adminClient();
    if (!db) return null;
    return (await socioBlock(db, v.id, socio)) ? null : socio;
  } catch (e) {
    log("revisión de la prueba de socio falló", { error: errInfo(e) });
    return null;
  }
}

export type TrialStart = { clientSecret: string; publishableKey: string; order: string; chargeAt: string; firstMinor: number; test: boolean };

/** Guarda la tarjeta sin cobrar (SetupIntent). La suscripción queda "incomplete" hasta que confirmStripeTrial() la verifica. */
export async function startStripeTrial(v: Viewer, socioRaw: string | null | undefined, plan: PlanId, billing: Billing, consent: Consent, now = new Date()): Promise<TrialStart> {
  offered(v);
  const socio = socioOf(socioRaw, now);
  const db = admin();
  const block = await socioBlock(db, v.id, socio);
  if (block) throw new BillingError(TRIAL_BLOCK_MESSAGE[block], 409);
  checkConsent(consent, plan, billing, PROMO_ID);
  const firstMinor = firstChargeMinor(plan, billing, PROMO_ID);
  const fullMinor = amountMinorFor(plan, billing);
  const chargeAt = socioTrialEnd(socio!, now).toISOString();
  await recordConsent(db, v.id, { plan, billing, firstMinor, fullMinor, firstChargeAt: chargeAt, processor: "stripe", ipCountry: consent.ipCountry ?? null }, now);

  const customerId = await customerFor(db, v);
  const order = trialOrder(randomBytes(10).toString("hex"));
  const subId = stripeSubId(order);
  const { error } = await db.from("subscriptions").insert({
    user_id: v.id, provider: "stripe", provider_customer_id: customerId, provider_subscription_id: subId, status: "incomplete", price_id: null, plan, billing,
  });
  if (error) throw new BillingError("No se pudo guardar tu tarjeta. Intenta de nuevo.", 500);
  const si = await createTrialSetupIntent({ customerId, order, userId: v.id, plan, billing, socio: socio!.id });
  if (!si.client_secret) throw new BillingError("Stripe no devolvió el formulario. Intenta de nuevo.", 502);
  await recordAppEvent(db, `app.checkout_started:${subId}`, "app.checkout_started", v.id, subId, { plan, billing, provider: "stripe", socio: socio!.id, trial: true, setup_intent: si.id });
  log("prueba de socio iniciada", { userId: v.id, socio: socio!.id, plan, billing });
  return { clientSecret: si.client_secret, publishableKey: publishableKey(), order, chargeAt, firstMinor, test: isStripeTestMode() };
}

export type TrialConfirmOutcome = "prueba_ok" | "confirmando" | "rechazada" | "tarjeta_usada";
export type TrialConfirm = { outcome: TrialConfirmOutcome; kind?: FailKind; chargeAt?: string };

/**
 * Verifica en Stripe que la tarjeta quedó guardada y empieza los 7 días. `viewerId`: quien lo pide desde el navegador (debe ser
 * el dueño); null desde el webhook o el cron. Una prueba por cuenta y por tarjeta (índices únicos de 0082).
 */
export async function confirmStripeTrial(setupIntentId: string, viewerId: string | null, now = new Date()): Promise<TrialConfirm> {
  if (!isStripeConfigured()) throw new BillingError(NOT_READY, 503);
  if (!/^seti_[A-Za-z0-9]{8,80}$/.test(setupIntentId)) return { outcome: "rechazada", kind: "error" };
  const db = admin();
  let si: StripeSetupIntent;
  try {
    si = await getSetupIntent(setupIntentId);
  } catch (e) {
    log("consulta de la tarjeta falló", { error: errInfo(e) });
    return { outcome: "confirmando", kind: "sin_confirmar" };
  }
  const order = si.metadata?.order ?? "";
  const socio = SOCIOS[(si.metadata?.socio ?? "") as keyof typeof SOCIOS];
  if (si.metadata?.kind !== "prueba_socio" || !isTrialOrder(order) || !socio) return { outcome: "rechazada", kind: "error" };
  const subId = stripeSubId(order);
  const { data } = await db.from("subscriptions").select(SUB_COLS).eq("provider_subscription_id", subId).maybeSingle();
  const sub0 = data as SubscriptionRow | null;
  if (!sub0) { alert("prueba de Stripe sin suscripción", { order }); return { outcome: "rechazada", kind: "error" }; }
  if (viewerId && sub0.user_id !== viewerId) { alert("confirmación de una prueba de otra cuenta", { userId: viewerId }); return { outcome: "rechazada", kind: "error" }; }
  const customer = typeof si.customer === "string" ? si.customer : null;
  if (si.metadata?.user_id !== sub0.user_id || (sub0.provider_customer_id && customer && customer !== sub0.provider_customer_id)) {
    alert("la tarjeta de Stripe no coincide con la suscripción", { order });
    return { outcome: "rechazada", kind: "error" };
  }
  if (sub0.status === "trialing" || sub0.status === "active") return { outcome: "prueba_ok", chargeAt: sub0.current_period_end ?? undefined };
  if (si.status !== "succeeded") {
    if (si.status === "requires_payment_method" && si.last_setup_error) {
      const e = si.last_setup_error;
      const kind = await recordPaymentFailed(db, { userId: sub0.user_id, provider: "stripe", stage: "confirmacion", code: e.decline_code ?? e.code ?? "rechazada", subId, plan: sub0.plan, billing: sub0.billing }, now);
      return { outcome: "rechazada", kind };
    }
    return { outcome: "confirmando", kind: "sin_confirmar" };
  }
  if (sub0.status !== "incomplete") return { outcome: "rechazada", kind: "error" };
  const card = setupCardOf(si);
  if (!card) { alert("prueba de Stripe sin tarjeta", { order }); return { outcome: "rechazada", kind: "error" }; }

  // Una prueba por cuenta y por tarjeta. Repetir la confirmación de la misma tarjeta (webhook + navegador) no cuenta doble.
  const end = socioTrialEnd(socio, now).toISOString();
  const { data: mine } = await db.from("partner_trials").select("id,setup_intent_id,trial_ends_at").eq("user_id", sub0.user_id).maybeSingle();
  let trialId: number | null = null;
  let chargeAt = end;
  if (mine) {
    if (mine.setup_intent_id !== si.id) return { outcome: "tarjeta_usada" };
    trialId = mine.id as number;
    chargeAt = (mine.trial_ends_at as string | null) ?? end;
  } else {
    const { data: ins, error } = await db.from("partner_trials").insert({
      user_id: sub0.user_id, partner: socio.id, subscription_id: sub0.id, setup_intent_id: si.id, card_fingerprint: card.fingerprint,
      trial_started_at: now.toISOString(), trial_ends_at: end,
    }).select("id").single();
    if (error) {
      if (error.code === "23505") {
        log("tarjeta ya usada en una prueba de socio", { userId: sub0.user_id, socio: socio.id });
        return { outcome: "tarjeta_usada" };
      }
      throw new Error(`partner_trials: ${error.message}`);
    }
    trialId = ins.id as number;
  }

  await saveCard(db, sub0.user_id, sub0.provider_customer_id ?? customer ?? "", card, now);
  const { data: started } = await db.from("subscriptions").update({
    status: "trialing", current_period_start: now.toISOString(), current_period_end: chargeAt, cancel_at_period_end: false, canceled_at: null,
    renewal_attempts: 0, next_renewal_attempt_at: null, last_renewal_error: null, last_event_at: now.toISOString(), updated_at: now.toISOString(),
  }).eq("id", sub0.id).eq("status", "incomplete").select("id");
  if (!started?.length) return { outcome: "confirmando" };
  await syncProfilePlan(db, sub0.user_id);
  await recordAppEvent(db, `app.trial_started:${subId}`, "app.trial_started", sub0.user_id, subId, { socio: socio.id, plan: sub0.plan, billing: sub0.billing, charge_at: chargeAt });

  const plan = sub0.plan ?? "entreno", billing = sub0.billing ?? "mes";
  const firstMinor = firstChargeMinor(plan, billing, PROMO_ID);
  const cardLabel = card.brand && card.last4 ? `${card.brand.toUpperCase()} terminada en ${card.last4}` : null;
  await sendTrialStarted({ userId: sub0.user_id, plan: planName(plan), amount: firstMinor / 100, currency: "USD", chargeAt, kind: "prueba", promo: billing === "mes", card: cardLabel, chargeId: 0, key: `socio-${trialId}` }).catch(() => null);
  await notifyInApp(sub0.user_id, { kind: "prueba", title: `Tus ${socio.trialDays} días gratis empezaron`, body: `Regalo de ${socio.name}. Hoy no te cobramos. El ${fmtDay(chargeAt)} se cobra tu primer mes (${usd2(firstMinor / 100)}), salvo que canceles antes en Mi plan.`, url: "/app/suscripcion" }).catch(() => false);
  log("prueba de socio activa", { userId: sub0.user_id, socio: socio.id, chargeAt });
  return { outcome: "prueba_ok", chargeAt };
}

/** ¿Ya se hizo el primer cobro de la prueba de socio de esta cuenta? (los siguientes van a precio normal). */
async function trialFirstCharged(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await db.from("partner_trials").select("first_charged_at").eq("user_id", userId).maybeSingle();
  return !!(data as { first_charged_at: string | null } | null)?.first_charged_at;
}

/** SetupIntent de una prueba (lo guardó app.checkout_started), para confirmarla si la persona cerró la página. */
async function siOfOrder(db: SupabaseClient, order: string | null): Promise<string | null> {
  if (!order) return null;
  const { data } = await db.from("payment_events").select("payload").eq("event_key", `app.checkout_started:${stripeSubId(order)}`).maybeSingle();
  const si = (data as { payload?: { setup_intent?: string } } | null)?.payload?.setup_intent;
  return typeof si === "string" ? si : null;
}

/** Aviso 2 días antes del primer cobro de la prueba (correo y campanita). Una vez por prueba: se reclama con reminder_sent_at. */
async function sendTrialReminders(db: SupabaseClient, now: Date, time: () => boolean): Promise<number> {
  const soon = new Date(now.getTime() + REMINDER_DAYS_BEFORE * 864e5).toISOString();
  const { data } = await db.from("partner_trials").select("id,user_id,subscription_id,partner").is("reminder_sent_at", null).is("first_charged_at", null)
    .gt("trial_ends_at", now.toISOString()).lte("trial_ends_at", soon).limit(100);
  let sent = 0;
  for (const t of (data as { id: number; user_id: string; subscription_id: number | null; partner: string }[] | null) ?? []) {
    if (!time()) break;
    const { data: won } = await db.from("partner_trials").update({ reminder_sent_at: now.toISOString(), updated_at: now.toISOString() }).eq("id", t.id).is("reminder_sent_at", null).select("id");
    if (!won?.length || !t.subscription_id) continue;
    const { data: s } = await db.from("subscriptions").select(SUB_COLS).eq("id", t.subscription_id).maybeSingle();
    const sub = s as SubscriptionRow | null;
    if (!sub || sub.status !== "trialing" || sub.cancel_at_period_end || !sub.plan || !sub.billing || !sub.current_period_end) continue;
    const firstMinor = firstChargeMinor(sub.plan, sub.billing, PROMO_ID);
    await sendChargeReminder({ userId: sub.user_id, plan: planName(sub.plan), amount: firstMinor / 100, currency: "USD", chargeAt: sub.current_period_end, kind: "prueba", promo: sub.billing === "mes", chargeId: 0, key: `socio-${t.id}` }).catch(() => null);
    await notifyInApp(sub.user_id, { kind: "cobro_pronto", title: `En 2 días se cobra tu primer mes (${usd2(firstMinor / 100)})`, body: "Si no quieres seguir, cancela antes desde Mi plan, sin costo.", url: "/app/suscripcion" }).catch(() => false);
    sent++;
  }
  if (sent) log("avisos de prueba de socio", { sent });
  return sent;
}

// ───────────────────────── 5. Guardar una tarjeta sin cobrar hoy ─────────────────────────

export type CardStart = { clientSecret: string };

/**
 * Abre el formulario para guardar una tarjeta. Lo que se aceptó (plan, montos, condominio) va en la metadata del SetupIntent, que
 * escribe el servidor: confirmStripeCard() no le cree nada al navegador. Las reglas de qué pasa con el cobro están en trial.ts.
 */
export async function startStripeCard(v: Viewer, i: { plan: PlanId; billing: Billing; condo?: string | null; consent: Consent }, now = new Date()): Promise<CardStart> {
  offered(v);
  const db = admin();
  const ctx = await cardSaveContext(db, v, now);
  if (startsRecurring(ctx.plan) && !i.consent) throw new BillingError(CONSENT_MISSING, 400);
  const si = await createCardSetupIntent({
    customerId: await customerFor(db, v), userId: v.id,
    meta: { plan: i.plan, billing: i.billing, condo: i.condo ?? null, first_minor: i.consent?.firstMinor ?? null, full_minor: i.consent?.fullMinor ?? null, ip_country: i.consent?.ipCountry ?? null },
  });
  if (!si.client_secret) throw new BillingError("Stripe no devolvió el formulario. Intenta de nuevo.", 502);
  return { clientSecret: si.client_secret };
}

export type CardConfirm = { outcome: "guardada"; result: SaveCardResult } | { outcome: "confirmando" | "rechazada"; kind: FailKind };

/**
 * Lee la tarjeta en Stripe y la guarda (saveVerifiedCard programa, reanuda o cobra). null: el SetupIntent no es de guardar tarjeta.
 * Repetirlo con la misma tarjeta no vuelve a cobrar: devuelve cómo quedó.
 */
export async function confirmStripeCard(setupIntentId: string, v: Viewer, now = new Date()): Promise<CardConfirm | null> {
  if (!isStripeConfigured()) throw new BillingError(NOT_READY, 503);
  if (!/^seti_[A-Za-z0-9]{8,80}$/.test(setupIntentId)) return { outcome: "rechazada", kind: "error" };
  const db = admin();
  let si: StripeSetupIntent;
  try {
    si = await getSetupIntent(setupIntentId);
  } catch (e) {
    log("consulta de la tarjeta falló", { error: errInfo(e) });
    return { outcome: "confirmando", kind: "sin_confirmar" };
  }
  const m = si.metadata ?? {};
  if (m.kind !== "guardar_tarjeta") return null;
  if (m.user_id !== v.id) { alert("confirmación de una tarjeta de otra cuenta", { userId: v.id }); return { outcome: "rechazada", kind: "error" }; }
  const intent = parseIntent(m.plan, m.billing);
  const card = setupCardOf(si);
  const customerId = typeof si.customer === "string" ? si.customer : null;
  if (si.status !== "succeeded" || !card || !intent || !customerId) {
    if (si.status === "processing") return { outcome: "confirmando", kind: "sin_confirmar" };
    const e = si.last_setup_error;
    return { outcome: "rechazada", kind: await recordPaymentFailed(db, { userId: v.id, provider: "stripe", stage: "tarjeta", code: e?.decline_code ?? e?.code ?? "rechazada", plan: intent?.plan, billing: intent?.billing }, now) };
  }
  const { data: saved } = await db.from("payment_methods").select("provider_payment_method_id,status").eq("user_id", v.id).maybeSingle();
  if (saved?.status === "active" && saved.provider_payment_method_id === card.paymentMethodId) {
    const { data: row } = await db.from("trial_charges").select(CHARGE_COLS).eq("user_id", v.id).maybeSingle();
    return { outcome: "guardada", result: { card: { brand: card.brand, last4: card.last4 }, charge: chargeView(row as TrialChargeRow | null, now), outcome: "sin_cambio" } };
  }
  const first = Number(m.first_minor), full = Number(m.full_minor);
  const consent: Consent = first > 0 && full > 0 ? { firstMinor: first, fullMinor: full, ipCountry: m.ip_country || null } : null;
  const ctx = await cardSaveContext(db, v, now);
  const result = await saveVerifiedCard(db, v, {
    provider: "stripe", customerId, paymentMethodId: card.paymentMethodId, brand: card.brand, last4: card.last4, expMonth: card.expMonth, expYear: card.expYear, providerFingerprint: card.fingerprint,
  }, { plan: intent.plan, billing: intent.billing, condo: m.condo || null, consent }, ctx.row, ctx.plan, now);
  if (result.outcome === "rechazado") await recordPaymentFailed(db, { userId: v.id, provider: "stripe", stage: "tarjeta", code: "cobro_rechazado", plan: intent.plan, billing: intent.billing }, now);
  return { outcome: "guardada", result };
}

export { StripeError };
