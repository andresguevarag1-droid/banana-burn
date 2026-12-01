import "server-only";
// Tilopay (0042): cobros fuera de Costa Rica con nuestro propio motor de cobro. Servidor, service_role.
//
//   1. startTilopayCard(): pide a Tilopay la página segura para guardar la tarjeta y devuelve su URL. La persona vuelve a
//      /api/pagos/tilopay/vuelta con un estado firmado (HMAC, 2 horas) y la sesión abierta.
//   2. handleTilopayReturn(): guarda el token (saveVerifiedCard, mismas reglas de prueba que ONVO) o, en una compra directa,
//      confirma la orden CONSULTANDO a Tilopay (los parámetros del navegador nunca dan acceso solos).
//   3. sweepTilopayRenewals(): cron diario. Cobra con la tarjeta guardada al vencer el periodo; si se rechaza, past_due y
//      reintento diario hasta 3 veces; después se cancela.
// Regla de oro: solo la respuesta de Tilopay servidor a servidor (cobro o consulta) da acceso, vía activateVerified().
// Llave única (0062, charge-keys.ts): antes de cobrar una renovación se reserva (usuario, inicio del periodo, "tilopay").
// Simulacro (dryRun): previewRenewal() dice qué se cobraría, solo leyendo y sin llamar a Tilopay.
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import type { Viewer } from "@/lib/supabase/server";
import type { SubscriptionRow } from "@/lib/entitlements";
import { PLANS, type Billing, type PlanId } from "@/lib/plans";
import { BillingError, SUB_COLS, activateVerified, recordAppEvent, syncProfilePlan } from "@/lib/billing";
import { ConsentMismatch, cardSaveContext, checkConsent, emailOf, promoBeforeCard, recordConsent, replaceCard, saveVerifiedCard, startsRecurring, type Consent, type SaveCardResult, type VerifiedCard } from "@/lib/trial-billing";
import { CONSENT_VERSION } from "@/lib/billing-consent";
import { amountMinorFor, chargeBusy, discountedMinor } from "@/lib/trial";
import { recordServerError } from "@/lib/monitor/server";
import { estimatePeriodEnd, expectedAmountMinor, profilePlanFor } from "@/lib/onvo";
import {
  chargeSavedCard, checkoutOrderNumber, consultOrder, isPromoOrder, promoOrderNumber, createPaymentUrl, createTokenizeUrl, isTilopayConfigured, readReturn, tilopayOfferedTo,
  renewalOrderNumber, signState, tilopayCustomerId, tilopaySubId, type ChargeOutcome, type ReturnState,
} from "@/lib/tilopay";
import { sendPaymentFailed, sendSubscriptionCanceled } from "@/lib/email";
import { errInfo } from "@/lib/security/log";
import { logInfo } from "@/lib/log";
import { recordPaymentFailed } from "@/lib/pago-fallo-server";
import { failKind, type FailKind } from "@/lib/pago-fallo";
import { PENDING_PREFIX, RENEWAL_REVIEW_AFTER_MS, REVIEW_PREFIX, pendingRef, releaseKeyAfter, renewalNext, type RenewalStep } from "@/lib/tilopay-renewal";
import { chargeKeyHeld, periodOf, releaseChargeKey, reserveChargeKey } from "@/lib/charge-keys";
import { readOnly } from "@/lib/supabase/read-only";
import { readAll, type PlannedCharge } from "@/lib/cobros-simulacro";
export { RENEWAL_MAX_ATTEMPTS, renewalNext, type RenewalStep } from "@/lib/tilopay-renewal";

const log = (msg: string, meta?: Record<string, unknown>) => console.info(JSON.stringify({ scope: "tilopay", msg, ...meta }));
const alert = (msg: string, meta?: Record<string, unknown>) => console.error(JSON.stringify({ scope: "tilopay", msg: `ALERTA ${msg}`, ...meta }));
const nowIso = () => new Date().toISOString();
const planName = (p: PlanId | null) => PLANS.find((x) => x.id === p)?.name ?? "Banana Burn";

function admin(): SupabaseClient {
  const a = adminClient();
  if (!a) throw new BillingError("Pagos no configurados: falta SUPABASE_SERVICE_ROLE_KEY.", 503);
  return a;
}

/** Iniciar: solo a quien se le ofrece (modo staff = solo el equipo). La vuelta solo exige el motor encendido. */
function offered(v: Viewer) {
  if (!tilopayOfferedTo(v.role)) throw new BillingError("Los pagos con tarjetas de otros países aún no están activos.", 503);
}

function ready() {
  if (!isTilopayConfigured()) throw new BillingError("Los pagos con tarjetas de otros países aún no están activos.", 503);
}

/** Adónde vuelve la persona después de Tilopay. */
export type ReturnTo = "suscripcion" | "app";
const returnUrl = (origin: string, state: string) => `${origin}/api/pagos/tilopay/vuelta?s=${encodeURIComponent(state)}`;

// ───────────────────────── 1. Guardar tarjeta (prueba) ─────────────────────────

export async function startTilopayCard(v: Viewer, plan: PlanId, billing: Billing, origin: string, consent: Consent = null): Promise<{ url: string }> {
  ready();
  offered(v);
  const db = admin();
  // Mismas reglas que con ONVO: si ya paga (y no puede cambiar la tarjeta de su plan) o hay un cobro en curso, no se abre la
  // página. Con un plan de Tilopay que se renueva, guardar la tarjeta la cambia para la renovación (trial-billing.ts).
  const ctx = await cardSaveContext(db, v, new Date(), "tilopay");
  // #329: un plan nuevo se programa (o cobra) solo con el consentimiento y sus montos, que viajan en el estado firmado hasta
  // la vuelta. Aquí todavía no hay tarjeta: la vuelta revisa otra vez con su huella (una tarjeta que ya usó el 50 %).
  const promo = ctx.mode === "trial" && startsRecurring(ctx.plan) ? await promoBeforeCard(db, v.id, ctx.plan, ctx.row) : null;
  if (ctx.mode === "trial" && startsRecurring(ctx.plan)) checkConsent(consent, plan, billing, promo);
  // #357: pago desde el día 1. No hay prueba: en vez de la página de "guardar tarjeta" (que muestra "Total $0.10" y luego
  // cobra aparte), se abre la página de PAGO de Tilopay con el monto de hoy. La consulta del cobro guarda la tarjeta para el mes 2.
  if (ctx.mode === "trial" && ctx.plan.do === "create" && ctx.plan.kind === "inmediato") return startTilopayPayToday(db, v, plan, billing, origin, consent, Boolean(promo));
  const state = signState({ u: v.id, p: "tarjeta", plan, billing, n: randomBytes(9).toString("base64url"), ...(consent ? { c: CONSENT_VERSION, fa: consent.firstMinor, fu: consent.fullMinor, ...(consent.ipCountry ? { cc: consent.ipCountry } : {}) } : {}) });
  const url = await createTokenizeUrl({ redirect: returnUrl(origin, state), email: v.email, name: v.name });
  log("página para guardar tarjeta", { userId: v.id });
  return { url };
}

/**
 * #357: el primer cobro de una cuenta del pago desde el día 1, en la página de pago de Tilopay: "Total $4.99" (o el año) en
 * vez de la verificación de centavos. Mismo camino que la compra directa (consulta servidor a servidor, guarda la tarjeta
 * para renovar), con el consentimiento guardado antes de abrir la página y la orden marcada si lleva el 50 % (isPromoOrder).
 */
async function startTilopayPayToday(db: SupabaseClient, v: Viewer, plan: PlanId, billing: Billing, origin: string, consent: Consent, promo: boolean): Promise<{ url: string }> {
  const withPromo = promo && billing === "mes";
  const full = amountMinorFor(plan, billing);
  const amountMinor = withPromo ? discountedMinor(full) : full;
  const now = new Date();
  await recordConsent(db, v.id, { plan, billing, firstMinor: amountMinor, fullMinor: full, firstChargeAt: now.toISOString(), processor: "tilopay", ipCountry: consent?.ipCountry ?? null }, now);
  const nonce = randomBytes(12).toString("hex");
  const order = withPromo ? promoOrderNumber(nonce) : checkoutOrderNumber(nonce);
  const subId = tilopaySubId(order);
  const { error } = await db.from("subscriptions").insert({
    user_id: v.id, provider: "tilopay", provider_customer_id: tilopayCustomerId(v.id), provider_subscription_id: subId,
    status: "incomplete", price_id: null, plan, billing,
  });
  if (error) throw new BillingError("No se pudo iniciar el pago. Intenta de nuevo.", 500);
  const state = signState({ u: v.id, p: "pago", plan, billing, n: randomBytes(9).toString("base64url"), o: order });
  const url = await createPaymentUrl({ redirect: returnUrl(origin, state), email: v.email, name: v.name, amountMinor, orderNumber: order, country: v.country ?? null, returnData: Buffer.from(order).toString("base64") });
  await recordAppEvent(db, `app.checkout_started:${subId}`, "app.checkout_started", v.id, subId, { plan, billing, provider: "tilopay", pay_today: true, promo: withPromo });
  log("pago de hoy iniciado", { userId: v.id, plan, billing, promo: withPromo });
  return { url };
}

// ───────────────────────── Compra directa (página de pago) ─────────────────────────

export async function startTilopayCheckout(v: Viewer, plan: PlanId, billing: Billing, origin: string, country: string | null): Promise<{ url: string }> {
  ready();
  offered(v);
  const db = admin();
  const { data: rows } = await db.from("subscriptions").select(SUB_COLS).eq("user_id", v.id).order("created_at", { ascending: false }).limit(20);
  const subs = (rows as SubscriptionRow[] | null) ?? [];
  if (subs.some((r) => r.plan === plan && r.billing === billing && profilePlanFor(r) !== "free" && !r.cancel_at_period_end && r.status !== "canceled")) throw new BillingError("Ya tienes este plan activo.", 409);
  const { data: tc } = await db.from("trial_charges").select("status,last_error").eq("user_id", v.id).maybeSingle();
  if (chargeBusy(tc as { status: "unknown"; last_error: string | null } | null)) throw new BillingError("Estamos procesando el cobro de tu plan con tu tarjeta guardada. Revisa en unos minutos.", 409);

  const order = checkoutOrderNumber(randomBytes(12).toString("hex"));
  const subId = tilopaySubId(order);
  const { error } = await db.from("subscriptions").insert({
    user_id: v.id, provider: "tilopay", provider_customer_id: tilopayCustomerId(v.id), provider_subscription_id: subId,
    status: "incomplete", price_id: null, plan, billing,
  });
  if (error) throw new BillingError("No se pudo iniciar el pago. Intenta de nuevo.", 500);
  const state = signState({ u: v.id, p: "pago", plan, billing, n: randomBytes(9).toString("base64url"), o: order });
  const url = await createPaymentUrl({
    redirect: returnUrl(origin, state), email: v.email, name: v.name, amountMinor: expectedAmountMinor(plan, billing), orderNumber: order,
    country, returnData: Buffer.from(order).toString("base64"),
  });
  await recordAppEvent(db, `app.checkout_started:${subId}`, "app.checkout_started", v.id, subId, { plan, billing, provider: "tilopay" });
  log("checkout iniciado", { userId: v.id, plan, billing });
  return { url };
}

// ───────────────────────── 2. La vuelta ─────────────────────────

/** `monto`: la tarjeta ya no gana el 50 % que decía el texto aceptado (#329); no se guardó nada y Mi plan muestra el monto real. */
export type ReturnOutcome = "tarjeta_ok" | "pago_ok" | "confirmando" | "rechazada" | "sin_tarjeta" | "monto";
/** Resultado de la vuelta. `kind`: por qué no se completó (pago-fallo.ts), para el mensaje y el botón de reintentar. */
export type ReturnResult = { outcome: ReturnOutcome; result?: SaveCardResult; kind?: FailKind };

let namesLogged = false;

/** Tilopay devolvió un código distinto de "1": se guarda solo el código; la descripción solo ayuda a clasificarlo. */
async function browserDecline(db: SupabaseClient, userId: string, s: ReturnState, code: string, description: string | null, subId: string | null): Promise<FailKind> {
  return recordPaymentFailed(db, { userId, provider: "tilopay", stage: "vuelta", code, hint: description, subId, plan: s.plan, billing: s.billing });
}

export async function handleTilopayReturn(v: Viewer, s: ReturnState, q: URLSearchParams, now = new Date()): Promise<ReturnResult> {
  ready();
  const db = admin();
  const r = readReturn(q);
  // Los parámetros de vuelta de Tilopay no están documentados: anotamos SOLO sus nombres (nunca valores) para confirmarlos.
  if (!namesLogged) {
    namesLogged = true;
    logInfo("pagos", "tilopay_return_params", { purpose: s.p, names: [...new Set([...q.keys()])].filter((k) => k !== "s").sort().join(",").slice(0, 300) });
  }

  if (s.p === "tarjeta") return returnTarjeta(db, v, s, r, now) as Promise<ReturnResult>; // con sesión nunca es null
  return returnPago(db, v.id, s, r, now);
}

/**
 * Vuelta SIN sesión (otro navegador, cookie perdida al volver del banco). El estado firmado dice de quién es la orden o la
 * tarjeta. Compra directa: la consulta a Tilopay decide, igual que el cron, pero en el momento. Tarjeta (#313): desde el
 * 23 de noviembre de 2026 la prueba empieza con la tarjeta (card-required.ts), así que se guarda igual que con sesión; si no,
 * una tarjeta de otro país que vuelve sin la cookie nunca empieza su prueba.
 */
export async function handleTilopayReturnNoSession(s: ReturnState, q: URLSearchParams, now = new Date()): Promise<ReturnResult | null> {
  ready();
  const db = admin();
  if (s.p === "tarjeta") return returnTarjeta(db, await ownerOf(db, s.u), s, readReturn(q), now, true);
  return returnPago(db, s.u, s, readReturn(q), now, false);
}

/** La persona del estado firmado, sin sesión. Guardar la tarjeta solo usa su id y su correo (Tilopay lo pide al quitar la anterior). */
async function ownerOf(db: SupabaseClient, userId: string): Promise<Viewer> {
  return { demo: false, id: userId, email: (await emailOf(db, userId)) ?? "", name: "", role: "free", plan: "free", onboarded: true, tz: "America/Costa_Rica", country: null };
}

/** Vuelta de "guardar tarjeta": guarda el token con las mismas reglas de prueba que ONVO (saveVerifiedCard). */
async function returnTarjeta(db: SupabaseClient, v: Viewer, s: ReturnState, r: ReturnType<typeof readReturn>, now: Date, noSession = false): Promise<ReturnResult | null> {
  // Tilopay dijo que no (code distinto de "1"): nunca se guarda un token, aunque venga en la URL.
  if (r.code && r.code !== "1") return { outcome: "rechazada", kind: await browserDecline(db, v.id, s, r.code, r.description, null) };
  if (!r.token) {
    await recordPaymentFailed(db, { userId: v.id, provider: "tilopay", stage: "tarjeta", code: "sin_tarjeta", plan: s.plan, billing: s.billing });
    return { outcome: "sin_tarjeta" };
  }
  // El token viene del navegador (la vuelta de processTokenize no está documentada y no hay consulta para verificarlo).
  // Lo protege: el estado firmado de ESTA persona (la ruta), que no esté guardado en otra cuenta (storeCard) y que un
  // token inventado no da más que la prueba: antes de CARD_REQUIRED_FROM la prueba no depende de la tarjeta; desde entonces
  // abre los mismos 7 días que antes eran sin tarjeta. El 50 % es solo el monto del primer cobro, que con un token falso se
  // rechaza (muro, como cualquier rechazo).
  const ctx = await cardSaveContext(db, v, now, "tilopay");
  // Sin sesión solo se empieza la prueba: cambiar la tarjeta de una suscripción que ya paga pide entrar (un estado firmado
  // filtrado no puede reemplazar la tarjeta que cobra). null: la ruta manda a entrar y a Mi plan para reintentar.
  if (noSession && ctx.mode === "replace") return null;
  const card: VerifiedCard = { provider: "tilopay", customerId: tilopayCustomerId(v.id), paymentMethodId: r.token, brand: r.brand, last4: r.last4, expMonth: null, expYear: null };
  if (ctx.mode === "replace") return { outcome: "tarjeta_ok", result: await replaceCard(db, v, card, ctx.subs, now) };
  const consent = s.c === CONSENT_VERSION && typeof s.fa === "number" && typeof s.fu === "number" ? { ipCountry: s.cc ?? null, firstMinor: s.fa, fullMinor: s.fu } : null;
  let result: SaveCardResult;
  try {
    result = await saveVerifiedCard(db, v, card, { plan: s.plan, billing: s.billing, consent }, ctx.row, ctx.plan, now);
  } catch (e) {
    if (!(e instanceof ConsentMismatch)) throw e;
    // El token no se guardó: quien vuelve a Mi plan ve el monto correcto y guarda la tarjeta otra vez.
    log("tarjeta de Tilopay sin el 50 % que aceptó: no se guarda", { userId: v.id });
    return { outcome: "monto" };
  }
  if (result.outcome === "rechazado") {
    const kind = await recordPaymentFailed(db, { userId: v.id, provider: "tilopay", stage: "tarjeta", code: "rechazada", plan: s.plan, billing: s.billing });
    return { outcome: "rechazada", result, kind };
  }
  return { outcome: result.outcome === "por_confirmar" ? "confirmando" : "tarjeta_ok", result };
}

async function returnPago(db: SupabaseClient, userId: string, s: ReturnState, r: ReturnType<typeof readReturn>, now: Date, withToken = true): Promise<ReturnResult> {
  // Compra directa: el número de orden viene del estado firmado, no del navegador.
  const order = s.o;
  if (!order) return { outcome: "rechazada", kind: "error" };
  if (r.order && r.order !== order) { alert("vuelta con otra orden", { userId }); return { outcome: "rechazada", kind: "error" }; }
  const c = await confirmCheckout(db, order, withToken ? r.token : null, now, userId);
  const subId = tilopaySubId(order);
  // Tilopay ya dijo en la vuelta que no (code distinto de "1") y la consulta no lo contradice: rechazada, con su motivo.
  // La fila sigue pendiente: si la consulta luego dice aprobada, el cron la activa igual.
  if (r.code && r.code !== "1" && (c.outcome === "confirmando" || c.outcome === "rechazada")) return { outcome: "rechazada", kind: c.outcome === "rechazada" && c.kind ? c.kind : await browserDecline(db, userId, s, r.code, r.description, subId) };
  if (c.outcome === "rechazada" && r.code === "1") return { outcome: "confirmando", kind: "sin_confirmar" };
  if (c.outcome === "confirmando") {
    await recordPaymentFailed(db, { userId, provider: "tilopay", stage: "confirmacion", code: "sin_confirmar", subId, plan: s.plan, billing: s.billing }, now);
    return { outcome: "confirmando", kind: "sin_confirmar" };
  }
  return c;
}

/** Sin respuesta de Tilopay pasado este tiempo, la orden ya no está en curso (Tilopay la da por error a las 2 horas). */
export const CHECKOUT_ABANDON_MS = 2 * 3600_000;

/**
 * Confirma una compra directa consultando la orden en Tilopay. Aprobada y con el monto esperado: activa y guarda la tarjeta
 * para las renovaciones. Rechazada: la suscripción pendiente vence. Sin respuesta clara: queda pendiente (el cron insiste).
 */
async function confirmCheckout(db: SupabaseClient, order: string, browserToken: string | null, now: Date, viewerId: string | null = null): Promise<ReturnResult> {
  const subId = tilopaySubId(order);
  const { data } = await db.from("subscriptions").select(SUB_COLS).eq("provider_subscription_id", subId).maybeSingle();
  const sub0 = data as SubscriptionRow | null;
  if (!sub0) return { outcome: "rechazada", kind: "error" };
  if (viewerId && sub0.user_id !== viewerId) { alert("vuelta de una compra de otra cuenta", { userId: viewerId }); return { outcome: "rechazada", kind: "error" }; }
  if (sub0.status === "active") return { outcome: "pago_ok" };
  const fail = (code: string) => recordPaymentFailed(db, { userId: sub0.user_id, provider: "tilopay", stage: "confirmacion", code, subId, plan: sub0.plan, billing: sub0.billing }, now);
  // Siempre se consulta a Tilopay, aunque la fila ya no esté pendiente (p. ej. otro plan la reemplazó): si el cobro se
  // aprobó, nunca se pierde en silencio.
  const res = await consultOrder(order);
  if (res.state === "declined") {
    await db.from("subscriptions").update({ status: "expired", updated_at: nowIso() }).eq("id", sub0.id).eq("status", "incomplete");
    return { outcome: "rechazada", kind: sub0.status === "incomplete" ? await fail(res.code ?? "rechazada") : failKind(res.code ?? "rechazada") };
  }
  if (res.state !== "approved") {
    if (sub0.status !== "incomplete") return { outcome: "rechazada", kind: "error" };
    // Más de 2 horas y Tilopay no conoce la orden: la persona no terminó el pago (cerró la página o la verificación del banco).
    if (now.getTime() - Date.parse(sub0.created_at) > CHECKOUT_ABANDON_MS) await fail(res.why === "sin_orden" ? "abandono" : "sin_confirmar");
    return { outcome: "confirmando", kind: "sin_confirmar" };
  }
  let sub = sub0;
  if (sub0.status !== "incomplete") {
    // Aprobada pero la fila ya venció o se canceló. Si ya tiene otro plan pagado vigente, pagó dos veces: alerta de reembolso.
    const { data: others } = await db.from("subscriptions").select(SUB_COLS).eq("user_id", sub0.user_id).neq("id", sub0.id).in("status", ["active", "trialing", "past_due"]);
    if (((others as SubscriptionRow[] | null) ?? []).some((o) => profilePlanFor(o) !== "free")) {
      alert("compra Tilopay aprobada con otro plan ya activo: revisar reembolso", { userId: sub0.user_id, order });
      recordServerError("pagos/reembolso", "refund_review");
      return { outcome: "pago_ok" };
    }
    // Sin otro plan: se reactiva la fila y se activa con el cobro verificado.
    const { data: back } = await db.from("subscriptions").update({ status: "incomplete", cancel_at_period_end: false, canceled_at: null, updated_at: nowIso() }).eq("id", sub0.id).in("status", ["expired", "canceled"]).select(SUB_COLS);
    const row = (back as SubscriptionRow[] | null)?.[0];
    if (!row) return { outcome: "confirmando" };
    sub = row;
    log("compra Tilopay aprobada después de vencer: se reactiva", { userId: sub.user_id });
  }
  // La tarjeta para renovar: la que dice Tilopay en la consulta; la del navegador solo si no es de otra cuenta.
  let token = res.token;
  if (!token && browserToken) {
    const { data: taken } = await db.from("payment_methods").select("user_id").eq("provider_payment_method_id", browserToken).neq("user_id", sub.user_id).limit(1);
    token = taken?.length ? null : browserToken;
  }
  if (token) {
    const { error } = await db.from("payment_methods").upsert({
      user_id: sub.user_id, provider: "tilopay", provider_customer_id: tilopayCustomerId(sub.user_id), provider_payment_method_id: token,
      brand: null, last4: null, exp_month: null, exp_year: null, status: "active", disconnected_at: null, updated_at: now.toISOString(),
    }, { onConflict: "user_id" });
    if (error) alert("compra Tilopay aprobada pero no se pudo guardar la tarjeta: no podrá renovarse sola", { userId: sub.user_id });
  } else alert("compra Tilopay aprobada sin token de tarjeta: no podrá renovarse sola", { userId: sub.user_id });
  // #357: la orden del pago de hoy con el 50 % se valida contra el monto con descuento (lo calcula el servidor, no el navegador).
  const expectedMinor = isPromoOrder(order) && sub.plan && sub.billing === "mes" ? discountedMinor(amountMinorFor(sub.plan, "mes")) : undefined;
  const r = await activateVerified(db, sub, {
    periodStart: now.toISOString(), periodEnd: estimatePeriodEnd(now, sub.billing ?? "mes").toISOString(),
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
      await confirmCheckout(db, s.provider_subscription_id.slice(4), null, now).catch((e) => { out.errors++; log("consulta de compra falló", { error: errInfo(e) }); });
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
