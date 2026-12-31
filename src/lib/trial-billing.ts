import "server-only";
import { offerActive } from "./campana-50";
import { payNowFor } from "./card-required";
import { cardRequiredFor } from "@/lib/card-required";
// Tarjeta guardada y primer cobro programado (servidor, service_role). Reglas puras en trial.ts; tabla en 0026.
//
// Flujo:
//   1. La tarjeta la guarda el formulario de Stripe (SetupIntent, stripe-billing.ts → startStripeCard). El número nunca pasa por aquí.
//   2. confirmStripeCard() la lee en Stripe y saveVerifiedCard() la guarda (marca y últimos 4) y programa el primer cobro en
//      trial_charges. Las tarjetas de ONVO y Tilopay que ya estaban guardadas se siguen cobrando; no se guardan nuevas.
//   3. attemptCharge(): cuando toca (cron diario o visita a la app), reclama la fila con un UPDATE condicional (un solo
//      proceso gana), crea la suscripción en ONVO con la tarjeta guardada y sin allow_incomplete (ONVO cobra el primer
//      periodo de inmediato) y la deja "pending". El plan pagado lo da SOLO el webhook (billing.ts → trialOnActivated).
//   4. Rechazo (#328): hasta 3 intentos automáticos (el del día, día +1 y día +3), un aviso por intento (correo, push y
//      campanita) y el acceso sigue hasta el segundo rechazo (inGrace). Cambiar la tarjeta cobra en el momento.
// Nunca cobra dos veces: una fila por persona, un intento a la vez, y si la respuesta de ONVO se pierde el intento queda
// "por confirmar" hasta encontrar su suscripción por metadata (o confirmar que no existe).
//
// Tilopay (0042, fuera de Costa Rica): la tarjeta se guarda en la página segura de Tilopay (tilopay-billing.ts) y llega
// aquí ya leída por saveVerifiedCard(). El cobro del día 7 es síncrono (processRecurrentPayment): si Tilopay lo aprueba,
// se activa en el momento con activateVerified(); si la respuesta se pierde, queda "por confirmar" y se consulta la orden.
//
// Primer mes con 50 % (0043): quien guarda la tarjeta antes de su primer cobro y nunca pagó gana `promo` en su fila. Si el
// plan es mensual, el primer cobro es la mitad (firstChargeMinor). Tilopay cobra ese monto con la tarjeta guardada y
// renueva al precio normal. ONVO no tiene cupones para suscripciones (solo para sesiones de Checkout de links de un solo
// uso), así que el primer mes es un cobro único (PaymentIntent confirmado por el servidor con la tarjeta guardada,
// onvoIntroCharge) y al terminar ese mes onvo-intro.ts crea la suscripción normal a precio completo con la misma tarjeta.
//
// Llave única (0062, charge-keys.ts): justo antes de llamar al procesador se reserva (usuario, "primer_cobro", procesador).
// Si ya está reservada no se cobra; se libera solo cuando se sabe que no se cobró (rechazo o intento devuelto).
// Simulacro (dryRun): previewCharge() repite las revisiones de attemptCharge solo leyendo, sin procesador ni avisos.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import type { Viewer } from "@/lib/supabase/server";
import { BillingError, INTRO_PREFIX, activateVerified, isIntroSub, SUB_COLS } from "@/lib/billing";
import type { SubscriptionRow } from "@/lib/entitlements";
import { chargeSavedCard, consultOrder, isTilopayConfigured, removeCardToken, tilopaySubId, trialOrderNumber } from "@/lib/tilopay";
import { chargeSavedCard as stripeChargeSavedCard, detachPaymentMethod as stripeDetach, findIntentByOrder, firstChargeOrder, intentOutcome as stripeOutcome, isStripeConfigured, stripeSubId } from "@/lib/stripe";
import { appleRenews } from "@/lib/store-plan";
import { providerOfRow, type PayProvider } from "@/lib/pay-provider";
import { BETA_GRACE_UNTIL, PLANS, type Billing, type PlanId } from "@/lib/plans";
import { cardFingerprint, promoUsedByCard, recordCardFingerprint } from "@/lib/card-fingerprint";
import { recordServerError } from "@/lib/monitor/server";
import {
  OnvoError, cancelSubscription, confirmPaymentIntent, createChargedSubscription, createPaymentIntent, detachPaymentMethod, firstChargeFailed,
  estimatePeriodEnd, expectedAmountMinor, getPaymentIntent, intentOutcome, getSubscription, isOnvoConfigured, listCustomerSubscriptions, matchesAttempt, priceIdFor, profilePlanFor,
} from "@/lib/onvo";
import {
  REVIEW_AFTER_MS, REVIEW_PREFIX, STALE_CHARGING_MS, UNKNOWN_GIVE_UP_MS, afterDecline, attemptKeyFor, declinePush, declineStep, inGrace, canCancel, canChangePlan, chargeMoved, chargeView,
  MAX_ATTEMPTS, amountMinorFor, firstChargeMinor, idemKeyFor, inReview, isDue, onCardSaved, promoApplies, promoFor, reminderDue, reminderLine, scheduleFor, type CardRow, type CardSavedPlan, type ChargeView, type Promo, type TrialChargeRow,
} from "@/lib/trial";
import { notifyInApp, sendChargeCanceled, sendChargeReminder, sendPaymentFailed, sendTrialStarted } from "@/lib/email";
import { pushToUser } from "@/lib/push";
import { startTrialEvent, type StartTrial } from "@/lib/meta-pixel";
import { errInfo } from "@/lib/security/log";
import { FIRST_CHARGE_PERIOD, chargeKeyHeld, releaseChargeKey, reserveChargeKey } from "@/lib/charge-keys";
import { readOnly } from "@/lib/supabase/read-only";
import { readAll, type PlannedCharge } from "@/lib/cobros-simulacro";
import { CONSENT_VERSION } from "@/lib/billing-consent";
import { usd2 } from "@/lib/num";

export const CHARGE_COLS = "id,user_id,idem_key,kind,plan,billing,amount_minor,promo,trial_started_at,trial_ends_at,charge_at,next_attempt_at,status,attempts,last_attempt_at,provider_subscription_id,last_error,reminder_sent_at,failure_notified_attempt,canceled_at,created_at,updated_at";
const CARD_COLS = "user_id,provider,provider_customer_id,provider_payment_method_id,brand,last4,exp_month,exp_year,status";
type CardFull = CardRow & { user_id: string; provider?: string | null; provider_customer_id: string; provider_payment_method_id: string };
const providerOf = providerOfRow;

const log = (msg: string, meta?: Record<string, unknown>) => console.info(JSON.stringify({ scope: "cobro-prueba", msg, ...meta }));
const alert = (msg: string, meta?: Record<string, unknown>) => console.error(JSON.stringify({ scope: "cobro-prueba", msg: `ALERTA ${msg}`, ...meta }));

function admin(): SupabaseClient {
  const a = adminClient();
  if (!a) throw new BillingError("Pagos no configurados: falta SUPABASE_SERVICE_ROLE_KEY.", 503);
  return a;
}

const planName = (p: PlanId) => PLANS.find((x) => x.id === p)!.name;
const cardLabel = (c: Pick<CardRow, "brand" | "last4"> | null | undefined) => (c?.last4 ? `${c.brand ? c.brand.charAt(0).toUpperCase() + c.brand.slice(1) : "Tarjeta"} terminada en ${c.last4}` : null);
const nowIso = () => new Date().toISOString();

async function loadRow(db: SupabaseClient, userId: string): Promise<TrialChargeRow | null> {
  const { data } = await db.from("trial_charges").select(CHARGE_COLS).eq("user_id", userId).maybeSingle();
  const row = (data as TrialChargeRow | null) ?? null;
  const hold = row ? await holdInfo(db, row.id) : null;
  return row && hold ? { ...row, ...hold } : row;
}
async function loadCard(db: SupabaseClient, userId: string): Promise<CardFull | null> {
  const { data } = await db.from("payment_methods").select(CARD_COLS).eq("user_id", userId).maybeSingle();
  return (data as CardFull | null) ?? null;
}

/** También cuenta un plan de Apple en pausa que Apple sigue intentando cobrar: guardar aquí una tarjeta sería un segundo cobro. */
/** ¿Tiene una suscripción pagada vigente? (la prueba o el cobro programado ya no aplican). */
export async function hasLivePaidSubscription(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await db.from("subscriptions").select("provider,provider_subscription_id,plan,status,current_period_end,cancel_at_period_end").eq("user_id", userId).in("status", ["active", "trialing", "past_due", "canceled"]);
  return ((data as { provider: string | null; provider_subscription_id: string | null; plan: string | null; status: string; current_period_end: string | null; cancel_at_period_end: boolean }[] | null) ?? []).some((r) => profilePlanFor(r) !== "free" || appleRenews(r));
}

/** ¿Pagó un plan alguna vez? (una fila activada tiene current_period_start). Sin esto gana el 50 % del primer mes. */
/**
 * 50 % del primer mes fuera de la prueba: #332, la oferta vigente de la campaña a cuentas anteriores (promo_offers), o una
 * cuenta creada desde el 1 dic 2026 (PAY_NOW_FROM), que paga al empezar. Si la lectura falla, no.
 */
export async function promoOffer(db: SupabaseClient, userId: string, now = new Date()): Promise<boolean> {
  const { data: prof } = await db.from("profiles").select("created_at").eq("id", userId).maybeSingle();
  if (payNowFor((prof?.created_at as string | undefined) ?? null)) return true;
  const { data, error } = await db.from("promo_offers").select("expires_at").eq("user_id", userId).maybeSingle();
  return !error && offerActive(data as { expires_at: string } | null, now);
}

/** ¿Su primer mes le cuesta la mitad si paga hoy? La misma regla que el cobro (payTodayTerms), para que Mi plan y el muro digan el precio real. */
export async function firstMonthHalf(db: SupabaseClient | null, userId: string): Promise<boolean> {
  if (!db) return false;
  try { return !(await paidBefore(db, userId)) && (await promoOffer(db, userId)); } catch { return false; }
}

export async function paidBefore(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await db.from("subscriptions").select("current_period_start").eq("user_id", userId).limit(50);
  return ((data as { current_period_start: string | null }[] | null) ?? []).some((r) => Boolean(r.current_period_start));
}

// ───────────────────────── Avisos ─────────────────────────

async function pushTo(db: SupabaseClient, userId: string, payload: { title: string; body: string; url: string; tag: string }) {
  try {
    const { data: prefs } = await db.from("notification_prefs").select("push_reminders").eq("user_id", userId).maybeSingle();
    if (prefs?.push_reminders === false) return 0;
    return await pushToUser(db, userId, payload);
  } catch (e) {
    log("push falló", { userId, error: errInfo(e) });
    return 0;
  }
}

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("es-419", { day: "numeric", month: "long", timeZone: "America/Costa_Rica" });

/**
 * Testers de la beta (0029): mientras la persona sea tester no se le cobra. Esta revisión va justo antes de avisar o cobrar:
 * si es tester, la base aplaza el cobro (programado o reintento) al final de su mes de tester y devuelve esa fecha.
 * Sin 0029 aplicada (o si falla) devuelve null y todo sigue como antes.
 */
export async function testerHold(db: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await db.rpc("tester_hold_charge", { p_user: userId });
  return !error && typeof data === "string" && Number.isFinite(Date.parse(data)) ? data : null;
}

/** Columnas de 0029 (fecha original y aplazado por tester), aparte: sin la migración, el resto sigue funcionando. */
export async function holdInfo(db: SupabaseClient, chargeId: number): Promise<Pick<TrialChargeRow, "moved_from" | "tester_hold"> | null> {
  const { data, error } = await db.from("trial_charges").select("moved_from,tester_hold").eq("id", chargeId).maybeSingle();
  return error || !data ? null : (data as Pick<TrialChargeRow, "moved_from" | "tester_hold">);
}

/** Día 5 (o 2 días antes del fin de la beta): correo, push y campanita. Se reclama con reminder_sent_at: una sola vez. */
export async function sendReminderIfDue(db: SupabaseClient, row: TrialChargeRow, now = new Date()): Promise<boolean> {
  if (!reminderDue(row, now)) return false;
  // Tester: si el cobro caía antes del final de su mes de tester, la base lo aplazó (y el aviso sale 2 días antes de la fecha nueva).
  const until = await testerHold(db, row.user_id);
  if (until && Date.parse(row.charge_at) < Date.parse(until)) return false;
  const { data: claimed } = await db.from("trial_charges").update({ reminder_sent_at: now.toISOString(), updated_at: now.toISOString() }).eq("id", row.id).eq("status", "scheduled").is("reminder_sent_at", null).select("id");
  if (!claimed?.length) return false;
  const amount = row.amount_minor / 100;
  const moved = chargeMoved(await holdInfo(db, row.id));
  const promo = promoApplies(row.promo, row.billing);
  const line = reminderLine(amount, row.kind, fmtDay(row.charge_at), moved, promo);
  const card = cardLabel(await loadCard(db, row.user_id));
  await notifyInApp(row.user_id, { kind: "cobro_pronto", title: "En 2 días se cobra tu plan", body: line, url: "/app/suscripcion" }).catch(() => false);
  await sendChargeReminder({ userId: row.user_id, chargeId: row.id, plan: planName(row.plan), amount, chargeAt: row.charge_at, kind: row.kind, card, moved, promo }).catch(() => null);
  await pushTo(db, row.user_id, { title: "En 2 días se cobra tu plan", body: line, url: "/app/suscripcion", tag: `cobro-${row.id}` });
  log("aviso de cobro enviado", { userId: row.user_id, chargeId: row.id });
  return true;
}

async function notifyDecline(db: SupabaseClient, row: TrialChargeRow, retryAt: string | null, now = new Date()) {
  // Un aviso por intento: dos procesos a la vez no lo mandan dos veces.
  const { data: claimed } = await db.from("trial_charges").update({ failure_notified_attempt: row.attempts })
    .eq("id", row.id).or(`failure_notified_attempt.is.null,failure_notified_attempt.lt.${row.attempts}`).select("id");
  if (!claimed?.length) return;
  const amount = row.amount_minor / 100;
  const step = declineStep(row);
  // Gracia (#328): después del primer rechazo el acceso sigue hasta el segundo intento.
  const paused = !inGrace({ ...row, failure_notified_attempt: row.attempts }, now);
  await sendPaymentFailed({ userId: row.user_id, plan: planName(row.plan), amount, currency: "USD", reference: `${attemptKeyFor(row)}:rechazo`, retryDate: retryAt, updateUrl: "/app/suscripcion#tarjeta", paused, attempt: step }).catch(() => null);
  await pushTo(db, row.user_id, { ...declinePush(step, retryAt ? fmtDay(retryAt) : null, paused), url: "/app/suscripcion#tarjeta", tag: `cobro-fallido-${row.id}` });
}

// ───────────────────────── Paso 1 y 2: guardar la tarjeta ─────────────────────────

export type SaveCardResult = {
  card: { brand: string | null; last4: string | null }; charge: ChargeView | null; outcome: "programado" | "reanudado" | "sin_cambio" | AttemptResult;
  /** #331: solo cuando esta tarjeta empezó la prueba (cobro nuevo a futuro). Va a Meta como StartTrial, por el píxel y por el servidor. */
  startTrial?: StartTrial | null;
};

/**
 * 0066: la tarjeta de un residente de un condominio con tarjeta. Aplica si ya prueba en él (desde cualquier pantalla) o si
 * la guarda desde su enlace (/c/<código>) y puede recibir el acceso (enlace activo, sin otro condominio, sin acceso de
 * condominio usado y sin plan pagado). Devuelve la fecha en que termina el acceso gratis: el primer cobro se programa ese
 * día a precio normal. null: se guarda como cualquier tarjeta.
 */
async function condoCardUntil(db: SupabaseClient, userId: string, rawCode: string | null | undefined, now: Date): Promise<{ code: string; until: string } | null> {
  try {
    const { normalizeCondoCode, decideJoin } = await import("@/lib/condos");
    const { condoByCode, createdAtOf, pendingCardCondo } = await import("@/lib/condos-server");
    // Ya prueba sin tarjeta en un condominio con tarjeta: deje la tarjeta donde la deje (Mi plan, la bienvenida, el enlace).
    const pending = await pendingCardCondo(db, userId, now);
    if (pending) return { code: pending.code, until: pending.freeUntil };
    if (!rawCode) return null;
    const code = normalizeCondoCode(rawCode);
    const condo = code ? await condoByCode(db, code) : null;
    // #269: desde el 23 de noviembre de 2026 cualquier condominio pide la tarjeta a una cuenta nueva.
    const createdAt = condo && !condo.card_required ? await createdAtOf(db, userId).catch(() => null) : null;
    if (!code || !condo || !(condo.card_required || cardRequiredFor(createdAt))) return null;
    const [{ data: member }, { data: grants }, paid] = await Promise.all([
      db.from("condo_members").select("condo_id").eq("user_id", userId).maybeSingle(),
      db.from("comp_grants").select("id").eq("user_id", userId).eq("source", "condominio").limit(1),
      hasLivePaidSubscription(db, userId).catch(() => false),
    ]);
    const d = decideJoin({ condo, memberOf: (member as { condo_id: number } | null)?.condo_id ?? null, hadCondoGrant: (grants?.length ?? 0) > 0, hasPaidPlan: paid, cardReady: true, createdAt, now });
    return d.kind === "join" && d.card ? { code, until: d.expiresAt } : null;
  } catch (e) {
    log("condominio con tarjeta: no se pudo revisar", { userId, error: errInfo(e) });
    return null;
  }
}

/** 0066: con la tarjeta y el cobro listos, vincula la cuenta al condominio (acceso gratis y cobro movido a su fecha). */
async function joinCardCondo(userId: string, code: string, now: Date): Promise<boolean> {
  try {
    const { joinCondo } = await import("@/lib/condos-server");
    return (await joinCondo(userId, code, now)).kind === "join";
  } catch (e) {
    log("condominio con tarjeta: no se pudo vincular", { userId, error: errInfo(e) });
    return false;
  }
}

export type VerifiedCard = { provider: PayProvider; customerId: string; paymentMethodId: string; brand: string | null; last4: string | null; expMonth: number | null; expYear: number | null; providerFingerprint?: string | null };

/** Quita en su procesador una tarjeta que ya no se usa (si falla, solo queda sin usar). */
async function releaseCard(userId: string, c: Pick<CardFull, "provider" | "provider_payment_method_id">, email: string | null) {
  if (providerOf(c) === "stripe") {
    await stripeDetach(c.provider_payment_method_id).catch((e) => log("Stripe no confirmó que quitó la tarjeta anterior", { userId, error: errInfo(e) }));
    return;
  }
  if (providerOf(c) === "tilopay") {
    if (!(await removeCardToken(c.provider_payment_method_id, email ?? ""))) log("Tilopay no confirmó que quitó la tarjeta anterior", { userId });
    return;
  }
  await detachPaymentMethod(c.provider_payment_method_id).catch((e) => log("no se pudo desconectar la tarjeta anterior", { userId, error: errInfo(e) }));
}

export type CardSaveCtx = { row: TrialChargeRow | null; plan: CardSavedPlan };

/**
 * Qué significa guardar una tarjeta ahora: el cobro programado se crea, se reanuda o se cobra (trial.ts → onCardSaved).
 * Con un plan pagado no se guarda aquí: para pagarlo con otra tarjeta se paga de nuevo (startStripePayToday) y reemplaza al anterior.
 */
export async function cardSaveContext(db: SupabaseClient, v: Viewer, now = new Date()): Promise<CardSaveCtx> {
  if (await hasLivePaidSubscription(db, v.id)) throw new BillingError("Ya tienes un plan. Para usar otra tarjeta, entra a Mi plan y paga con ella.", 409);
  const row = await loadRow(db, v.id);
  const { data: prof } = await db.from("profiles").select("created_at").eq("id", v.id).maybeSingle();
  const plan = onCardSaved(row, { createdAt: (prof?.created_at as string | undefined) ?? null, now });
  if (plan.do === "busy") throw new BillingError("Estamos procesando tu cobro. Revisa en unos minutos.", 409);
  return { row, plan };
}

/** Guarda la tarjeta (y quita la anterior en su procesador). Si el token ya es de otra cuenta, no se guarda. */
async function storeCard(db: SupabaseClient, v: Viewer, c: VerifiedCard, now: Date) {
  const { data: taken } = await db.from("payment_methods").select("user_id").eq("provider_payment_method_id", c.paymentMethodId).neq("user_id", v.id).limit(1);
  if (taken?.length) {
    alert("tarjeta guardada en otra cuenta: no se acepta", { userId: v.id, provider: c.provider });
    throw new BillingError("No pudimos usar esa tarjeta. Prueba con otra.", 400);
  }
  const prev = await loadCard(db, v.id);
  const { error: upErr } = await db.from("payment_methods").upsert({
    user_id: v.id, provider: c.provider, provider_customer_id: c.customerId, provider_payment_method_id: c.paymentMethodId,
    brand: c.brand, last4: c.last4, exp_month: c.expMonth, exp_year: c.expYear, status: "active", disconnected_at: null, updated_at: now.toISOString(),
  }, { onConflict: "user_id" });
  if (upErr) {
    // Carrera con otra cuenta (índice único del token): es un error, nunca un "guardada".
    if ((upErr as { code?: string }).code === "23505") throw new BillingError("No pudimos usar esa tarjeta. Prueba con otra.", 400);
    throw new BillingError("No pudimos guardar tu tarjeta. Intenta de nuevo.", 500);
  }
  // La tarjeta anterior ya no se usa: se quita en su procesador.
  if (prev && prev.provider_payment_method_id !== c.paymentMethodId && prev.status === "active") await releaseCard(v.id, prev, v.email);
  return { brand: c.brand, last4: c.last4 };
}

/**
 * #329: la persona tocó el botón con el texto del cobro recurrente a la vista. `firstMinor`/`fullMinor`: los montos que
 * decía ese texto (el primer cobro y el de cada periodo). null: no lo aceptó (o pantalla vieja).
 */
export type Consent = { ipCountry: string | null; firstMinor: number; fullMinor: number } | null;
export const CONSENT_MISSING = "Para empezar, acepta el cobro recurrente que se muestra arriba del botón.";
export const consentChanged = (firstMinor: number) => `Tu primer cobro es de ${usd2(firstMinor / 100)}, no el monto que se mostraba. Revisa el texto de arriba del botón y vuelve a tocarlo.`;

/** #329: lo que se va a cobrar no es lo que la persona vio. 409 con lo correcto, para que la pantalla lo muestre y pida otra vez. */
export class ConsentMismatch extends BillingError {
  constructor(public terms: { promo: boolean; firstMinor: number; fullMinor: number }) { super(consentChanged(terms.firstMinor), 409); }
}

/** #329: ¿este cobro empieza un plan que se renueva? (programado o cobrado ya). Reanudar, seguir o cambiar la tarjeta no. */
export const startsRecurring = (plan: CardSavedPlan) => plan.do === "create" || plan.do === "charge_now";

/** #329: exige el consentimiento y que sus montos sean los que se van a cobrar; si no, nada se guarda. */
export function checkConsent(consent: Consent | undefined, plan: PlanId, billing: Billing, promo: Promo): asserts consent is NonNullable<Consent> {
  if (!consent) throw new BillingError(CONSENT_MISSING, 400);
  const firstMinor = firstChargeMinor(plan, billing, promo), fullMinor = amountMinorFor(plan, billing);
  if (consent.firstMinor !== firstMinor || consent.fullMinor !== fullMinor) throw new ConsentMismatch({ promo: promo !== null, firstMinor, fullMinor });
}

/** #329: guarda la aceptación del cobro recurrente (0074). Sin esta fila no se programa el cobro. */
export async function recordConsent(db: SupabaseClient, userId: string, r: { plan: PlanId; billing: Billing; firstMinor: number; fullMinor: number; firstChargeAt: string; processor: PayProvider; ipCountry: string | null }, now: Date) {
  const { error } = await db.from("billing_consents").insert({
    user_id: userId, accepted_at: now.toISOString(), text_version: CONSENT_VERSION, plan: r.plan, billing: r.billing,
    first_amount_minor: r.firstMinor, full_amount_minor: r.fullMinor, first_charge_at: r.firstChargeAt, processor: r.processor, ip_country: r.ipCountry,
  });
  if (error) {
    log("no se pudo guardar el consentimiento: no se programa el cobro", { userId, code: (error as { code?: string }).code ?? null });
    throw new BillingError("No pudimos guardar tu autorización del cobro. Intenta de nuevo en un momento.", 503);
  }
}

/**
 * Guarda una tarjeta ya verificada por el servidor (ONVO: leída con la llave secreta; Tilopay: token devuelto a nuestra
 * vuelta firmada) y programa, reanuda o cobra el primer cobro con las reglas de trial.ts.
 * #329: empezar un plan que se renueva (programarlo o cobrarlo ya) exige el consentimiento (`input.consent`) con los montos
 * que se van a cobrar, y deja su fila en billing_consents antes.
 */
export async function saveVerifiedCard(db: SupabaseClient, v: Viewer, c: VerifiedCard, input: { plan: PlanId; billing: Billing; condo?: string | null; consent?: Consent }, rowIn: TrialChargeRow | null, plan: ReturnType<typeof onCardSaved>, now = new Date()): Promise<SaveCardResult> {
  const recurring = startsRecurring(plan);
  if (recurring && !input.consent) throw new BillingError(CONSENT_MISSING, 400);
  let row = rowIn;
  // 0066: residente de un condominio con tarjeta: el primer cobro va al final del acceso gratis y a precio normal, en
  // cualquier caso (cuenta nueva, cobro programado, cancelado, rechazado o anulado). Nunca con Tilopay: su token viene del
  // navegador sin verificar, y aquí daría acceso gratis hasta el fin sin una tarjeta real (auditoría del 4 nov).
  const condoHold = plan.do !== "busy" && c.provider !== "tilopay" ? await condoCardUntil(db, v.id, input.condo, now) : null;
  // El monto lo pone el servidor: con el 50 % del primer mes solo si la fila ganó la promoción y el plan es mensual.
  // 0045: una vez por tarjeta, no por cuenta (la misma tarjeta en otra cuenta que ya la ganó o ya pagó no la vuelve a ganar).
  const fp = cardFingerprint(c);
  const promo = condoHold ? null : plan.do === "create" ? promoFor(plan.kind, (await paidBefore(db, v.id)) || (await promoUsedByCard(db, v.id, fp)), await promoOffer(db, v.id, now)) : (row?.promo ?? null);
  // #329: antes de guardar nada, el monto que la persona vio tiene que ser el que se va a cobrar.
  if (recurring) checkConsent(input.consent, input.plan, input.billing, promo);
  const card = await storeCard(db, v, c, now);
  await recordCardFingerprint(db, v.id, fp, c.provider, promo !== null);
  const amount = firstChargeMinor(input.plan, input.billing, promo);
  const planFields = { plan: input.plan, billing: input.billing, amount_minor: amount };
  const consentAt = (firstChargeAt: string) => recordConsent(db, v.id, { ...input, firstMinor: amount, fullMinor: amountMinorFor(input.plan, input.billing), firstChargeAt, processor: c.provider, ipCountry: input.consent?.ipCountry ?? null }, now);

  if (plan.do === "create") {
    // La prueba empieza con el alta (0043): guardar la tarjeta no la alarga.
    const { data: prof } = await db.from("profiles").select("created_at").eq("id", v.id).maybeSingle();
    const s = scheduleFor(plan.kind, now, undefined, undefined, (prof?.created_at as string | undefined) ?? null);
    // Condominio con tarjeta: nace programado para el fin del acceso gratis (nunca se cobra ya, aunque la prueba terminara).
    const held = condoHold && Date.parse(condoHold.until) > Date.parse(s.chargeAt) ? { charge_at: condoHold.until, next_attempt_at: condoHold.until, moved_from: s.chargeAt } : { charge_at: s.chargeAt, next_attempt_at: s.chargeAt };
    await consentAt(held.charge_at);
    const ins = await db.from("trial_charges").insert({
      user_id: v.id, idem_key: idemKeyFor(v.id), kind: plan.kind, ...planFields, promo,
      trial_started_at: s.trialStartedAt, trial_ends_at: s.trialEndsAt, ...held, status: "scheduled", attempts: 0,
    }).select(CHARGE_COLS).single();
    if (ins.error) {
      // Carrera (dos pestañas): la otra ya la creó. La clave única de 0026 impide una segunda prueba.
      row = await loadRow(db, v.id);
      if (!row) throw new BillingError("No pudimos programar tu plan. Intenta de nuevo.", 500);
      return { card, charge: chargeView(row, now), outcome: "sin_cambio" };
    }
    row = ins.data as TrialChargeRow;
    if (condoHold) {
      if (await joinCardCondo(v.id, condoHold.code, now)) {
        log("cobro programado para el fin del acceso del condominio", { userId: v.id, chargeId: row.id, chargeAt: row.charge_at });
      } else if ("moved_from" in held && plan.kind === "inmediato") {
        // Sin vínculo y con la prueba ya vencida: no se cobra ya (la persona esperaba seguir gratis). Se cancela y se avisa;
        // al guardar la tarjeta otra vez se reprograma para el fin del acceso gratis.
        await db.from("trial_charges").update({ status: "canceled", canceled_at: now.toISOString(), next_attempt_at: null, updated_at: now.toISOString() }).eq("id", row.id).eq("status", "scheduled");
        log("condominio con tarjeta: no se pudo vincular; cobro cancelado sin cobrar", { userId: v.id, chargeId: row.id });
        throw new BillingError("Tu tarjeta quedó guardada, pero no pudimos activar el regalo de tu condominio. Intenta de nuevo en unos minutos.", 503);
      } else if ("moved_from" in held) {
        // Sin vínculo no hay acceso gratis: el cobro vuelve a la fecha normal de su prueba, con su 50 % si le toca.
        const back = promoFor(plan.kind, (await paidBefore(db, v.id)) || (await promoUsedByCard(db, v.id, fp)), await promoOffer(db, v.id, now));
        await db.from("trial_charges").update({ charge_at: s.chargeAt, next_attempt_at: s.chargeAt, moved_from: null, promo: back, amount_minor: firstChargeMinor(input.plan, input.billing, back), updated_at: now.toISOString() }).eq("id", row.id).eq("status", "scheduled");
        log("condominio con tarjeta: no se pudo vincular, cobro a su fecha normal", { userId: v.id, chargeId: row.id });
      }
      row = (await loadRow(db, v.id)) ?? row;
    }
    // Tester (0029): el cobro pasa al final de su mes de tester antes de avisar la fecha.
    if (row.kind !== "inmediato" && (await testerHold(db, v.id))) row = (await loadRow(db, v.id)) ?? row;
    log("cobro programado", { userId: v.id, chargeId: row.id, kind: row.kind, chargeAt: row.charge_at, plan: row.plan, billing: row.billing });
    if (row.kind === "inmediato" && !(condoHold && Date.parse(row.charge_at) > now.getTime())) {
      const r = await attemptCharge(db, row, now);
      return { card, charge: chargeView(await loadRow(db, v.id), now), outcome: r };
    }
    const promoOn = promoApplies(row.promo, row.billing);
    await sendTrialStarted({ userId: v.id, chargeId: row.id, plan: planName(row.plan), amount: amount / 100, chargeAt: row.charge_at, kind: row.kind, card: cardLabel(card), promo: promoOn }).catch(() => null);
    await notifyInApp(v.id, { kind: "prueba", title: "Tu tarjeta quedó lista", body: promoOn ? `Hoy no te cobramos. El ${fmtDay(row.charge_at)} se cobra tu primer mes con 50 % de descuento, salvo que canceles antes.` : `Hoy no te cobramos. El ${fmtDay(row.charge_at)} se cobra tu plan, salvo que canceles antes.`, url: "/app/suscripcion" }).catch(() => false);
    return { card, charge: chargeView(row, now), outcome: "programado", startTrial: startTrialEvent({ id: row.id, plan: row.plan, billing: row.billing, amountMinor: row.amount_minor }) };
  }

  if (!row) throw new BillingError("No pudimos programar tu plan. Intenta de nuevo.", 500);

  if (plan.do === "keep") {
    if (canChangePlan(row, now) && (row.plan !== input.plan || row.billing !== input.billing)) {
      await db.from("trial_charges").update({ ...planFields, updated_at: now.toISOString() }).eq("id", row.id).eq("status", "scheduled");
    }
    // Ya tenía el cobro programado: el condominio lo mueve a su fecha y a precio normal (moveChargeToCondoEnd).
    if (condoHold && (await joinCardCondo(v.id, condoHold.code, now))) return { card, charge: chargeView(await loadRow(db, v.id), now), outcome: "programado" };
    return { card, charge: chargeView(await loadRow(db, v.id), now), outcome: "sin_cambio" };
  }

  // 0066: cancelado, rechazado o anulado, y residente de un condominio con tarjeta: no se reanuda ni se cobra ya. El cobro
  // vuelve a programarse para el fin del acceso gratis, a precio normal, y el acceso del condominio llega hasta esa fecha.
  if (condoHold && (plan.do === "resume" || plan.do === "charge_now" || plan.do === "card_only") && row.attempts < MAX_ATTEMPTS && ["canceled", "failed", "retry_scheduled", "superseded"].includes(row.status)
    && Date.parse(row.trial_ends_at) < Date.parse(condoHold.until)) {
    if (plan.do === "charge_now") await consentAt(condoHold.until);
    const { data: held } = await db.from("trial_charges").update({
      ...planFields, promo: null, amount_minor: amountMinorFor(input.plan, input.billing),
      status: "scheduled", charge_at: condoHold.until, next_attempt_at: condoHold.until, moved_from: row.moved_from ?? row.charge_at,
      canceled_at: null, reminder_sent_at: null, updated_at: now.toISOString(),
    }).eq("id", row.id).eq("status", row.status).eq("attempts", row.attempts).select("id");
    if (held?.length && (await joinCardCondo(v.id, condoHold.code, now))) {
      log("cobro reprogramado para el fin del acceso del condominio", { userId: v.id, chargeId: row.id, from: row.status });
      return { card, charge: chargeView(await loadRow(db, v.id), now), outcome: "programado" };
    }
    log("condominio con tarjeta: no se pudo reprogramar", { userId: v.id, chargeId: row.id, from: row.status, held: !!held?.length });
    return { card, charge: chargeView(await loadRow(db, v.id), now), outcome: "sin_cambio" };
  }

  if (plan.do === "resume") {
    await db.from("trial_charges").update({ ...planFields, status: "scheduled", next_attempt_at: row.charge_at, canceled_at: null, updated_at: now.toISOString() }).eq("id", row.id).eq("status", "canceled");
    await testerHold(db, v.id);
    log("cobro reanudado", { userId: v.id, chargeId: row.id });
    return { card, charge: chargeView(await loadRow(db, v.id), now), outcome: "reanudado" };
  }

  if (plan.do === "charge_now") {
    // Tarjeta nueva después de un rechazo, o volver después de cancelar: se cobra ya, con el plan elegido ahora.
    const from = row.status;
    await consentAt(now.toISOString());
    const { data: ready } = await db.from("trial_charges")
      .update({ ...planFields, status: from === "retry_scheduled" ? "retry_scheduled" : "scheduled", next_attempt_at: now.toISOString(), canceled_at: null, updated_at: now.toISOString() })
      .eq("id", row.id).eq("status", from).select(CHARGE_COLS);
    const fresh = (ready as TrialChargeRow[] | null)?.[0];
    if (!fresh) throw new BillingError("Estamos procesando tu cobro. Revisa en unos minutos.", 409);
    const r = await attemptCharge(db, fresh, now);
    return { card, charge: chargeView(await loadRow(db, v.id), now), outcome: r };
  }

  return { card, charge: chargeView(row, now), outcome: "sin_cambio" };
}

/** Cambia el plan que se cobrará (solo con el cobro programado y antes de su fecha). El monto lo pone el servidor. */
export async function changeTrialPlan(v: Viewer, plan: PlanId, billing: Billing, now = new Date()): Promise<ChargeView | null> {
  const db = admin();
  const row = await loadRow(db, v.id);
  if (!canChangePlan(row, now)) throw new BillingError("Ya no se puede cambiar el plan de este cobro.", 409);
  const { error } = await db.from("trial_charges").update({ plan, billing, amount_minor: firstChargeMinor(plan, billing, row!.promo), updated_at: now.toISOString() }).eq("id", row!.id).eq("status", "scheduled");
  if (error) throw new BillingError("No pudimos cambiar tu plan. Intenta de nuevo.", 500);
  return chargeView(await loadRow(db, v.id), now);
}

/**
 * Cancela el cobro programado: no se cobra y el acceso sigue hasta el fin de la prueba. Con `keepCard: false` la tarjeta
 * se desconecta en ONVO ("Disconnect a Payment Method") y queda marcada como desconectada.
 */
export async function cancelTrial(v: Viewer, keepCard: boolean, now = new Date()): Promise<{ accessUntil: string | null; cardKept: boolean }> {
  const db = admin();
  const row = await loadRow(db, v.id);
  if (!row || !canCancel(row)) {
    if (row && (row.status === "charging" || row.status === "pending" || row.status === "unknown")) throw new BillingError("Ya estamos procesando tu cobro. Si se cobra y no lo querías, escríbenos a hola@bananaburn.app dentro de los 8 días hábiles de retracto.", 409);
    throw new BillingError("No tienes un cobro programado para cancelar.", 404);
  }
  const { data: done } = await db.from("trial_charges").update({ status: "canceled", canceled_at: now.toISOString(), next_attempt_at: null, updated_at: now.toISOString() })
    .eq("id", row.id).in("status", ["scheduled", "retry_scheduled", "failed"]).select("id");
  if (!done?.length) throw new BillingError("Ya estamos procesando tu cobro. Revisa en unos minutos.", 409);
  let cardKept = true;
  if (!keepCard) cardKept = !(await disconnectCard(db, v.id));
  // 0066: residente de un condominio con tarjeta: sin cobro no hay extensión. Su acceso vuelve a su prueba del condominio.
  const condoUntil = await (await import("@/lib/condos-server")).cutCardCondoGrant(db, v.id, now).catch(() => null);
  const trialUntil = row.status === "scheduled" && Date.parse(row.trial_ends_at) > now.getTime() ? row.trial_ends_at : null;
  const accessUntil = condoUntil && (!trialUntil || Date.parse(condoUntil) > Date.parse(trialUntil)) ? condoUntil : trialUntil;
  log("cobro cancelado antes de cobrar", { userId: v.id, chargeId: row.id, keepCard, cardKept });
  await sendChargeCanceled({ userId: v.id, chargeId: row.id, plan: planName(row.plan), accessUntil, cardKept }).catch(() => null);
  return { accessUntil, cardKept };
}

/** Deshace la cancelación antes del fin de la prueba, con la tarjeta que dejó guardada. El cobro vuelve a su fecha. */
export async function resumeTrial(v: Viewer, now = new Date()): Promise<ChargeView | null> {
  const db = admin();
  const row = await loadRow(db, v.id);
  if (!row || row.status !== "canceled" || Date.parse(row.trial_ends_at) <= now.getTime()) throw new BillingError("No hay una cancelación que deshacer.", 409);
  const card = await loadCard(db, v.id);
  if (!card || card.status !== "active") throw new BillingError("Agrega tu tarjeta de nuevo para seguir.", 409);
  const { data } = await db.from("trial_charges").update({ status: "scheduled", next_attempt_at: row.charge_at, canceled_at: null, updated_at: now.toISOString() }).eq("id", row.id).eq("status", "canceled").select("id");
  if (!data?.length) throw new BillingError("No pudimos reactivar tu plan. Intenta de nuevo.", 409);
  log("cobro reanudado sin tarjeta nueva", { userId: v.id, chargeId: row.id });
  // 0066: residente de un condominio con tarjeta: vuelve su extensión y el cobro pasa otra vez al fin del acceso gratis.
  const pending = await (await import("@/lib/condos-server")).pendingCardCondo(db, v.id, now).catch(() => null);
  if (pending) await joinCardCondo(v.id, pending.code, now);
  return chargeView(await loadRow(db, v.id), now);
}

/** Desconecta la tarjeta en ONVO y la marca desconectada. true si quedó desconectada. */
async function disconnectCard(db: SupabaseClient, userId: string): Promise<boolean> {
  const card = await loadCard(db, userId);
  if (!card || card.status !== "active") return true;
  if (providerOf(card) === "tilopay") {
    // La ruta para quitar tarjetas en Tilopay no es pública: si no responde, igual deja de usarse aquí (nunca se cobra).
    const email = await emailOf(db, userId);
    if (!(await removeCardToken(card.provider_payment_method_id, email ?? ""))) log("Tilopay no confirmó que quitó la tarjeta; queda desconectada aquí", { userId });
  } else if (providerOf(card) === "stripe") {
    try {
      await stripeDetach(card.provider_payment_method_id);
    } catch (e) {
      // 400/404: Stripe ya no la tiene asociada; se marca desconectada aquí. Otro error: no se da por quitada.
      const st = (e as { status?: number }).status;
      if (st !== 400 && st !== 404) { log("no se pudo desconectar la tarjeta en Stripe", { userId, error: errInfo(e) }); return false; }
    }
  } else {
    try {
      await detachPaymentMethod(card.provider_payment_method_id);
    } catch (e) {
      if (!(e instanceof OnvoError && e.status === 404)) {
        log("no se pudo desconectar la tarjeta en ONVO", { userId, error: errInfo(e) });
        return false;
      }
    }
  }
  await db.from("payment_methods").update({ status: "disconnected", disconnected_at: nowIso(), updated_at: nowIso() }).eq("user_id", userId);
  return true;
}

/** Quitar la tarjeta guardada: solo si no hay un cobro programado ni una suscripción que la use para renovar. */
export async function removeCard(v: Viewer): Promise<void> {
  const db = admin();
  const row = await loadRow(db, v.id);
  if (row && ["scheduled", "retry_scheduled", "charging", "pending", "unknown"].includes(row.status)) throw new BillingError("Primero cancela el cobro programado.", 409);
  if (await hasLivePaidSubscription(db, v.id)) throw new BillingError("Tu plan activo usa esta tarjeta para renovarse. Cancela la renovación primero.", 409);
  if (!(await disconnectCard(db, v.id))) throw new BillingError("No pudimos quitar la tarjeta con el procesador de pagos. Intenta de nuevo.", 502);
}

// ───────────────────────── Paso 3: el cobro ─────────────────────────

/** Vigencia de una página de pago (compra directa): mientras tanto no se cobra la tarjeta guardada (doble cobro). */
const CHECKOUT_WINDOW_MS = 2 * 3600_000;

const firstKey = (r: Pick<TrialChargeRow, "user_id">, procesador: PayProvider) => ({ userId: r.user_id, periodo: FIRST_CHARGE_PERIOD, procesador });
/** Reserva la llave del primer cobro (0062) justo antes de llamar al procesador. false = no se cobra. */
const reserveFirst = async (db: SupabaseClient, r: TrialChargeRow, procesador: PayProvider, referencia: string) =>
  (await reserveChargeKey(db, { ...firstKey(r, procesador), origen: "primer_cobro", referencia })) === "reservada";

/** La llave no se pudo reservar (ya hay un cobro de este periodo, o la base no respondió): no se cobra; el intento se devuelve. */
async function keyBlocked(db: SupabaseClient, r: TrialChargeRow, before: Pick<TrialChargeRow, "status" | "attempts">, now: Date): Promise<"aplazado"> {
  await db.from("trial_charges").update({ status: before.status, attempts: before.attempts, next_attempt_at: new Date(now.getTime() + 3600_000).toISOString(), last_error: "llave de cobro ocupada", updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
  return "aplazado";
}

export type AttemptResult = "omitido" | "aplazado" | "enviado" | "rechazado" | "por_confirmar" | "reemplazado" | "sin_tarjeta" | "sin_config";

/**
 * Un intento de cobro. Idempotente: el UPDATE condicional (estado + intentos + fecha cumplida) deja pasar a un solo proceso.
 * Crea la suscripción en ONVO con la tarjeta guardada (cobra el primer periodo ya) y registra la fila en `subscriptions`
 * como `incomplete`: la activa el webhook.
 */
export async function attemptCharge(db: SupabaseClient, row: TrialChargeRow, now = new Date()): Promise<AttemptResult> {
  if (!isDue(row, now)) return "omitido";
  const provider = providerOf(await loadCard(db, row.user_id));
  if (provider === "onvo" && !isOnvoConfigured()) { alert("cobro pendiente pero ONVO no está configurado", { chargeId: row.id }); return "sin_config"; }
  if (provider === "stripe" && !isStripeConfigured()) { alert("cobro pendiente pero Stripe no está configurado", { chargeId: row.id }); return "sin_config"; }
  if (provider === "tilopay" && !isTilopayConfigured()) { alert("cobro pendiente pero Tilopay no está configurado", { chargeId: row.id }); return "sin_config"; }
  // Nunca se cobra a un tester durante su mes de tester: la base aplaza el cobro al final y aquí no se intenta.
  if (await testerHold(db, row.user_id)) { log("cobro aplazado por mes de tester", { userId: row.user_id, chargeId: row.id }); return "aplazado"; }
  // 0053: a un residente de un condominio afiliado no se le cobra su prueba individual (el acceso lo da el condominio).
  // Normalmente el cobro ya quedó reemplazado al vincularse; esto cubre una carrera entre el enlace y el cobro.
  const { data: condoGrant } = await db.from("comp_grants").select("id").eq("user_id", row.user_id).eq("source", "condominio").is("revoked_at", null).gt("expires_at", now.toISOString()).limit(1);
  if (condoGrant?.length) {
    await db.from("trial_charges").update({ status: "superseded", next_attempt_at: null, updated_at: nowIso() }).eq("id", row.id).eq("status", row.status).eq("attempts", row.attempts);
    log("cobro reemplazado: residente de un condominio afiliado", { userId: row.user_id, chargeId: row.id });
    return "reemplazado";
  }
  // 0045: ninguna cuenta de la beta se cobra antes del fin de sus 7 días después del lanzamiento (BETA_GRACE_UNTIL).
  if (row.kind === "beta" && now.getTime() < Date.parse(BETA_GRACE_UNTIL)) {
    await db.from("trial_charges").update({ next_attempt_at: BETA_GRACE_UNTIL, updated_at: nowIso() }).eq("id", row.id).eq("status", row.status).eq("attempts", row.attempts);
    log("cobro de la beta aplazado al fin de sus 7 días", { userId: row.user_id, chargeId: row.id });
    return "aplazado";
  }
  // Está pagando en la página de pago (compra directa) ahora mismo: no se cobra la tarjeta guardada a la vez (doble cobro).
  // La página de pago vale 2 horas; el cobro se intenta después.
  const { data: open } = await db.from("subscriptions").select("provider_subscription_id,created_at").eq("user_id", row.user_id).eq("status", "incomplete").gte("created_at", new Date(now.getTime() - CHECKOUT_WINDOW_MS).toISOString()).limit(10);
  const checkout = ((open as { provider_subscription_id: string | null; created_at: string }[] | null) ?? []).filter((s) => s.provider_subscription_id !== row.provider_subscription_id);
  if (checkout.length) {
    const until = new Date(Math.max(...checkout.map((s) => Date.parse(s.created_at))) + CHECKOUT_WINDOW_MS).toISOString();
    await db.from("trial_charges").update({ next_attempt_at: until, updated_at: nowIso() }).eq("id", row.id).eq("status", row.status).eq("attempts", row.attempts);
    log("cobro aplazado: hay una compra directa en curso", { userId: row.user_id, chargeId: row.id });
    return "aplazado";
  }
  const prev = { status: row.status, attempts: row.attempts, last_attempt_at: row.last_attempt_at };
  const at = now.toISOString();
  const { data: won } = await db.from("trial_charges")
    .update({ status: "charging", attempts: row.attempts + 1, last_attempt_at: at, last_error: null, updated_at: at })
    .eq("id", row.id).eq("status", row.status).eq("attempts", row.attempts).lte("next_attempt_at", at).select(CHARGE_COLS);
  const r = (won as TrialChargeRow[] | null)?.[0];
  if (!r) return "omitido";
  // Lo hicieron tester justo entre la revisión y el reclamo: se devuelve el intento (sin contar) y se aplaza.
  const { data: liveTester } = await db.from("tester_grants").select("id").eq("user_id", r.user_id).is("revoked_at", null).lte("starts_at", at).gt("expires_at", at).limit(1);
  if (liveTester?.length) {
    await db.from("trial_charges").update({ ...prev, updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    await testerHold(db, r.user_id);
    log("cobro aplazado por mes de tester", { userId: r.user_id, chargeId: r.id });
    return "aplazado";
  }

  // Ya paga por otro lado (eligió pagar antes desde Mi plan): este cobro sobra.
  if (await hasLivePaidSubscription(db, r.user_id)) {
    await db.from("trial_charges").update({ status: "superseded", next_attempt_at: null, updated_at: at }).eq("id", r.id).eq("status", "charging");
    log("cobro reemplazado por un plan ya pagado", { userId: r.user_id, chargeId: r.id });
    return "reemplazado";
  }
  const card = await loadCard(db, r.user_id);
  if (!card || card.status !== "active") {
    await db.from("trial_charges").update({ status: "failed", next_attempt_at: null, last_error: "sin tarjeta guardada", updated_at: at }).eq("id", r.id).eq("status", "charging");
    await notifyDecline(db, { ...r, status: "failed" }, null);
    return "sin_tarjeta";
  }

  if (providerOf(card) === "stripe") return stripeCharge(db, r, row, card, now);
  if (providerOf(card) === "tilopay") return tilopayCharge(db, r, row, card, now);
  if (promoApplies(r.promo, r.billing)) return onvoIntroCharge(db, r, row, card, now);

  if (!(await reserveFirst(db, r, "onvo", attemptKeyFor(r)))) return keyBlocked(db, r, prev, now);
  let subId: string | null = null;
  try {
    const sub = await createChargedSubscription({ customerId: card.provider_customer_id, paymentMethodId: card.provider_payment_method_id, plan: r.plan, billing: r.billing, userId: r.user_id, trialKey: r.idem_key, attempt: r.attempts });
    if (!sub?.id) throw new OnvoError("ONVO no devolvió la suscripción", 502);
    subId = sub.id;
    await recordSubscription(db, r, card.provider_customer_id, sub.id);
    if (firstChargeFailed(sub)) return await decline(db, r, `ONVO: ${String(sub.status)}`, sub.id, now);
    await db.from("trial_charges").update({ status: "pending", provider_subscription_id: sub.id, updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    log("cobro enviado a ONVO", { userId: r.user_id, chargeId: r.id, attempt: r.attempts, subscriptionId: sub.id });
    // Si el webhook llegó antes que esta fila, quedó en error: se procesa ahora (es el evento autenticado de ONVO).
    await replayWebhooks(db, sub.id, card.provider_customer_id);
    return "enviado";
  } catch (e) {
    if (subId) {
      // La suscripción existe en ONVO pero algo falló después: no se reintenta a ciegas.
      await db.from("trial_charges").update({ status: "pending", provider_subscription_id: subId, updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
      alert("suscripción creada pero no se pudo registrar", { chargeId: r.id, subscriptionId: subId, error: errInfo(e) });
      return "enviado";
    }
    const status = e instanceof OnvoError ? e.status : 0;
    if (status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 409 && status !== 429) {
      // Rechazo del banco o datos de la tarjeta: ONVO no creó la suscripción.
      return await decline(db, r, e instanceof Error ? e.message : "rechazado", null, now);
    }
    if (status === 401 || status === 403) {
      // Llave mal configurada: no es culpa de la persona. Se devuelve el intento y se avisa al equipo.
      await releaseChargeKey(db, firstKey(r, "onvo"), `ONVO ${status}`);
      await db.from("trial_charges").update({ status: row.status, attempts: row.attempts, next_attempt_at: new Date(now.getTime() + 3600_000).toISOString(), last_error: `ONVO ${status}`, updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
      alert("ONVO rechazó la llave al cobrar", { chargeId: r.id, status });
      return "sin_config";
    }
    // Tiempo agotado, red o 5xx: no sabemos si ONVO cobró. Queda por confirmar (nunca se reintenta a ciegas).
    await db.from("trial_charges").update({ status: "unknown", last_error: `sin respuesta de ONVO (${status || "red"})`, updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    alert("cobro por confirmar", { chargeId: r.id, attempt: r.attempts, status });
    return "por_confirmar";
  }
}

async function recordSubscription(db: SupabaseClient, r: TrialChargeRow, customerId: string, subId: string, provider: PayProvider = "onvo") {
  const { data: exists } = await db.from("subscriptions").select("id").eq("provider_subscription_id", subId).maybeSingle();
  if (exists) return;
  const { error } = await db.from("subscriptions").insert({
    user_id: r.user_id, provider, provider_customer_id: customerId, provider_subscription_id: subId,
    status: "incomplete", price_id: provider === "onvo" ? priceIdFor(r.plan, r.billing) : null, plan: r.plan, billing: r.billing,
  });
  if (error) throw new Error(`subscriptions: ${error.message}`);
}

/** Correo de la persona (Tilopay lo pide en cada cobro). */
export async function emailOf(db: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await db.auth.admin.getUserById(userId).catch(() => ({ data: null }));
  return data?.user?.email ?? null;
}

// ───────────────────────── Stripe: el primer cobro con la tarjeta guardada ─────────────────────────

/**
 * Primer cobro con la tarjeta guardada en Stripe. Síncrono, como Tilopay. El monto sale del servidor (plan y 50 % de la fila),
 * nunca de amount_minor. La orden es la misma para este intento: si la respuesta se pierde, se busca por ella (reconcileStripe).
 */
async function stripeCharge(db: SupabaseClient, r: TrialChargeRow, before: TrialChargeRow, card: CardFull, now: Date): Promise<AttemptResult> {
  const order = firstChargeOrder(r.idem_key, r.attempts);
  const subId = stripeSubId(order);
  const amountMinor = firstChargeMinor(r.plan, r.billing, r.promo);
  if (!(await reserveFirst(db, r, "stripe", order))) return keyBlocked(db, r, before, now);
  // La fila de la suscripción va primero (incomplete): si el proceso se cae después del cobro, la consulta la encuentra.
  await recordSubscription(db, r, card.provider_customer_id, subId, "stripe");
  await db.from("trial_charges").update({ provider_subscription_id: subId, updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
  const out = await stripeChargeSavedCard({ customerId: card.provider_customer_id, paymentMethodId: card.provider_payment_method_id, amountMinor, order, userId: r.user_id, description: `Banana Burn: ${planName(r.plan)}`, kind: "primer_cobro" });
  if (out.state === "declined") return decline(db, { ...r, provider_subscription_id: subId }, `Stripe: ${out.code}`, subId, now, "stripe");
  if (out.state === "unknown") {
    await db.from("trial_charges").update({ status: "unknown", last_error: `sin respuesta de Stripe (${out.error})`.slice(0, 300), updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    alert("cobro Stripe por confirmar", { chargeId: r.id, attempt: r.attempts });
    return "por_confirmar";
  }
  await db.from("trial_charges").update({ status: "pending", updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
  log("cobro aprobado por Stripe", { userId: r.user_id, chargeId: r.id, attempt: r.attempts });
  await activateStripe(db, subId, out.amountMinor, out.currency, order, now, amountMinor);
  return "enviado";
}

async function activateStripe(db: SupabaseClient, subId: string, amountMinor: number, currency: string, order: string, now: Date, expectedMinor: number) {
  const { data } = await db.from("subscriptions").select(SUB_COLS).eq("provider_subscription_id", subId).maybeSingle();
  const sub = data as SubscriptionRow | null;
  if (!sub) { alert("cobro Stripe aprobado sin suscripción registrada", { subscriptionId: subId }); return; }
  await activateVerified(db, sub, { periodStart: now.toISOString(), periodEnd: estimatePeriodEnd(now, sub.billing ?? "mes").toISOString(), amountMinor, currency, reference: order, provider: "stripe", expectedMinor, auto: true });
}

/** Intento de Stripe por confirmar: se busca el cobro de esta orden. Solo si Stripe no tiene ninguno se devuelve el intento. */
async function reconcileStripe(db: SupabaseClient, r: TrialChargeRow, card: CardFull, now: Date): Promise<"vinculado" | "reprogramado" | "sigue"> {
  const order = r.provider_subscription_id?.startsWith("str:") ? r.provider_subscription_id.slice(4) : firstChargeOrder(r.idem_key, r.attempts);
  const subId = stripeSubId(order);
  let pi;
  try {
    // El cliente del cobro es el de su suscripción: la tarjeta guardada pudo cambiar después.
    const { data: s } = await db.from("subscriptions").select("provider_customer_id").eq("provider_subscription_id", subId).maybeSingle();
    pi = await findIntentByOrder((s?.provider_customer_id as string | null | undefined) ?? card.provider_customer_id, order);
  } catch (e) {
    log("no se pudo consultar el cobro en Stripe", { chargeId: r.id, error: errInfo(e) });
    return "sigue";
  }
  if (!pi) {
    if (r.status !== "unknown" || now.getTime() - Date.parse(r.last_attempt_at ?? r.updated_at) <= UNKNOWN_GIVE_UP_MS) return "sigue";
    await db.from("trial_charges").update({ status: r.attempts <= 1 ? "scheduled" : "retry_scheduled", attempts: Math.max(0, r.attempts - 1), next_attempt_at: now.toISOString(), updated_at: nowIso() }).eq("id", r.id).eq("status", "unknown");
    await releaseChargeKey(db, firstKey(r, "stripe"), "no llegó a Stripe");
    log("intento por confirmar no llegó a Stripe: se reprograma", { chargeId: r.id });
    return "reprogramado";
  }
  const out = stripeOutcome(pi);
  if (out.state === "declined") { await decline(db, r, `Stripe: ${out.code} (consulta)`, subId, now, "stripe"); return "vinculado"; }
  if (out.state === "approved") {
    await recordSubscription(db, r, typeof pi.customer === "string" ? pi.customer : card.provider_customer_id, subId, "stripe");
    await db.from("trial_charges").update({ status: "pending", provider_subscription_id: subId, updated_at: nowIso() }).eq("id", r.id).in("status", ["unknown", "pending"]);
    await activateStripe(db, subId, out.amountMinor, out.currency, order, now, firstChargeMinor(r.plan, r.billing, r.promo));
    log("cobro Stripe por confirmar: aprobado", { chargeId: r.id });
    return "vinculado";
  }
  await reviewIfStuck(db, r, now, `Stripe ${order}`);
  return "sigue";
}

// ───────────────────────── Tilopay: el cobro del día 7 ─────────────────────────

/**
 * Cobro con la tarjeta guardada en Tilopay. Síncrono: la respuesta de Tilopay (servidor a servidor) dice si se aprobó.
 * El número de orden es el mismo para este intento: si la respuesta se pierde, la consulta por ese número lo resuelve.
 */
async function tilopayCharge(db: SupabaseClient, r: TrialChargeRow, before: TrialChargeRow, card: CardFull, now: Date): Promise<AttemptResult> {
  const order = trialOrderNumber(r.idem_key, r.attempts);
  const subId = tilopaySubId(order);
  const email = await emailOf(db, r.user_id);
  if (!email) {
    await db.from("trial_charges").update({ status: before.status, attempts: before.attempts, next_attempt_at: new Date(now.getTime() + 3600_000).toISOString(), last_error: "sin correo para Tilopay", updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    alert("cobro Tilopay sin correo de la persona", { chargeId: r.id });
    return "sin_config";
  }
  if (!(await reserveFirst(db, r, "tilopay", order))) return keyBlocked(db, r, before, now);
  // La fila de la suscripción va primero (incomplete): si el proceso se cae después del cobro, la consulta la encuentra.
  await recordSubscription(db, r, card.provider_customer_id, subId, "tilopay");
  await db.from("trial_charges").update({ provider_subscription_id: subId, updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
  const out = await chargeSavedCard({ token: card.provider_payment_method_id, email, amountMinor: r.amount_minor, orderNumber: order });
  if (out.state === "declined") return decline(db, { ...r, provider_subscription_id: subId }, `Tilopay: ${out.description}`, subId, now, "tilopay");
  if (out.state === "unknown") {
    await db.from("trial_charges").update({ status: "unknown", last_error: `sin respuesta de Tilopay (${out.error})`.slice(0, 300), updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    alert("cobro Tilopay por confirmar", { chargeId: r.id, attempt: r.attempts });
    return "por_confirmar";
  }
  await db.from("trial_charges").update({ status: "pending", updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
  log("cobro aprobado por Tilopay", { userId: r.user_id, chargeId: r.id, attempt: r.attempts });
  await activateTilopay(db, subId, r.amount_minor, order, now, expectedFirst(r));
  return "enviado";
}

/**
 * Monto esperado del primer cobro según el servidor (0043): con el 50 % solo si la fila ganó la promoción y es mensual.
 * Nunca se toma el monto guardado sin recalcularlo: si no coincide, se valida contra el precio normal (y no se activa).
 */
function expectedFirst(r: Pick<TrialChargeRow, "plan" | "billing" | "promo" | "amount_minor">): number | null {
  const exp = firstChargeMinor(r.plan, r.billing, r.promo);
  return promoApplies(r.promo, r.billing) && exp === r.amount_minor ? exp : null;
}

// ───────────────────────── ONVO: primer mes con 50 % (cobro único) ─────────────────────────

/**
 * Primer mes con 50 % en ONVO. Pasos:
 *   1. Crea el PaymentIntent por el monto del servidor (amount_minor recalculado). Si falla, no se cobró nada: se devuelve
 *      el intento y se reprograma en una hora.
 *   2. Registra la fila `subscriptions` (onvo-pi:<id>, incomplete) y la anota en trial_charges ANTES de confirmar: si la
 *      respuesta se pierde, la reconciliación consulta ese PaymentIntent.
 *   3. Confirma con la tarjeta guardada (servidor, llave secreta) y vuelve a leer el PaymentIntent (fuente de verdad):
 *      succeeded con el monto y la moneda esperados = activa un mes (activateVerified). requires_action (3DS) o rechazo =
 *      rechazo normal (muro, aviso y reintento al día siguiente). processing = "pending" hasta confirmarlo.
 * Al terminar el mes, onvo-intro.ts crea la suscripción normal (precio completo) con la misma tarjeta.
 */
async function onvoIntroCharge(db: SupabaseClient, r: TrialChargeRow, before: TrialChargeRow, card: CardFull, now: Date): Promise<AttemptResult> {
  const expected = expectedFirst(r);
  if (expected === null) {
    // La fila no cuadra con el servidor: nunca se cobra un monto que el servidor no calculó.
    await db.from("trial_charges").update({ status: before.status, attempts: before.attempts, next_attempt_at: new Date(now.getTime() + 3600_000).toISOString(), last_error: "monto de la promoción no coincide", updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    alert("primer mes con 50 %: monto no coincide con el servidor", { chargeId: r.id });
    return "sin_config";
  }
  if (!(await reserveFirst(db, r, "onvo", attemptKeyFor(r)))) return keyBlocked(db, r, before, now);
  let piId: string;
  try {
    const pi = await createPaymentIntent({ amountMinor: expected, customerId: card.provider_customer_id, description: `Banana Burn, ${planName(r.plan)}: primer mes con 50 % de descuento`, metadata: { userId: r.user_id, trialKey: r.idem_key, attempt: String(r.attempts), promo: "primer_mes_50" } });
    if (!pi?.id) throw new OnvoError("ONVO no devolvió el PaymentIntent", 502);
    piId = pi.id;
  } catch (e) {
    // Sin PaymentIntent no hay cobro posible: se devuelve el intento.
    const status = e instanceof OnvoError ? e.status : 0;
    await releaseChargeKey(db, firstKey(r, "onvo"), "sin PaymentIntent");
    await db.from("trial_charges").update({ status: before.status, attempts: before.attempts, next_attempt_at: new Date(now.getTime() + 3600_000).toISOString(), last_error: `ONVO ${status || "red"} al crear el cobro`, updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    alert("primer mes con 50 %: no se pudo crear el PaymentIntent", { chargeId: r.id, status });
    return status === 401 || status === 403 ? "sin_config" : "aplazado";
  }
  const subId = `${INTRO_PREFIX}${piId}`;
  await recordSubscription(db, r, card.provider_customer_id, subId, "onvo");
  await db.from("trial_charges").update({ provider_subscription_id: subId, updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
  try {
    await confirmPaymentIntent(piId, card.provider_payment_method_id);
  } catch (e) {
    const status = e instanceof OnvoError ? e.status : 0;
    if (status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 409 && status !== 429) return decline(db, { ...r, provider_subscription_id: subId }, e instanceof Error ? e.message : "rechazado", subId, now);
    // 5xx, red o llave: no sabemos si cobró. Se consulta el PaymentIntent (nunca se reintenta a ciegas).
    await db.from("trial_charges").update({ status: "unknown", last_error: `sin respuesta de ONVO al confirmar (${status || "red"})`, updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    alert("primer mes con 50 % por confirmar", { chargeId: r.id, status });
    return "por_confirmar";
  }
  return settleIntro(db, { ...r, provider_subscription_id: subId }, piId, expected, now, "charging");
}

/** Lee el PaymentIntent (fuente de verdad) y cierra el intento: activa, rechaza o lo deja pendiente. */
async function settleIntro(db: SupabaseClient, r: TrialChargeRow, piId: string, expected: number, now: Date, from: "charging" | "unknown" | "pending"): Promise<AttemptResult> {
  const subId = `${INTRO_PREFIX}${piId}`;
  let pi;
  try {
    pi = await getPaymentIntent(piId);
  } catch (e) {
    if (from === "charging") await db.from("trial_charges").update({ status: "unknown", last_error: "sin respuesta de ONVO al leer el cobro", updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    log("no se pudo leer el PaymentIntent", { chargeId: r.id, error: errInfo(e) });
    return "por_confirmar";
  }
  const out = intentOutcome(pi?.status);
  if (out === "declined") return decline(db, r, `ONVO: ${String(pi?.status)}`, subId, now);
  if (out === "approved") {
    await db.from("trial_charges").update({ status: "pending", updated_at: nowIso() }).eq("id", r.id).eq("status", from);
    const { data } = await db.from("subscriptions").select(SUB_COLS).eq("provider_subscription_id", subId).maybeSingle();
    const sub = data as SubscriptionRow | null;
    if (!sub) { alert("primer mes con 50 % cobrado sin suscripción registrada", { chargeId: r.id, subId }); return "enviado"; }
    const amt = typeof pi.amount === "number" ? pi.amount : null;
    const res = await activateVerified(db, sub, { periodStart: now.toISOString(), periodEnd: estimatePeriodEnd(now, "mes").toISOString(), amountMinor: amt, currency: typeof pi.currency === "string" ? pi.currency : null, reference: piId, provider: "onvo", expectedMinor: expected, auto: true });
    log("primer mes con 50 % cobrado", { userId: r.user_id, chargeId: r.id, ok: res.ok });
    return "enviado";
  }
  if (out === "processing") {
    await db.from("trial_charges").update({ status: "pending", updated_at: nowIso() }).eq("id", r.id).eq("status", from);
    return "enviado";
  }
  // Nunca se confirmó: no hubo cobro. Desde "charging" es raro (la confirmación respondió): queda por confirmar.
  if (from === "charging") {
    await db.from("trial_charges").update({ status: "unknown", last_error: "ONVO no confirmó el cobro", updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    return "por_confirmar";
  }
  return "por_confirmar";
}

/** Reconciliación del primer mes con 50 % (por confirmar o pendiente): se consulta el PaymentIntent. */
async function reconcileIntro(db: SupabaseClient, r: TrialChargeRow, now: Date): Promise<"vinculado" | "reprogramado" | "sigue"> {
  const piId = r.provider_subscription_id!.slice(INTRO_PREFIX.length);
  const expected = expectedFirst(r);
  if (expected === null) { alert("primer mes con 50 % por confirmar con monto que no coincide", { chargeId: r.id }); return "sigue"; }
  let pi;
  try { pi = await getPaymentIntent(piId); } catch { return "sigue"; }
  const out = intentOutcome(pi?.status);
  if (out === "not_confirmed" && now.getTime() - Date.parse(r.last_attempt_at ?? r.updated_at) > UNKNOWN_GIVE_UP_MS) {
    // El PaymentIntent existe pero nunca se confirmó: no hubo cobro. Se devuelve el intento para hacerlo de nuevo.
    await db.from("subscriptions").update({ status: "expired", updated_at: nowIso() }).eq("provider_subscription_id", r.provider_subscription_id!).eq("status", "incomplete");
    await db.from("trial_charges").update({ status: r.attempts <= 1 ? "scheduled" : "retry_scheduled", attempts: Math.max(0, r.attempts - 1), provider_subscription_id: null, next_attempt_at: now.toISOString(), updated_at: nowIso() }).eq("id", r.id).in("status", ["unknown", "pending"]);
    await releaseChargeKey(db, firstKey(r, "onvo"), "PaymentIntent sin confirmar");
    return "reprogramado";
  }
  if (out === "not_confirmed" || out === "processing") { await reviewIfStuck(db, r, now, `ONVO ${piId}`); return "sigue"; }
  await settleIntro(db, r, piId, expected, now, r.status === "pending" ? "pending" : "unknown");
  return "vinculado";
}

/** Activa la suscripción de un cobro de la prueba que Tilopay aprobó (respuesta del cobro o consulta de la orden). */
async function activateTilopay(db: SupabaseClient, subId: string, amountMinor: number, order: string, now: Date, expectedMinor: number | null = null) {
  const { data } = await db.from("subscriptions").select(SUB_COLS).eq("provider_subscription_id", subId).maybeSingle();
  const sub = data as SubscriptionRow | null;
  if (!sub) { alert("cobro Tilopay aprobado sin suscripción registrada", { subscriptionId: subId }); return; }
  const start = now.toISOString();
  await activateVerified(db, sub, { periodStart: start, periodEnd: estimatePeriodEnd(now, sub.billing ?? "mes").toISOString(), amountMinor, currency: "USD", reference: order, provider: "tilopay", expectedMinor, auto: true });
}

/** Intento de Tilopay "por confirmar": se consulta la orden. Nunca se reintenta a ciegas. */
async function reconcileTilopay(db: SupabaseClient, r: TrialChargeRow, now: Date): Promise<"vinculado" | "reprogramado" | "sigue"> {
  const order = trialOrderNumber(r.idem_key, r.attempts);
  const res = await consultOrder(order);
  const subId = r.provider_subscription_id ?? tilopaySubId(order);
  if (res.state === "approved") {
    await db.from("trial_charges").update({ status: "pending", updated_at: nowIso() }).eq("id", r.id).eq("status", "unknown");
    await activateTilopay(db, subId, res.amountMinor ?? r.amount_minor, order, now, expectedFirst(r));
    log("cobro Tilopay por confirmar: aprobado", { chargeId: r.id });
    return "vinculado";
  }
  if (res.state === "declined") { await decline(db, r, "Tilopay: rechazado (consulta)", subId, now, "tilopay"); return "vinculado"; }
  if (now.getTime() - Date.parse(r.last_attempt_at ?? r.updated_at) > UNKNOWN_GIVE_UP_MS) alert("cobro Tilopay por confirmar sin respuesta de la consulta: revisar en el portal de Tilopay", { chargeId: r.id, userId: r.user_id, order });
  await reviewIfStuck(db, r, now, `Tilopay ${order}`);
  return "sigue";
}

/** Rechazo: cancela la suscripción en ONVO (para que ONVO no reintente por su cuenta), programa el reintento (afterDecline) y avisa. */
async function decline(db: SupabaseClient, r: TrialChargeRow, reason: string, subId: string | null, now = new Date(), provider: PayProvider = "onvo"): Promise<"rechazado"> {
  if (subId) {
    if (provider === "onvo" && !isIntroSub(subId)) await cancelSubscription(subId).catch((e) => log("no se pudo cancelar la suscripción rechazada en ONVO", { subscriptionId: subId, error: errInfo(e) }));
    await db.from("subscriptions").update({ status: "expired", updated_at: nowIso() }).eq("provider_subscription_id", subId).eq("status", "incomplete");
  }
  const next = afterDecline(r, now);
  await db.from("trial_charges").update({ status: next.status, next_attempt_at: next.nextAttemptAt, last_error: reason.slice(0, 300), updated_at: nowIso() })
    .eq("id", r.id).in("status", ["charging", "pending", "unknown"]);
  await releaseChargeKey(db, firstKey(r, provider), "rechazado");
  log("cobro rechazado", { userId: r.user_id, chargeId: r.id, attempt: r.attempts, next: next.status });
  await notifyDecline(db, { ...r, status: next.status }, next.nextAttemptAt, now);
  return "rechazado";
}

/** Procesa de nuevo los webhooks de esta suscripción que llegaron antes de registrarla (quedaron en error). */
async function replayWebhooks(db: SupabaseClient, subId: string, customerId: string) {
  const since = new Date(Date.now() - 6 * 3600_000).toISOString();
  const [{ data: bySub }, { data: byCust }] = await Promise.all([
    db.from("payment_events").select("id,payload").eq("status", "error").eq("provider_subscription_id", subId).gte("received_at", since).limit(5),
    db.from("payment_events").select("id,payload").eq("status", "error").eq("payload->data->>customerId", customerId).gte("received_at", since).limit(5),
  ]);
  const seen = new Set<number>();
  const { processWebhook } = await import("@/lib/billing");
  for (const e of [...(bySub ?? []), ...(byCust ?? [])] as { id: number; payload: { type?: string; data?: Record<string, unknown> } }[]) {
    if (seen.has(e.id) || typeof e.payload?.type !== "string") continue;
    seen.add(e.id);
    await processWebhook({ type: e.payload.type, data: e.payload.data ?? {} }, JSON.stringify(e.payload)).catch((err) => log("no se pudo reprocesar el webhook", { id: e.id, error: errInfo(err) }));
  }
}

// ───────────────────────── Reconciliación ─────────────────────────

/**
 * Cobro sin confirmar hace más de un día: queda para revisión del equipo (alerta + fila en app_errors, visible en
 * /admin/salud) y deja de bloquear a la persona (puede pagar en la página de pago o guardar otra tarjeta, que no cobra
 * sola). Nunca se reintenta el cobro: la reconciliación sigue consultando al procesador.
 */
async function reviewIfStuck(db: SupabaseClient, r: TrialChargeRow, now: Date, what: string) {
  if (inReview(r)) { recordServerError("pagos/cobro-por-confirmar", "charge_review"); return; }
  if (r.status !== "unknown" && r.status !== "pending") return;
  if (!(now.getTime() - Date.parse(r.last_attempt_at ?? r.updated_at) > REVIEW_AFTER_MS)) return;
  await db.from("trial_charges").update({ last_error: `${REVIEW_PREFIX}${what}`.slice(0, 300), updated_at: nowIso() }).eq("id", r.id).eq("status", r.status);
  alert("cobro sin confirmar hace más de un día: revisar en el panel del procesador; la persona ya puede pagar o cambiar su tarjeta", { chargeId: r.id, userId: r.user_id, what });
  recordServerError("pagos/cobro-por-confirmar", "charge_review");
}

/**
 * Intento "por confirmar" (la respuesta de ONVO se perdió). Busca la suscripción de ESTE intento por metadata. Si ONVO no
 * guarda metadata (no documentado), nunca se reintenta: queda para revisión manual.
 */
async function reconcileUnknown(db: SupabaseClient, r: TrialChargeRow, now = new Date()): Promise<"vinculado" | "reprogramado" | "sigue"> {
  const card = await loadCard(db, r.user_id);
  if (!card) return "sigue";
  // Por la orden del intento; sin ella (se cayó antes de anotarla), por la tarjeta, salvo un intento viejo en revisión.
  if (r.provider_subscription_id?.startsWith("str:") || (providerOf(card) === "stripe" && !inReview(r))) return reconcileStripe(db, r, card, now);
  if (providerOf(card) === "tilopay" || r.provider_subscription_id?.startsWith("tlp:")) return reconcileTilopay(db, r, now);
  if (isIntroSub(r.provider_subscription_id)) return reconcileIntro(db, r, now);
  let subs;
  try {
    subs = await listCustomerSubscriptions(card.provider_customer_id);
  } catch (e) {
    log("no se pudo listar suscripciones en ONVO", { chargeId: r.id, error: errInfo(e) });
    return "sigue";
  }
  const match = subs.find((s) => matchesAttempt(s, r.idem_key, r.attempts));
  if (match) {
    await recordSubscription(db, r, card.provider_customer_id, match.id);
    if (firstChargeFailed(match)) { await decline(db, r, `ONVO: ${String(match.status)}`, match.id, now); return "vinculado"; }
    await db.from("trial_charges").update({ status: "pending", provider_subscription_id: match.id, updated_at: nowIso() }).eq("id", r.id).eq("status", "unknown");
    await replayWebhooks(db, match.id, card.provider_customer_id);
    log("intento por confirmar vinculado", { chargeId: r.id, subscriptionId: match.id });
    return "vinculado";
  }
  const metadataWorks = subs.length === 0 || subs.every((s) => s.metadata && typeof s.metadata === "object" && "trialKey" in (s.metadata as object));
  const old = now.getTime() - Date.parse(r.last_attempt_at ?? r.updated_at) > UNKNOWN_GIVE_UP_MS;
  if (old && metadataWorks) {
    // ONVO no tiene ninguna suscripción de este intento: no se creó. Se devuelve el intento para hacerlo de nuevo.
    await db.from("trial_charges").update({ status: r.attempts <= 1 ? "scheduled" : "retry_scheduled", attempts: Math.max(0, r.attempts - 1), next_attempt_at: now.toISOString(), updated_at: nowIso() }).eq("id", r.id).eq("status", "unknown");
    await releaseChargeKey(db, firstKey(r, "onvo"), "no llegó a ONVO");
    log("intento por confirmar no llegó a ONVO: se reprograma", { chargeId: r.id });
    return "reprogramado";
  }
  if (old) alert("intento por confirmar sin forma segura de verificarlo: revisar en el panel de ONVO", { chargeId: r.id, userId: r.user_id });
  await reviewIfStuck(db, r, now, `ONVO ${attemptKeyFor(r)}`);
  return "sigue";
}

/** "pending" sin webhook después de una hora: si ONVO ya marcó la suscripción como fallida, es un rechazo. Nunca activa. */
async function checkPending(db: SupabaseClient, r: TrialChargeRow, now = new Date()) {
  if (!r.provider_subscription_id || now.getTime() - Date.parse(r.updated_at) < 3600_000) return;
  if (isIntroSub(r.provider_subscription_id)) {
    const { data } = await db.from("subscriptions").select("status").eq("provider_subscription_id", r.provider_subscription_id).maybeSingle();
    if (data?.status === "active") { await db.from("trial_charges").update({ status: "succeeded", next_attempt_at: null, updated_at: nowIso() }).eq("id", r.id).eq("status", "pending"); return; }
    await reconcileIntro(db, r, now);
    return;
  }
  if (r.provider_subscription_id.startsWith("str:")) {
    const { data } = await db.from("subscriptions").select("status").eq("provider_subscription_id", r.provider_subscription_id).maybeSingle();
    if (data?.status === "active") { await db.from("trial_charges").update({ status: "succeeded", next_attempt_at: null, updated_at: nowIso() }).eq("id", r.id).eq("status", "pending"); return; }
    const card = await loadCard(db, r.user_id);
    if (card) await reconcileStripe(db, r, card, now);
    return;
  }
  if (r.provider_subscription_id.startsWith("tlp:")) {
    // Tilopay aprobó pero la activación no terminó (el proceso se cayó): se vuelve a consultar la orden.
    const { data } = await db.from("subscriptions").select("status").eq("provider_subscription_id", r.provider_subscription_id).maybeSingle();
    if (data?.status === "active") { await db.from("trial_charges").update({ status: "succeeded", next_attempt_at: null, updated_at: nowIso() }).eq("id", r.id).eq("status", "pending"); return; }
    const order = r.provider_subscription_id.slice(4);
    const res = await consultOrder(order);
    if (res.state === "approved") await activateTilopay(db, r.provider_subscription_id, res.amountMinor ?? r.amount_minor, order, now, expectedFirst(r));
    else await reviewIfStuck(db, r, now, `Tilopay ${order}`);
    return;
  }
  try {
    const sub = await getSubscription(r.provider_subscription_id);
    if (firstChargeFailed(sub)) await decline(db, r, `ONVO: ${String(sub.status)}`, r.provider_subscription_id, now);
    else await reviewIfStuck(db, r, now, `ONVO ${r.provider_subscription_id} (${String(sub.status ?? "?")})`.slice(0, 120));
  } catch (e) {
    log("no se pudo consultar la suscripción pendiente", { chargeId: r.id, error: errInfo(e) });
  }
}

async function tidy(db: SupabaseClient, r: TrialChargeRow, now: Date) {
  if (r.status === "charging" && now.getTime() - Date.parse(r.updated_at) > STALE_CHARGING_MS) {
    // El proceso se cayó a la mitad: no sabemos si llegó a ONVO.
    await db.from("trial_charges").update({ status: "unknown", updated_at: nowIso() }).eq("id", r.id).eq("status", "charging");
    return reconcileUnknown(db, { ...r, status: "unknown" }, now);
  }
  if (r.status === "unknown") return reconcileUnknown(db, r, now);
  if (r.status === "pending") return checkPending(db, r, now);
}

// ───────────────────────── Disparadores ─────────────────────────

/** Revisión al abrir la app: aviso del día 5, cobro que ya tocaba y reconciliación. Nunca lanza. */
export async function runDueForUser(userId: string, now = new Date()): Promise<AttemptResult | null> {
  const db = adminClient();
  if (!db) return null;
  try {
    const row = await loadRow(db, userId);
    if (!row) return null;
    await sendReminderIfDue(db, row, now);
    if (isDue(row, now)) return await attemptCharge(db, row, now);
    await tidy(db, row, now);
  } catch (e) {
    log("revisión al abrir la app falló", { userId, error: errInfo(e) });
  }
  return null;
}

export type SweepStats = { reminders: number; attempted: number; sent: number; declined: number; unknown: number; tidied: number; errors: number; planned?: PlannedCharge[] };

/**
 * Cron diario (/api/cron/recordatorios): avisos del día 5, cobros del día 7 y reintentos del día 8, y reconciliación.
 * dryRun: solo calcula y reporta (planned) con un cliente de solo lectura: sin avisos, sin reclamar filas y sin procesador.
 */
export async function sweepTrialCharges(now = new Date(), opts: { deadline?: number; limit?: number; chargeBy?: number; concurrency?: number; skipReminders?: boolean; dryRun?: boolean } = {}): Promise<SweepStats> {
  const out: SweepStats = { reminders: 0, attempted: 0, sent: 0, declined: 0, unknown: 0, tidied: 0, errors: 0 };
  const db = adminClient();
  if (!db) return out;
  if (opts.dryRun) {
    try {
      out.planned = await planTrialCharges(readOnly(db), now);
    } catch (e) {
      out.errors++;
      log("simulacro falló", { error: errInfo(e) });
    }
    return out;
  }
  const time = () => !opts.deadline || Date.now() < opts.deadline;
  const limit = Math.min(opts.limit ?? 300, 500);
  const at = now.toISOString();
  try {
    const soon = new Date(now.getTime() + 2 * 864e5).toISOString();
    const { data: rem } = await db.from("trial_charges").select(CHARGE_COLS).eq("status", "scheduled").is("reminder_sent_at", null).gt("charge_at", at).lte("charge_at", soon).order("charge_at").limit(limit);
    if (!opts.skipReminders) for (const r of (rem as TrialChargeRow[] | null) ?? []) { if (!time()) break; if (await sendReminderIfDue(db, r, now)) out.reminders++; }

    const { data: open } = await db.from("trial_charges").select(CHARGE_COLS).in("status", ["charging", "unknown", "pending"]).order("updated_at").limit(limit);
    for (const r of (open as TrialChargeRow[] | null) ?? []) { if (!time()) break; await tidy(db, r, now); out.tidied++; }

    const { data: due } = await db.from("trial_charges").select(CHARGE_COLS).in("status", ["scheduled", "retry_scheduled"]).lte("next_attempt_at", at).order("next_attempt_at").limit(limit);
    // Varios cobros a la vez (el 8 de noviembre vencen todas las cuentas de la beta con tarjeta): cada fila se reclama con un
    // UPDATE condicional en attemptCharge, así que dos trabajadores nunca cobran la misma.
    const queue = [...((due as TrialChargeRow[] | null) ?? [])];
    const worker = async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        // Un cobro nuevo puede tardar hasta 20 s: no se empieza si no alcanza el tiempo de la función (lo toma la próxima corrida).
        if (!time() || (opts.chargeBy && Date.now() >= opts.chargeBy)) return;
        out.attempted++;
        const row = r;
        const res = await attemptCharge(db, row, now).catch((e) => { out.errors++; log("intento falló", { chargeId: row.id, error: errInfo(e) }); return null; });
        if (res === "enviado") out.sent++;
        else if (res === "rechazado" || res === "sin_tarjeta") out.declined++;
        else if (res === "por_confirmar") out.unknown++;
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(opts.concurrency ?? 1, 6)) }, worker));
  } catch (e) {
    out.errors++;
    log("barrido falló", { error: errInfo(e) });
  }
  if (out.reminders || out.attempted || out.tidied) log("barrido", out);
  return out;
}

// ───────────────────────── Simulacro (dryRun) ─────────────────────────

const OPEN_STATUSES = ["charging", "unknown", "pending"];

/** Todos los cobros que vencen y los que están en vuelo, sin escribir (db de solo lectura) y sin límite de una corrida. */
async function planTrialCharges(db: SupabaseClient, now: Date): Promise<PlannedCharge[]> {
  const at = now.toISOString();
  const planned: PlannedCharge[] = [];
  // En vuelo: el cron solo consulta al procesador (nunca cobra de nuevo).
  const open = await readAll<TrialChargeRow>((a, b) => db.from("trial_charges").select(CHARGE_COLS).in("status", OPEN_STATUSES).order("id").range(a, b));
  for (const r of open) {
    planned.push({
      userId: r.user_id, fila: r.id, origen: r.kind === "beta" ? "fin_beta" : r.kind, procesador: r.provider_subscription_id?.startsWith("str:") ? "stripe" : r.provider_subscription_id?.startsWith("tlp:") ? "tilopay" : "onvo",
      plan: r.plan, billing: r.billing, montoMinor: r.amount_minor, montoEsperadoMinor: firstChargeMinor(r.plan, r.billing, r.promo), promo50: promoApplies(r.promo, r.billing),
      periodo: FIRST_CHARGE_PERIOD, accion: "consultar", motivo: `en vuelo (${r.status})`, cortesia: false, temporadaIncluida: r.billing === "anual",
    });
  }
  const due = await readAll<TrialChargeRow>((a, b) => db.from("trial_charges").select(CHARGE_COLS).in("status", ["scheduled", "retry_scheduled"]).lte("next_attempt_at", at).order("id").range(a, b));
  for (const r of due) {
    const p = await previewCharge(db, r, now);
    if (p) planned.push(p);
  }
  return planned;
}

/**
 * Lo que haría attemptCharge con esta fila, SOLO leyendo: las mismas revisiones y en el mismo orden, sin reclamar la fila,
 * sin llamar a ONVO ni a Tilopay y sin avisos. No lee el correo (dato personal) ni revisa la configuración del procesador:
 * responde "qué se cobraría con los procesadores encendidos".
 */
export async function previewCharge(db: SupabaseClient, row: TrialChargeRow, now = new Date()): Promise<PlannedCharge | null> {
  if (!isDue(row, now)) return null;
  const at = now.toISOString();
  const card = await loadCard(db, row.user_id);
  const provider = card ? providerOf(card) : null;
  const promo = promoApplies(row.promo, row.billing);
  const expected = firstChargeMinor(row.plan, row.billing, row.promo);
  // Lo que se mandaría: Tilopay cobra amount_minor de la fila, ONVO con 50 % el monto recalculado y ONVO normal el precio del plan.
  const amount = provider === "tilopay" ? row.amount_minor : provider === "stripe" || promo ? expected : expectedAmountMinor(row.plan, row.billing);
  const { data: grants } = await db.from("comp_grants").select("source,starts_at").eq("user_id", row.user_id).is("revoked_at", null).gt("expires_at", at).limit(20);
  const g = (grants as { source: string | null; starts_at: string }[] | null) ?? [];
  const p: PlannedCharge = {
    userId: row.user_id, fila: row.id, origen: row.status === "retry_scheduled" ? "reintento" : row.kind === "beta" ? "fin_beta" : row.kind, procesador: provider,
    plan: row.plan, billing: row.billing, montoMinor: amount, montoEsperadoMinor: expected, promo50: promo, periodo: FIRST_CHARGE_PERIOD,
    accion: "cobrar", motivo: null, cortesia: g.some((x) => x.source !== "condominio" && Date.parse(x.starts_at) <= now.getTime()), temporadaIncluida: row.billing === "anual",
  };
  const skip = (motivo: string): PlannedCharge => ({ ...p, accion: "omitir", motivo });
  const { data: tester } = await db.from("tester_grants").select("id").eq("user_id", row.user_id).is("revoked_at", null).lte("starts_at", at).gt("expires_at", at).limit(1);
  if (tester?.length) return skip("tester");
  if (g.some((x) => x.source === "condominio")) return skip("condominio");
  if (row.kind === "beta" && now.getTime() < Date.parse(BETA_GRACE_UNTIL)) return skip("beta_aun_no");
  const { data: open } = await db.from("subscriptions").select("provider_subscription_id").eq("user_id", row.user_id).eq("status", "incomplete").gte("created_at", new Date(now.getTime() - CHECKOUT_WINDOW_MS).toISOString()).limit(10);
  if (((open as { provider_subscription_id: string | null }[] | null) ?? []).some((s) => s.provider_subscription_id !== row.provider_subscription_id)) return skip("compra_en_curso");
  if (await hasLivePaidSubscription(db, row.user_id)) return skip("ya_paga");
  if (!card || card.status !== "active" || !provider) return skip("sin_tarjeta");
  if (provider === "onvo" && promo && expectedFirst(row) === null) return skip("monto_no_coincide");
  const held = await chargeKeyHeld(db, firstKey(row, provider));
  if (held === null) return skip("sin_llaves_0062");
  if (held) return skip("llave_ocupada");
  return p;
}

// ───────────────────────── Ganchos del webhook (billing.ts) ─────────────────────────

/** Una suscripción quedó activa por webhook: si era el cobro de la prueba, queda cobrado; si no, el cobro programado sobra. */
export async function trialOnActivated(db: SupabaseClient, sub: { user_id: string; provider_subscription_id: string | null }) {
  const at = nowIso();
  if (sub.provider_subscription_id) {
    const { data } = await db.from("trial_charges").update({ status: "succeeded", next_attempt_at: null, updated_at: at })
      .eq("provider_subscription_id", sub.provider_subscription_id).in("status", ["pending", "unknown", "charging"]).select("id");
    if (data?.length) { log("cobro de la prueba confirmado por webhook", { userId: sub.user_id, subscriptionId: sub.provider_subscription_id }); return; }
  }
  await db.from("trial_charges").update({ status: "superseded", next_attempt_at: null, updated_at: at }).eq("user_id", sub.user_id).in("status", ["scheduled", "retry_scheduled", "failed"]);
}

/** Webhook de renovación fallida de la suscripción creada por el cobro de la prueba: es el rechazo del día 7. true si era nuestra. */
export async function trialOnRenewalFailed(db: SupabaseClient, subscriptionId: string): Promise<boolean> {
  const { data } = await db.from("trial_charges").select(CHARGE_COLS).eq("provider_subscription_id", subscriptionId).in("status", ["pending", "unknown", "charging"]).maybeSingle();
  const r = data as TrialChargeRow | null;
  if (!r) return false;
  await decline(db, r, "rechazado por el banco (webhook)", subscriptionId);
  return true;
}

/** ¿Un cobro de la prueba de este cliente de ONVO está en vuelo? Entonces un webhook "desconocido" se reintenta (500). */
export async function trialChargeInFlight(db: SupabaseClient, customerId: string | null): Promise<boolean> {
  if (!customerId) return false;
  const { data: pm } = await db.from("payment_methods").select("user_id").eq("provider_customer_id", customerId).maybeSingle();
  if (!pm?.user_id) return false;
  const { data } = await db.from("trial_charges").select("id").eq("user_id", pm.user_id).in("status", ["charging", "unknown"]).maybeSingle();
  return Boolean(data);
}
