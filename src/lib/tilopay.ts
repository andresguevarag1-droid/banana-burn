// Cliente REST mínimo de Tilopay. SOLO SERVIDOR: usa TILOPAY_API_USER, TILOPAY_API_PASSWORD y TILOPAY_KEY.
import "server-only";
// Nunca importes este archivo desde un componente "use client".
//
// Referencias (documentación pública de Tilopay, oct 2026; host único app.tilopay.com, modo prueba/producción se
// cambia en el portal):
//   Token          POST /api/v1/login                     { apiuser, password } → { access_token, expires_in (s) }
//   Guardar tarjeta POST /api/v1/processTokenize          { redirect, key, email, language, firstName, lastName, token_version:"v2" } → { type:"100", url }
//   Cobrar guardada POST /api/v1/processRecurrentPayment  { key, amount, currency, orderNumber, capture:"1", email, card } → { response:"1", description, auth, … }
//   Página de pago  POST /api/v1/processPayment           { redirect, key, amount, currency, orderNumber, capture, subscription, platform, billTo*, … } → { type:"100", url }
//                   Vuelve con ?code=1&description&auth&order&tpt&crd&OrderHash&returnData
//   Consultar       POST /api/v1/consult                  (forma NO documentada públicamente: se lee a la defensiva)
//   Quitar tarjeta  "remove-card" (ruta NO publicada: TILOPAY_REMOVE_CARD_PATH; si falla, se marca local)
// Los webhooks de Tilopay no vienen firmados (el algoritmo de orderHash no es público): NUNCA damos acceso por webhook.
// Solo el resultado servidor a servidor (respuesta del cobro o consulta) cuenta.
import { createHmac, timingSafeEqual } from "node:crypto";
import { resilientFetch, type FetchLike } from "./resilient-fetch";
import type { Billing, PlanId } from "./plans";
import { isStaff } from "./admin-perms";
import type { Role } from "./supabase/server";

if (typeof window !== "undefined") {
  throw new Error("src/lib/tilopay.ts es solo para el servidor");
}

export const TILOPAY_API = "https://app.tilopay.com";
const DEFAULT_REMOVE_CARD_PATH = "/api/v1/removeCard";

// ───────────────────────── Configuración ─────────────────────────

/**
 * Modo de Tilopay según TILOPAY_ENABLED (y las tres credenciales):
 *   "all"   TILOPAY_ENABLED=1: se ofrece a todos.
 *   "staff" TILOPAY_ENABLED=staff: solo cuentas del equipo (para probar en producción sin tocar a nadie más).
 *   "off"   cualquier otro valor o falta una credencial: todo sigue con ONVO como hoy.
 */
export type TilopayMode = "off" | "staff" | "all";
export function tilopayMode(env: NodeJS.ProcessEnv = process.env): TilopayMode {
  if (!(env.TILOPAY_API_USER?.trim() && env.TILOPAY_API_PASSWORD?.trim() && env.TILOPAY_KEY?.trim())) return "off";
  const v = env.TILOPAY_ENABLED?.trim().toLowerCase();
  return v === "1" ? "all" : v === "staff" ? "staff" : "off";
}

/** ¿El motor de Tilopay corre? (cobros, renovaciones y vuelta de quien ya lo usa). En modo staff también. */
export function isTilopayConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return tilopayMode(env) !== "off";
}

/** ¿Se le ofrece Tilopay a esta persona? Con TILOPAY_ENABLED=staff, solo al equipo (coach, soporte, admin, superadmin). */
export function tilopayOfferedTo(role: Role | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  const m = tilopayMode(env);
  return m === "all" || (m === "staff" && isStaff(role));
}

export class TilopayError extends Error {
  constructor(message: string, public status: number, public body?: unknown) {
    super(message);
    this.name = "TilopayError";
  }
}

// ───────────────────────── REST ─────────────────────────

// Tiempo límite en todo; cobros y tokenización nunca se reintentan solos (son POST).
let fetcher: FetchLike = resilientFetch({ readTimeoutMs: 10_000, writeTimeoutMs: 20_000, retries: 0 });
/** Solo pruebas: cambia el fetch y limpia el token en memoria. */
export function __setTilopayFetch(f: FetchLike | null) {
  fetcher = f ?? resilientFetch({ readTimeoutMs: 10_000, writeTimeoutMs: 20_000, retries: 0 });
  cached = null;
}

let cached: { token: string; until: number } | null = null;
let inflight: Promise<string> | null = null;

/** Token de API en memoria (24 h según Tilopay); se renueva 10 minutos antes de vencer. */
export async function apiToken(now = Date.now()): Promise<string> {
  if (cached && cached.until > now) return cached.token;
  if (inflight) return inflight;
  inflight = (async () => {
    const apiuser = process.env.TILOPAY_API_USER?.trim();
    const password = process.env.TILOPAY_API_PASSWORD?.trim();
    if (!apiuser || !password) throw new TilopayError("Tilopay no está configurado", 503);
    const res = await fetcher(`${TILOPAY_API}/api/v1/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ apiuser, password }),
    });
    const j = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
    if (!res.ok || !j || typeof j.access_token !== "string" || !j.access_token) throw new TilopayError(`Tilopay login ${res.status}`, res.status === 200 ? 502 : res.status);
    const secs = typeof j.expires_in === "number" && j.expires_in > 0 ? j.expires_in : Number(j.expires_in) > 0 ? Number(j.expires_in) : 3600;
    cached = { token: j.access_token, until: now + Math.max(60, secs - 600) * 1000 };
    return j.access_token;
  })();
  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

async function tilopay<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const token = await apiToken();
  const send = (t: string) => fetcher(`${TILOPAY_API}${path}`, {
    method: "POST",
    headers: { Authorization: `bearer ${t}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  let res = await send(token);
  if (res.status === 401) {
    // Token vencido antes de tiempo: uno nuevo y una sola vez más (el 401 no llegó a procesar nada).
    cached = null;
    res = await send(await apiToken());
  }
  const j = (await res.json().catch(() => null)) as T | null;
  if (!res.ok) {
    const msg = j && typeof j === "object" && "message" in j ? String((j as { message: unknown }).message).slice(0, 200) : `HTTP ${res.status}`;
    throw new TilopayError(`Tilopay ${path}: ${msg}`, res.status, j);
  }
  if (!j || typeof j !== "object") throw new TilopayError(`Tilopay ${path}: respuesta vacía`, 502);
  return j;
}

const key = () => {
  const k = process.env.TILOPAY_KEY?.trim();
  if (!k) throw new TilopayError("TILOPAY_KEY no está configurada", 503);
  return k;
};

/** Monto como texto con 2 decimales ("9.99"), desde centavos. */
export const amountText = (minor: number) => (Math.round(minor) / 100).toFixed(2);

/** Nombre y apellido para los formularios de Tilopay (piden los dos). */
export function splitName(full: string | null | undefined): { firstName: string; lastName: string } {
  const parts = (full ?? "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const firstName = (parts[0] ?? "Cliente").slice(0, 40);
  const lastName = (parts.slice(1).join(" ") || "Banana Burn").slice(0, 60);
  return { firstName, lastName };
}

// ───────────────────────── Guardar tarjeta ─────────────────────────

export async function createTokenizeUrl(i: { redirect: string; email: string; name: string }): Promise<string> {
  const { firstName, lastName } = splitName(i.name);
  const r = await tilopay<{ type?: unknown; url?: unknown }>("/api/v1/processTokenize", {
    redirect: i.redirect, key: key(), email: i.email, language: "es", firstName, lastName, token_version: "v2",
  });
  if (typeof r.url !== "string" || !/^https:\/\//.test(r.url)) throw new TilopayError("Tilopay no devolvió el formulario de tarjeta", 502, r);
  return r.url;
}

// ───────────────────────── Página de pago (compra directa) ─────────────────────────

export async function createPaymentUrl(i: { redirect: string; email: string; name: string; amountMinor: number; orderNumber: string; country: string | null; returnData: string }): Promise<string> {
  const { firstName, lastName } = splitName(i.name);
  const country = i.country && /^[A-Z]{2}$/.test(i.country) ? i.country : "CR";
  const r = await tilopay<{ type?: unknown; url?: unknown }>("/api/v1/processPayment", {
    redirect: i.redirect, key: key(), amount: amountText(i.amountMinor), currency: "USD", orderNumber: i.orderNumber,
    capture: "1", subscription: "1", platform: "bananaburn", token_version: "v2", hashVersion: "V2", returnData: i.returnData,
    // Tilopay pide los datos de facturación; no pedimos dirección: van datos mínimos y el país.
    billToFirstName: firstName, billToLastName: lastName, billToAddress: "N/A", billToAddress2: "N/A", billToCity: "N/A",
    billToState: "N/A", billToZipPostCode: "00000", billToCountry: country, billToTelephone: "00000000", billToEmail: i.email,
  });
  if (typeof r.url !== "string" || !/^https:\/\//.test(r.url)) throw new TilopayError("Tilopay no devolvió la página de pago", 502, r);
  return r.url;
}

// ───────────────────────── Cobrar con la tarjeta guardada ─────────────────────────

export type ChargeOutcome =
  | { state: "approved"; auth: string | null; transactionId: string | null; description: string | null }
  | { state: "declined"; description: string }
  | { state: "unknown"; error: string };

/** Lee la respuesta de processRecurrentPayment. Pura. "1" = aprobado; cualquier otro código explícito = rechazado. */
export function readCharge(j: unknown): ChargeOutcome {
  if (!j || typeof j !== "object") return { state: "unknown", error: "respuesta vacía" };
  const o = j as Record<string, unknown>;
  const code = o.response ?? o.code;
  const description = typeof o.description === "string" ? o.description.slice(0, 200) : null;
  if (code === "1" || code === 1) {
    const s = (x: unknown) => (typeof x === "string" || typeof x === "number" ? String(x).slice(0, 100) : null);
    return { state: "approved", auth: s(o.auth), transactionId: s(o.tilopayTransaction ?? o.tpt ?? o.order_id), description };
  }
  if (code !== undefined && code !== null && code !== "") return { state: "declined", description: description ?? `código ${String(code).slice(0, 20)}` };
  return { state: "unknown", error: "respuesta sin código" };
}

/**
 * Cobra con la tarjeta guardada (servidor a servidor, sin formulario). `orderNumber` es determinista por intento: si la
 * respuesta se pierde, la consulta por ese número dice si se cobró. Tiempo agotado, red o 5xx = "unknown" (no se reintenta).
 */
export async function chargeSavedCard(i: { token: string; email: string; amountMinor: number; orderNumber: string }): Promise<ChargeOutcome> {
  try {
    const j = await tilopay<unknown>("/api/v1/processRecurrentPayment", {
      key: key(), amount: amountText(i.amountMinor), currency: "USD", orderNumber: i.orderNumber, capture: "1", email: i.email, card: i.token,
    });
    return readCharge(j);
  } catch (e) {
    if (e instanceof TilopayError) {
      // 4xx con cuerpo = Tilopay lo procesó y lo rechazó (datos o banco). 401/403 = llave mal configurada (no es rechazo).
      if (e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403 && e.status !== 408 && e.status !== 429) {
        const r = readCharge(e.body);
        return r.state === "approved" ? { state: "unknown", error: "aprobado con error HTTP" } : { state: "declined", description: e.message.slice(0, 200) };
      }
      return { state: "unknown", error: `Tilopay ${e.status}` };
    }
    return { state: "unknown", error: e instanceof Error ? e.name : "red" };
  }
}

// ───────────────────────── Consultar ─────────────────────────

export type ConsultResult = { state: "approved"; amountMinor: number | null; currency: string | null; token: string | null } | { state: "declined"; code: string | null } | { state: "unknown"; why?: string };

/**
 * Lee la consulta de una orden. La forma de /api/v1/consult no es pública: se aceptan varias formas razonables y todo lo
 * que no se reconoce queda "unknown" (nunca se toma como aprobado ni como rechazado).
 */
export function readConsult(j: unknown, orderNumber: string): ConsultResult {
  if (!j || typeof j !== "object") return { state: "unknown" };
  const o = j as Record<string, unknown>;
  const list = Array.isArray(o.response) ? o.response : Array.isArray(o.data) ? o.data : Array.isArray(o.transactions) ? o.transactions : [o.response && typeof o.response === "object" ? o.response : o];
  const tx = (list as unknown[]).find((t) => t && typeof t === "object" && [(t as Record<string, unknown>).orderNumber, (t as Record<string, unknown>).order, (t as Record<string, unknown>).order_number].some((x) => String(x ?? "") === orderNumber)) as Record<string, unknown> | undefined;
  if (!tx) return { state: "unknown", why: "sin_orden" };
  const code = String(tx.code ?? tx.response ?? tx.status ?? tx.estado ?? "").toLowerCase();
  const amt = Number(tx.amount ?? tx.monto);
  const cur = typeof tx.currency === "string" ? tx.currency.toUpperCase() : typeof tx.moneda === "string" ? tx.moneda.toUpperCase() : null;
  // En la consulta, `card` y `last` son dígitos de la tarjeta (documentación de Tilopay): nunca se toman como token.
  const token = [tx.crd, tx.token, tx.cardToken].find((x) => typeof x === "string" && TOKEN_RE.test(x)) as string | undefined;
  if (["1", "approved", "aprobada", "aprobado", "success", "captured"].includes(code)) return { state: "approved", amountMinor: Number.isFinite(amt) && amt > 0 ? Math.round(amt * 100) : null, currency: cur, token: token ?? null };
  // Tilopay: code "1" = aprobada; cualquier otro código numérico de la orden = rechazada.
  if (["declined", "rechazada", "rechazado", "denied", "failed", "error"].includes(code) || /^\d{1,4}$/.test(code)) return { state: "declined", code: /^[a-z0-9_.-]{1,40}$/.test(code) ? code : null };
  return { state: "unknown", why: "estado_desconocido" };
}

/**
 * Consulta una orden. La documentación pide `merchantId` (en su ejemplo va vacío; TILOPAY_MERCHANT_ID si está). Una consulta
 * que falla deja una línea en el log con el estado HTTP (sin la orden ni la respuesta), para saber por qué quedó pendiente.
 */
export async function consultOrder(orderNumber: string): Promise<ConsultResult> {
  try {
    const j = await tilopay<unknown>("/api/v1/consult", { key: key(), orderNumber, merchantId: process.env.TILOPAY_MERCHANT_ID?.trim() ?? "" });
    const r = readConsult(j, orderNumber);
    if (r.state === "unknown") console.warn(JSON.stringify({ level: "warn", area: "tilopay", code: "consult_unknown", why: r.why ?? null }));
    return r;
  } catch (e) {
    const why = e instanceof TilopayError ? `tilopay_${e.status}` : "red";
    console.warn(JSON.stringify({ level: "warn", area: "tilopay", code: "consult_failed", why }));
    return { state: "unknown", why };
  }
}

// ───────────────────────── Quitar tarjeta ─────────────────────────

/** Quita la tarjeta en Tilopay. La ruta no es pública (TILOPAY_REMOVE_CARD_PATH). true si Tilopay respondió bien. */
export async function removeCardToken(token: string, email: string): Promise<boolean> {
  const path = process.env.TILOPAY_REMOVE_CARD_PATH?.trim() || DEFAULT_REMOVE_CARD_PATH;
  if (!/^\/api\/[A-Za-z0-9/_-]{1,80}$/.test(path)) return false;
  try {
    await tilopay<unknown>(path, { key: key(), card: token, email });
    return true;
  } catch {
    return false;
  }
}

// ───────────────────────── Vuelta del navegador ─────────────────────────

export const TOKEN_RE = /^[A-Za-z0-9+/=._:-]{8,400}$/;

/**
 * Lee los parámetros con que Tilopay devuelve a la persona. Los de processTokenize no están documentados: la tarjeta
 * puede venir como crd, token, card o cardToken; marca y últimos 4 si vienen. Pura.
 */
export function readReturn(q: URLSearchParams): { code: string | null; order: string | null; token: string | null; brand: string | null; last4: string | null; description: string | null; returnData: string | null } {
  const pick = (...names: string[]) => {
    for (const n of names) {
      const v = q.get(n);
      if (v && v.trim()) return v.trim();
    }
    return null;
  };
  const token = pick("crd", "token", "card", "cardToken", "card_token", "tlpy_token");
  const brandRaw = pick("brand", "cardBrand", "card_brand", "type", "cardType")?.toLowerCase().replace(/[^a-z_]/g, "").slice(0, 20) ?? null;
  const digits = pick("last4", "lastDigits", "last_digits", "cardLast4", "last4Digits")?.replace(/\D/g, "") ?? null;
  const masked = pick("cardNumber", "card_number", "maskedCard", "masked")?.replace(/\D/g, "") ?? null;
  const last4 = digits && digits.length >= 4 ? digits.slice(-4) : masked && masked.length >= 4 ? masked.slice(-4) : null;
  const known = new Set(["visa", "mastercard", "amex", "american_express", "discover", "diners", "jcb"]);
  return {
    code: pick("code"),
    order: pick("order", "orderNumber"),
    token: token && TOKEN_RE.test(token) ? token : null,
    brand: brandRaw && known.has(brandRaw) ? (brandRaw === "american_express" ? "amex" : brandRaw) : null,
    last4,
    description: pick("description")?.slice(0, 200) ?? null,
    returnData: pick("returnData"),
  };
}

// ───────────────────────── Estado firmado de la vuelta ─────────────────────────

export type ReturnPurpose = "tarjeta" | "pago";
/**
 * `c`: versión del consentimiento del cobro recurrente que aceptó al salir a Tilopay (#329); `fa`/`fu`: el primer cobro y el
 * de cada periodo que decía ese texto, en centavos; `cc`: país de esa conexión.
 */
export type ReturnState = { u: string; p: ReturnPurpose; plan: PlanId; billing: Billing; n: string; t: number; o?: string; c?: string; fa?: number; fu?: number; cc?: string };

/** Vigencia del estado: 2 horas para llenar la tarjeta en Tilopay y volver. */
export const STATE_MAX_AGE_MS = 2 * 3600_000;

let fallbackWarned = false;
/**
 * Secreto para firmar la vuelta: TILOPAY_STATE_SECRET (en producción desde el 24 oct 2026). Sin ella se usa la contraseña
 * de la API (un secreto para dos cosas) y se avisa una vez en los registros.
 */
function stateSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const own = env.TILOPAY_STATE_SECRET?.trim();
  if (own) return `bb-tilopay-vuelta:${own}`;
  const pw = env.TILOPAY_API_PASSWORD?.trim();
  if (!pw) return null;
  if (!fallbackWarned) {
    fallbackWarned = true;
    console.warn(JSON.stringify({ level: "warn", area: "tilopay", code: "state_secret_fallback", msg: "Falta TILOPAY_STATE_SECRET: se firma con la contraseña de la API." }));
  }
  return `bb-tilopay-vuelta:${pw}`;
}

export function signState(s: Omit<ReturnState, "t">, now = Date.now(), env: NodeJS.ProcessEnv = process.env): string {
  const secret = stateSecret(env);
  if (!secret) throw new TilopayError("Tilopay no está configurado", 503);
  const payload = Buffer.from(JSON.stringify({ ...s, t: Math.floor(now / 1000) })).toString("base64url");
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}

/**
 * Lee el estado firmado y los parámetros de la vuelta. Si Tilopay agrega los suyos con un segundo "?" (redirect ya traía
 * ?s=...), quedan pegados al estado: se separan aquí para no tomar la vuelta como vencida ni perder el código del banco.
 */
export function splitReturn(q: URLSearchParams): { state: string | null; params: URLSearchParams } {
  const params = new URLSearchParams(q);
  const raw = params.get("s");
  params.delete("s");
  if (!raw) return { state: null, params };
  const i = raw.indexOf("?");
  if (i < 0) return { state: raw, params };
  for (const [k, v] of new URLSearchParams(raw.slice(i + 1))) if (!params.has(k)) params.set(k, v);
  return { state: raw.slice(0, i), params };
}

export function verifyState(token: string | null | undefined, now = Date.now(), env: NodeJS.ProcessEnv = process.env): ReturnState | null {
  const secret = stateSecret(env);
  if (!secret || !token || token.length > 600) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const want = createHmac("sha256", secret).update(payload).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString()) as ReturnState;
    if (typeof s.u !== "string" || (s.p !== "tarjeta" && s.p !== "pago") || typeof s.t !== "number") return null;
    if (s.plan !== "entreno" && s.plan !== "completo") return null;
    if (s.billing !== "mes" && s.billing !== "anual") return null;
    if (now - s.t * 1000 > STATE_MAX_AGE_MS || s.t * 1000 - now > 60_000) return null;
    return s;
  } catch {
    return null;
  }
}

// ───────────────────────── Números de orden ─────────────────────────
// Deterministas por intento (cobro seguro ante reintentos), solo letras, números y guiones, menos de 50 caracteres.

const compact = (uuid: string) => uuid.replace(/[^0-9a-f]/gi, "").slice(0, 32);
/** Cobro de la prueba: "trial:<uuid>" + intento. */
export const trialOrderNumber = (idemKey: string, attempt: number) => `bbt-${compact(idemKey.replace(/^trial:/, ""))}-${attempt}`;
/** Renovación: suscripción + fin del periodo que se cobra + intento. */
export const renewalOrderNumber = (subRowId: number, periodEnd: string, attempt: number) => `bbr-${subRowId}-${periodEnd.slice(0, 10).replace(/-/g, "")}-${attempt}`;
/** Compra directa en la página de pago. */
export const checkoutOrderNumber = (nonce: string) => `bbc-${nonce.replace(/[^0-9a-z]/gi, "").slice(0, 24)}`;
/** #357: compra del primer mes con 50 % en la página de pago (pago desde el día 1). El nonce es hex: "p" nunca aparece en una
 *  orden normal, así que la marca no se confunde. Sigue empezando con "bbc-" (el cron de compras pendientes la ve). */
export const promoOrderNumber = (nonce: string) => `bbc-p${nonce.replace(/[^0-9a-f]/gi, "").slice(0, 23)}`;
export const isPromoOrder = (order: string) => order.startsWith("bbc-p");
/** ID propio de una suscripción cobrada con Tilopay (Tilopay no tiene suscripción: la llevamos nosotros). */
export const tilopaySubId = (order: string) => `tlp:${order}`;
/** Cliente estable por persona (Tilopay no tiene clientes). */
export const tilopayCustomerId = (userId: string) => `tlp:${userId}`;
