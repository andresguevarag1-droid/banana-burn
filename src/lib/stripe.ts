// Cliente REST mínimo de Stripe. SOLO SERVIDOR: usa STRIPE_SECRET_KEY y STRIPE_WEBHOOK_SECRET.
import "server-only";
// Nunca importes este archivo desde un componente "use client" (la llave publicable sale por la API, no de aquí).
//
// Stripe es el único procesador de los pagos y tarjetas nuevos, en todos los países (16 dic 2026), a nombre de Atlas Solutions
// CR LLC y con NUESTRO motor de cobro: un PaymentIntent para el pago de hoy que guarda la tarjeta (setup_future_usage) y
// cobros "off_session" para las renovaciones. Sin Stripe Billing (0.7 % extra): los periodos los lleva subscriptions.
//
// Referencias (API pública de Stripe, versión fijada en STRIPE_API_VERSION):
//   Cliente        POST /v1/customers                  { email, name, metadata[user_id] }
//   Pago de hoy    POST /v1/payment_intents            { amount, currency, customer, setup_future_usage:"off_session",
//                                                         automatic_payment_methods[enabled]:true, metadata[...] }
//   Consultar      GET  /v1/payment_intents/:id        (expand[]=payment_method)
//   Renovación     POST /v1/payment_intents            { amount, currency, customer, payment_method, off_session:true, confirm:true }
//                  con Idempotency-Key = la orden: repetirlo dentro de 24 h devuelve el MISMO cobro. Después cobraría otra
//                  vez: un cobro por confirmar se busca por su orden (findIntentByOrder).
//   Webhook        cabecera Stripe-Signature "t=…,v1=…" = HMAC-SHA256(secreto, "t.cuerpo").
// Regla de oro (igual que Tilopay): solo lo que Stripe responde servidor a servidor (o un webhook firmado) da acceso.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Role } from "./supabase/server";
import { isStaff } from "./admin-perms";

if (typeof window !== "undefined") {
  throw new Error("src/lib/stripe.ts es solo para el servidor");
}

export const STRIPE_API = "https://api.stripe.com";
export const STRIPE_API_VERSION = "2025-09-30.clover";
/** Nombre que ve la persona en el estado de cuenta (máx. 22). La cuenta de Stripe es de Atlas Solutions CR LLC. */
export const STATEMENT_SUFFIX = "BANANA BURN";

// ───────────────────────── Configuración ─────────────────────────

/**
 * Modo según STRIPE_ENABLED (y las llaves):
 *   "all"   STRIPE_ENABLED=1: todos pagan con Stripe.
 *   "staff" STRIPE_ENABLED=staff: solo el equipo (para probar en producción sin tocar a nadie más).
 *   "off"   cualquier otro valor o falta una llave: no se puede pagar (no hay otro procesador para pagos nuevos).
 */
export type StripeMode = "off" | "staff" | "all";
export function stripeMode(env: NodeJS.ProcessEnv = process.env): StripeMode {
  if (!(env.STRIPE_SECRET_KEY?.trim() && env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() && env.STRIPE_WEBHOOK_SECRET?.trim())) return "off";
  const v = env.STRIPE_ENABLED?.trim().toLowerCase();
  return v === "1" ? "all" : v === "staff" ? "staff" : "off";
}

/** ¿El motor de Stripe corre? (confirmaciones, webhook y renovaciones de quien ya pagó con Stripe). */
export const isStripeConfigured = (env: NodeJS.ProcessEnv = process.env) => stripeMode(env) !== "off";

/** ¿Se le ofrece Stripe a esta persona? Con STRIPE_ENABLED=staff, solo al equipo. */
export function stripeOfferedTo(role: Role | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  const m = stripeMode(env);
  return m === "all" || (m === "staff" && isStaff(role));
}

/** ¿Llaves de prueba? (sk_test_…): la pantalla lo avisa y no se cobra de verdad. */
export const isStripeTestMode = (env: NodeJS.ProcessEnv = process.env) => (env.STRIPE_SECRET_KEY ?? "").trim().startsWith("sk_test_");

export const publishableKey = (env: NodeJS.ProcessEnv = process.env) => (env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "").trim();

export class StripeError extends Error {
  constructor(message: string, public status: number, public code: string | null = null, public declineCode: string | null = null, public paymentIntent: StripePaymentIntent | null = null) {
    super(message);
    this.name = "StripeError";
  }
}

// ───────────────────────── Llamadas ─────────────────────────

type Params = Record<string, string | number | boolean | null | undefined | Record<string, string | number | boolean | null | undefined>>;

/** Codifica como x-www-form-urlencoded con la notación de Stripe (metadata[user_id]=…). Exportada para las pruebas. */
export function formEncode(p: Params): string {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) {
    if (v === null || v === undefined) continue;
    if (typeof v === "object") {
      for (const [k2, v2] of Object.entries(v)) if (v2 !== null && v2 !== undefined) out.append(`${k}[${k2}]`, String(v2));
    } else out.append(k, String(v));
  }
  return out.toString();
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

async function call<T>(method: "GET" | "POST", path: string, body: Params | null, opts: { idempotencyKey?: string; fetcher?: FetchLike; env?: NodeJS.ProcessEnv } = {}): Promise<T> {
  const env = opts.env ?? process.env;
  const key = env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new StripeError("Stripe no está configurado.", 503);
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "Stripe-Version": STRIPE_API_VERSION };
  if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  const f = opts.fetcher ?? fetch;
  let res: Response;
  try {
    res = await f(`${STRIPE_API}${path}`, { method, headers, body: body ? formEncode(body) : undefined, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new StripeError("Stripe no respondió.", 504, "conexion");
  }
  const json = (await res.json().catch(() => null)) as { error?: { message?: string; code?: string; decline_code?: string; payment_intent?: StripePaymentIntent } } | null;
  if (!res.ok) {
    const e = json?.error;
    throw new StripeError(e?.message ?? `Stripe respondió ${res.status}`, res.status, e?.code ?? null, e?.decline_code ?? null, e?.payment_intent ?? null);
  }
  return json as T;
}

export type StripeCard = { brand?: string | null; last4?: string | null; exp_month?: number | null; exp_year?: number | null; fingerprint?: string | null; country?: string | null };
export type StripePaymentMethod = { id: string; type?: string; customer?: string | null; card?: StripeCard | null };
export type StripePaymentIntent = {
  id: string; status: string; amount: number; amount_received?: number; currency: string; customer?: string | null;
  client_secret?: string | null; payment_method?: string | StripePaymentMethod | null; metadata?: Record<string, string>;
  last_payment_error?: { code?: string | null; decline_code?: string | null; message?: string | null } | null;
};

export function createCustomer(i: { email: string; name?: string | null; userId: string }, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }) {
  return call<{ id: string }>("POST", "/v1/customers", { email: i.email, name: i.name ?? undefined, metadata: { user_id: i.userId } }, { idempotencyKey: `cus-${i.userId}`, ...opts });
}

/** Pago de hoy: guarda la tarjeta para las renovaciones (setup_future_usage) y deja que la página elija Apple/Google Pay. */
export function createPayTodayIntent(i: { amountMinor: number; customerId: string; order: string; userId: string; plan: string; billing: string; promo: boolean }, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }) {
  return call<StripePaymentIntent>("POST", "/v1/payment_intents", {
    amount: i.amountMinor, currency: "usd", customer: i.customerId, setup_future_usage: "off_session",
    description: `Banana Burn: ${i.plan} (${i.billing})`, statement_descriptor_suffix: STATEMENT_SUFFIX,
    "automatic_payment_methods[enabled]": true,
    metadata: { user_id: i.userId, order: i.order, plan: i.plan, billing: i.billing, promo: i.promo ? "1" : "0", kind: "pago_hoy" },
  }, { idempotencyKey: `pi-${i.order}`, ...opts });
}

export function getPaymentIntent(id: string, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }) {
  return call<StripePaymentIntent>("GET", `/v1/payment_intents/${encodeURIComponent(id)}?expand[]=payment_method`, null, opts);
}

/**
 * Renovación con la tarjeta guardada. La Idempotency-Key es la orden: si el proceso se cae y se repite (dentro de 24 h),
 * Stripe devuelve el MISMO cobro en vez de hacer otro. Un rechazo llega como StripeError con el PaymentIntent adentro.
 */
export async function chargeSavedCard(i: { customerId: string; paymentMethodId: string; amountMinor: number; order: string; userId: string; description?: string; kind?: string }, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }): Promise<ChargeOutcome> {
  try {
    const pi = await call<StripePaymentIntent>("POST", "/v1/payment_intents", {
      amount: i.amountMinor, currency: "usd", customer: i.customerId, payment_method: i.paymentMethodId, off_session: true, confirm: true,
      description: i.description ?? "Banana Burn: renovación", statement_descriptor_suffix: STATEMENT_SUFFIX,
      metadata: { user_id: i.userId, order: i.order, kind: i.kind ?? "renovacion" },
    }, { idempotencyKey: `renew-${i.order}`, ...opts });
    return intentOutcome(pi);
  } catch (e) {
    if (e instanceof StripeError && e.status === 402) return { state: "declined", code: e.declineCode ?? e.code ?? "rechazada", description: e.message, paymentIntentId: e.paymentIntent?.id ?? null };
    return { state: "unknown", error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * ¿Existe un cobro de esta orden? Lo busca entre los PaymentIntent del cliente por metadata.order. A diferencia de repetir la
 * Idempotency-Key (Stripe la olvida después de 24 h), nunca crea un cobro. null: Stripe no tiene ninguno. Lanza si no responde.
 */
export async function findIntentByOrder(customerId: string, order: string, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }): Promise<StripePaymentIntent | null> {
  const r = await call<{ data?: StripePaymentIntent[] }>("GET", `/v1/payment_intents?customer=${encodeURIComponent(customerId)}&limit=100&expand[]=data.payment_method`, null, opts);
  return (r.data ?? []).find((p) => p.metadata?.order === order) ?? null;
}

/** Pago único (reto o temporada): no guarda la tarjeta. El acceso lo da grantChallengePurchase después de consultar el pago. */
export function createPurchaseIntent(i: { amountMinor: number; customerId: string; userId: string; slug: string; description: string }, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }) {
  return call<StripePaymentIntent>("POST", "/v1/payment_intents", {
    amount: i.amountMinor, currency: "usd", customer: i.customerId, "payment_method_types[0]": "card",
    description: i.description, statement_descriptor_suffix: STATEMENT_SUFFIX,
    metadata: { user_id: i.userId, challenge: i.slug, kind: "compra" },
  }, opts);
}

/** Guardar una tarjeta sin cobrar (condominio, dejar la tarjeta lista o cambiarla). Los datos del cobro van en metadata, escritos aquí. */
export function createCardSetupIntent(i: { customerId: string; userId: string; meta: Record<string, string | number | null> }, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }) {
  return call<StripeSetupIntent>("POST", "/v1/setup_intents", {
    customer: i.customerId, usage: "off_session", "automatic_payment_methods[enabled]": true, description: "Banana Burn: guardar tarjeta",
    metadata: { ...i.meta, user_id: i.userId, kind: "guardar_tarjeta" },
  }, opts);
}

/** Quita la tarjeta del cliente en Stripe: ya no se puede cobrar. */
export function detachPaymentMethod(id: string, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }) {
  return call<{ id: string }>("POST", `/v1/payment_methods/${encodeURIComponent(id)}/detach`, {}, opts);
}

// ───────────────────────── Prueba de socio (0082): guardar la tarjeta sin cobrar ─────────────────────────
//   Guardar    POST /v1/setup_intents   { customer, usage:"off_session", automatic_payment_methods[enabled]:true, metadata[...] }
//   Consultar  GET  /v1/setup_intents/:id?expand[]=payment_method
// El cobro del día 8 es una renovación normal (chargeSavedCard, off_session) con la tarjeta que dejó aquí.

export type StripeSetupIntent = {
  id: string; status: string; customer?: string | null; client_secret?: string | null; usage?: string | null;
  payment_method?: string | StripePaymentMethod | null; metadata?: Record<string, string>;
  last_setup_error?: { code?: string | null; decline_code?: string | null; message?: string | null } | null;
};

export function createTrialSetupIntent(i: { customerId: string; order: string; userId: string; plan: string; billing: string; socio: string }, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }) {
  return call<StripeSetupIntent>("POST", "/v1/setup_intents", {
    customer: i.customerId, usage: "off_session", "automatic_payment_methods[enabled]": true,
    description: `Banana Burn: prueba ${i.socio} (${i.plan})`,
    metadata: { user_id: i.userId, order: i.order, plan: i.plan, billing: i.billing, socio: i.socio, kind: "prueba_socio" },
  }, { idempotencyKey: `si-${i.order}`, ...opts });
}

export function getSetupIntent(id: string, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }) {
  return call<StripeSetupIntent>("GET", `/v1/setup_intents/${encodeURIComponent(id)}?expand[]=payment_method`, null, opts);
}

/** Tarjeta guardada por el SetupIntent (expandida), con su huella para "una prueba por tarjeta". */
export function setupCardOf(si: StripeSetupIntent): SavedStripeCard | null {
  return cardOf({ id: si.id, status: si.status, amount: 0, currency: "usd", payment_method: si.payment_method ?? null });
}

// ───────────────────────── Revisión de la pasarela (pasarela.ts) ─────────────────────────

/** Intentos desde `since` (segundos): cuántos, cuántos pasaron y el código de los que fallaron. Sin contar nuestras pruebas. */
export async function countStripeIntents(kind: "setup_intents" | "payment_intents", since: number, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }) {
  type Row = { status: string; metadata?: Record<string, string>; last_setup_error?: { code?: string | null; decline_code?: string | null } | null; last_payment_error?: { code?: string | null; decline_code?: string | null } | null };
  const r = await call<{ data?: Row[] }>("GET", `/v1/${kind}?limit=100&created[gte]=${since}`, null, opts);
  const rows = (r.data ?? []).filter((x) => x.metadata?.kind !== "revision");
  return {
    total: rows.length, ok: rows.filter((x) => x.status === "succeeded").length,
    errors: rows.flatMap((x) => { const e = x.last_setup_error ?? x.last_payment_error; return x.status !== "succeeded" && e ? [e.decline_code ?? e.code ?? "otro"] : []; }),
  };
}

/** Crea un intento de guardar tarjeta sin cliente ni tarjeta y lo cancela: prueba la llave y el permiso, sin cobrar nada. */
export async function probeSetupIntent(opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }): Promise<boolean> {
  const si = await call<StripeSetupIntent>("POST", "/v1/setup_intents", { usage: "off_session", "automatic_payment_methods[enabled]": true, description: "Banana Burn: revisión automática", metadata: { kind: "revision" } }, opts);
  await call("POST", `/v1/setup_intents/${encodeURIComponent(si.id)}/cancel`, {}, opts).catch(() => null);
  return Boolean(si.client_secret);
}

export function refundPaymentIntent(paymentIntentId: string, reason: string, opts?: { fetcher?: FetchLike; env?: NodeJS.ProcessEnv }) {
  return call<{ id: string; status: string }>("POST", "/v1/refunds", { payment_intent: paymentIntentId, metadata: { reason } }, { idempotencyKey: `refund-${paymentIntentId}`, ...opts });
}

// ───────────────────────── Resultados (puras) ─────────────────────────

export type ChargeOutcome =
  | { state: "approved"; amountMinor: number; currency: string; paymentIntentId: string; card: SavedStripeCard | null }
  | { state: "declined"; code: string; description: string; paymentIntentId: string | null }
  | { state: "unknown"; error: string };

export type SavedStripeCard = { paymentMethodId: string; brand: string | null; last4: string | null; expMonth: number | null; expYear: number | null; fingerprint: string | null };

/** Tarjeta del PaymentIntent (si viene expandida), para guardarla y renovar. */
export function cardOf(pi: StripePaymentIntent): SavedStripeCard | null {
  const pm = pi.payment_method;
  if (!pm) return null;
  if (typeof pm === "string") return { paymentMethodId: pm, brand: null, last4: null, expMonth: null, expYear: null, fingerprint: null };
  const c = pm.card ?? null;
  return { paymentMethodId: pm.id, brand: c?.brand ?? null, last4: c?.last4 ?? null, expMonth: c?.exp_month ?? null, expYear: c?.exp_year ?? null, fingerprint: c?.fingerprint ?? null };
}

/** Estado del cobro según Stripe. "processing"/"requires_action" no son aprobación: se espera (webhook o consulta). */
export function intentOutcome(pi: StripePaymentIntent): ChargeOutcome {
  if (pi.status === "succeeded") return { state: "approved", amountMinor: pi.amount_received ?? pi.amount, currency: pi.currency.toUpperCase(), paymentIntentId: pi.id, card: cardOf(pi) };
  if (pi.status === "requires_payment_method" && pi.last_payment_error) {
    const e = pi.last_payment_error;
    return { state: "declined", code: e.decline_code ?? e.code ?? "rechazada", description: e.message ?? "rechazada", paymentIntentId: pi.id };
  }
  if (pi.status === "canceled") return { state: "declined", code: "cancelado", description: "cancelado", paymentIntentId: pi.id };
  return { state: "unknown", error: pi.status };
}

// ───────────────────────── Webhook ─────────────────────────

/** Tolerancia de la firma (Stripe recomienda 5 minutos). */
export const WEBHOOK_TOLERANCE_S = 300;

/** Verifica la cabecera Stripe-Signature contra el cuerpo crudo. Pura y testeada. */
export function verifyWebhook(rawBody: string, header: string | null | undefined, secret: string | null | undefined, nowS = Math.floor(Date.now() / 1000)): boolean {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim());
  const t = Number(parts.find((p) => p.startsWith("t="))?.slice(2));
  const sigs = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!Number.isFinite(t) || !sigs.length || Math.abs(nowS - t) > WEBHOOK_TOLERANCE_S) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  const eb = Buffer.from(expected, "utf8");
  return sigs.some((s) => { const sb = Buffer.from(s, "utf8"); return sb.length === eb.length && timingSafeEqual(sb, eb); });
}

export type StripeEvent = { id: string; type: string; data: { object: StripePaymentIntent } };

export function parseEvent(raw: string): StripeEvent | null {
  try {
    const e = JSON.parse(raw) as StripeEvent;
    return typeof e?.id === "string" && typeof e?.type === "string" && e.data?.object?.id ? e : null;
  } catch {
    return null;
  }
}

// ───────────────────────── Identificadores ─────────────────────────

/** subscriptions.provider_subscription_id de un plan con Stripe: "str:<orden>" (como "tlp:" en Tilopay). */
export const stripeSubId = (order: string) => `str:${order}`;
export const orderFromSubId = (subId: string | null | undefined) => (subId?.startsWith("str:") ? subId.slice(4) : null);
/** Orden del pago de hoy: "bbs-<nonce>" (o "bbsp-" con el 50 % del primer mes). */
export const payTodayOrder = (nonce: string, promo: boolean) => `${promo ? "bbsp" : "bbs"}-${nonce}`;
export const isPromoOrder = (order: string) => order.startsWith("bbsp-");
/** Orden de la prueba de un socio: "bbt-<nonce>" (0082). Su primer cobro, el día 8, lleva el 50 % del primer mes. */
export const trialOrder = (nonce: string) => `bbt-${nonce}`;
export const isTrialOrder = (order: string | null | undefined) => !!order && order.startsWith("bbt-");
/** Orden de una renovación: estable por fila, periodo e intento (un reintento es otra orden; repetir la misma no cobra dos veces). */
export function renewalOrder(subRowId: number, periodEnd: string, attempt: number): string {
  const day = periodEnd.slice(0, 10).replace(/-/g, "");
  return `bbr-${subRowId}-${day}-${attempt}`;
}
/** Primer cobro de una tarjeta guardada (trial_charges): estable por cuenta e intento. */
export const firstChargeOrder = (idemKey: string, attempt: number) => `bbf-${idemKey.replace(/^trial:/, "").replace(/[^0-9a-z]/gi, "")}-${attempt}`;
