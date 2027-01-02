import "server-only";
// Compras de las apps de iPhone y Android. RevenueCat habla con Apple y con Google Play; aquí se le pregunta el estado real de una persona y se guarda en
// `subscriptions` (0091 y 0092), así que el acceso sale de la misma regla que un plan de la web.
//
// Una fila por cuenta y tienda: "apl:<id de la cuenta>" o "gpl:<id de la cuenta>". Siempre se guarda lo que RevenueCat dice AHORA, nunca lo que trae un aviso: por
// eso no importa si un aviso llega repetido, tarde o en desorden. El id en RevenueCat es el de la cuenta, nunca el correo.
import type { SupabaseClient } from "@supabase/supabase-js";
import { stopWebRenewalsFor, syncProfilePlan } from "@/lib/billing";
import { errCode, logError, logInfo } from "@/lib/log";
import { profilePlanFor } from "@/lib/onvo";
import type { Billing, PlanId } from "@/lib/plans";
import { isUuid } from "@/lib/security";
import { recordServerError } from "@/lib/monitor/server";
import { STORE_PREFIX, STORES, storeRenews, type Store } from "@/lib/store-plan";
import { productKey, STORE_PRODUCTS } from "@/lib/store-products";

const API = "https://api.revenuecat.com/v1/subscribers/";
const DAY = 864e5;
/** Las dos tiendas reintentan un cobro fallido hasta 60 días. Mientras tanto no se vende otro plan. */
const RETRY_DAYS = 60;

type Env = Record<string, string | undefined>;
export type StoreConfig = { store: Store; publicKey: string; /** Solo Apple. */ apple: { appId: string; codes: Record<PlanId, string> } | null; testStore: boolean };
/** Cómo llama RevenueCat a cada tienda. */
const RC_STORE: Record<Store, string> = { apple: "app_store", google: "play_store" };

/**
 * Todo o nada: si falta una sola pieza no se vende nada en la app (sin el código de un plan, su primer mes saldría a precio
 * completo; sin el aviso, un pago podría no abrir la app). En Google Play el primer mes va en la oferta, sin códigos. La tienda de prueba de RevenueCat nunca funciona en producción.
 */
export function storeConfigFrom(env: Env, store: Store): StoreConfig | null {
  const v = (k: string) => (env[k] ?? "").trim();
  if (!v("REVENUECAT_SECRET_KEY") || !v("REVENUECAT_WEBHOOK_AUTH")) return null;
  if (store === "google") {
    const key = v("REVENUECAT_ANDROID_PUBLIC_KEY");
    return key.startsWith("goog_") ? { store, publicKey: key, apple: null, testStore: false } : null;
  }
  const publicKey = v("REVENUECAT_IOS_PUBLIC_KEY"), appId = v("APPLE_APP_ID");
  const codes = { entreno: v("APPLE_OFFER_CODE_ENTRENO"), completo: v("APPLE_OFFER_CODE_COMPLETO") };
  const testStore = publicKey.startsWith("test_");
  if (testStore ? env.VERCEL_ENV === "production" : !publicKey.startsWith("appl_")) return null;
  if (!/^\d{6,}$/.test(appId)) return null;
  if (![codes.entreno, codes.completo].every((c) => /^[A-Za-z0-9]{3,64}$/.test(c))) return null;
  return { store, publicKey, apple: { appId, codes }, testStore };
}

export type RcSubscription = {
  expires_date?: string | null; grace_period_expires_date?: string | null; purchase_date?: string | null;
  unsubscribe_detected_at?: string | null; billing_issues_detected_at?: string | null; refunded_at?: string | null;
  period_type?: string | null; /** Google Play: la persona pausó el plan y se reanuda (y se cobra) ese día. */ auto_resume_date?: string | null; store?: string | null; is_sandbox?: boolean | null;
};
export type RcResponse = { request_date?: string; subscriber?: { subscriptions?: Record<string, RcSubscription> | null } | null };

export type StoreState = {
  plan: PlanId; billing: Billing; price_id: string; status: "active" | "trialing" | "past_due" | "canceled" | "expired";
  cancel_at_period_end: boolean; canceled_at: string | null; current_period_start: string | null; current_period_end: string;
};

const ms = (s: string | null | undefined) => { const n = Date.parse(s ?? ""); return Number.isFinite(n) ? n : 0; };

function stateOf(id: string, s: RcSubscription, now: number): StoreState | null {
  const product = STORE_PRODUCTS[productKey(id)];
  const expires = ms(s.expires_date);
  if (!product || !expires) return null;
  const refunded = ms(s.refunded_at), unsub = ms(s.unsubscribe_detected_at), failed = ms(s.billing_issues_detected_at), grace = ms(s.grace_period_expires_date);
  const trial = s.period_type === "trial";
  const iso = (n: number) => new Date(n).toISOString();
  // Los días gratis no son un pago: sin inicio pagado, para que `paidBefore` no le quite después el 50 % en la web.
  const base = { ...product, price_id: productKey(id), current_period_start: trial ? null : s.purchase_date ?? null, cancel_at_period_end: false, canceled_at: null };
  if (refunded) return { ...base, status: "canceled", canceled_at: iso(refunded), current_period_end: iso(Math.min(refunded, expires)) };
  // Pago rechazado: con gracia de la tienda sigue con acceso hasta que venza; sin ella queda en pausa mientras la tienda reintenta.
  if (failed && now < Math.max(expires, grace) ) return { ...base, status: expires > now ? (trial ? "trialing" : "active") : "past_due", current_period_end: iso(Math.max(expires, grace)) };
  if (failed && now < expires + RETRY_DAYS * DAY) return { ...base, status: "past_due", current_period_end: iso(expires) };
  if (expires > now) return { ...base, status: trial ? "trialing" : "active", cancel_at_period_end: !!unsub, canceled_at: unsub ? iso(unsub) : null, current_period_end: iso(expires) };
  // En pausa: sin acceso, pero la tienda volverá a cobrar. Decir "vencido" dejaría comprar otro plan y pagaría dos.
  if (ms(s.auto_resume_date) > now) return { ...base, status: "past_due", current_period_end: iso(expires) };
  if (unsub) return { ...base, status: "canceled", canceled_at: iso(unsub), current_period_end: iso(expires) };
  // Venció hace menos de un día y nadie canceló: la renovación puede venir en camino (la regla de acceso ya da ese día).
  return { ...base, status: now < expires + DAY && !failed ? "active" : "expired", current_period_end: iso(expires) };
}

/** Puro y probado: el plan de esa tienda que vale hoy. Entre varios productos gana el que da acceso y, después, la última compra. */
export function storeStateFrom(res: RcResponse, store: Store, opts: { testStore?: boolean; now?: Date } = {}): StoreState | null {
  const now = opts.now ?? new Date();
  const stores = [RC_STORE[store], ...(opts.testStore && store === "apple" ? ["test_store"] : [])];
  const all = Object.entries(res.subscriber?.subscriptions ?? {})
    .filter(([, s]) => stores.includes(String(s.store).toLowerCase()))
    .flatMap(([id, s]) => { const st = stateOf(id, s, now.getTime()); return st ? [{ st, bought: ms(s.purchase_date) }] : []; });
  const live = (s: StoreState) => (profilePlanFor(s, now) !== "free" ? 2 : s.status === "past_due" ? 1 : 0);
  return all.sort((a, b) => live(b.st) - live(a.st) || b.bought - a.bought)[0]?.st ?? null;
}

const secret = () => (process.env.REVENUECAT_SECRET_KEY ?? "").trim();

async function fetchSubscriber(userId: string): Promise<RcResponse> {
  const r = await fetch(API + encodeURIComponent(userId), { headers: { Authorization: `Bearer ${secret()}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8_000) });
  if (!r.ok) throw new Error(`revenuecat ${r.status}`);
  const body = (await r.json()) as RcResponse;
  if (!body?.subscriber) throw new Error("revenuecat sin subscriber");
  return body;
}

export type StoreSync = "sin_cuenta" | "sin_compra" | "guardado" | "viejo";

/**
 * Pregunta a RevenueCat y guarda. Lanza si no se pudo (el aviso se reintenta).
 * `moved`: la compra pasó a otra cuenta. Solo entonces una respuesta vacía quita el plan: por un vacío suelto nadie pierde
 * lo que pagó (si de verdad terminó, vence solo en su fecha).
 */
export async function syncStores(db: SupabaseClient, userId: string, opts: { moved?: boolean; now?: Date } = {}): Promise<StoreSync> {
  if (!isUuid(userId)) return "sin_cuenta";
  const { data: prof, error: pErr } = await db.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (pErr) throw new Error(`profiles: ${pErr.message}`);
  if (!prof) return "sin_cuenta";
  const askedAt = (opts.now ?? new Date()).toISOString();
  const res = await fetchSubscriber(userId);
  const at = res.request_date && ms(res.request_date) ? new Date(ms(res.request_date)).toISOString() : askedAt;
  const unknown = Object.entries(res.subscriber?.subscriptions ?? {}).filter(([id, s]) => Object.values(RC_STORE).includes(String(s.store).toLowerCase()) && !STORE_PRODUCTS[productKey(id)]);
  if (unknown.length) { logError("pagos:tienda", "unknown_product", { product: unknown[0][0].slice(0, 80) }); recordServerError("pagos/tienda", "unknown_product"); }
  const testStore = storeConfigFrom(process.env, "apple")?.testStore;
  const done: StoreSync[] = [];
  const renewing: Store[] = [];
  for (const store of STORES) {
    const state = storeStateFrom(res, store, { testStore, now: opts.now });
    done.push(await saveStore(db, userId, store, state, at, !!opts.moved));
    if (state && storeRenews({ provider: store, ...state })) renewing.push(store);
  }
  if (!done.includes("guardado")) return done.includes("viejo") ? "viejo" : "sin_compra";
  // La tienda ya le cobra: la web deja de renovar. No debería pasar (la app no vende a quien ya paga), pero nadie paga dos veces.
  if (renewing.length) await stopWebRenewalsFor(db, userId);
  // Las dos tiendas a la vez: desde aquí no se puede cancelar ninguna. El equipo avisa a la persona.
  if (renewing.length > 1) { logError("pagos:tienda", "two_stores", { userId }); recordServerError("pagos/reembolso", "refund_review"); }
  await syncProfilePlan(db, userId);
  return "guardado";
}

async function saveStore(db: SupabaseClient, userId: string, store: Store, state: StoreState | null, at: string, moved: boolean): Promise<StoreSync> {
  const id = STORE_PREFIX[store] + userId;
  const { data: old, error: oErr } = await db.from("subscriptions").select("id,status,last_event_at").eq("provider_subscription_id", id).maybeSingle();
  if (oErr) throw new Error(`subscriptions: ${oErr.message}`);
  if (!state && !(moved && old)) return "sin_compra";

  const values = { ...(state ?? { status: "expired", cancel_at_period_end: false, current_period_end: at }), last_event_at: at, updated_at: new Date().toISOString() };
  if (old) {
    // Dos consultas a la vez: la respuesta más vieja nunca pisa a la más nueva.
    const { data: hit, error } = await db.from("subscriptions").update(values).eq("id", (old as { id: number }).id).or(`last_event_at.is.null,last_event_at.lte.${at}`).select("id");
    if (error) throw new Error(`subscriptions: ${error.message}`);
    if (!(hit as unknown[] | null)?.length) return "viejo";
  } else {
    const { error } = await db.from("subscriptions").insert({ user_id: userId, provider: store, provider_subscription_id: id, ...values });
    // Otra consulta la creó en este instante: la siguiente (el teléfono, el aviso o el repaso diario) la actualiza.
    if (error && !/duplicate|unique/i.test(error.message)) throw new Error(`subscriptions: ${error.message}`);
  }
  logInfo("pagos:tienda", "sync", { store, status: state?.status ?? "expired", plan: state?.plan ?? "ninguno" });
  return "guardado";
}

/** Repaso diario: filas de una tienda cuyo periodo ya pasó y siguen abiertas (se perdió un aviso). */
export async function sweepStores(db: SupabaseClient, now = new Date(), deadline = Infinity): Promise<{ seen: number; errors: number } | null> {
  if (!secret()) return null;
  const { data, error } = await db.from("subscriptions").select("user_id").in("provider", [...STORES]).in("status", ["active", "trialing", "past_due"]).lt("current_period_end", now.toISOString()).order("current_period_end", { ascending: true }).limit(200);
  if (error) throw new Error(`subscriptions: ${error.message}`);
  const out = { seen: 0, errors: 0 };
  for (const userId of new Set(((data as { user_id: string }[] | null) ?? []).map((r) => r.user_id))) {
    if (Date.now() > deadline) break;
    out.seen++;
    try { await syncStores(db, userId); } catch (e) { out.errors++; logError("pagos:tienda", "sweep_failed", { kind: errCode(e) }); }
  }
  return out;
}

/** Al borrar la cuenta, RevenueCat también olvida su id. Así esa compra se puede restaurar en una cuenta nueva. Nunca lanza. */
export async function forgetStores(userId: string): Promise<void> {
  if (!secret()) return;
  try {
    const r = await fetch(API + encodeURIComponent(userId), { method: "DELETE", headers: { Authorization: `Bearer ${secret()}` }, signal: AbortSignal.timeout(5_000) });
    if (!r.ok && r.status !== 404) logError("pagos:tienda", "forget_failed", { status: r.status });
  } catch (e) { logError("pagos:tienda", "forget_failed", { kind: errCode(e) }); }
}

/** A quién se refiere un aviso. Lo demás que trae el aviso no se usa. */
export function idsFromEvent(body: unknown): { ids: string[]; moved: string[]; id: string | null; type: string } {
  const e = ((body as { event?: unknown } | null)?.event ?? {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v : [v]).filter(isUuid);
  const moved = [...new Set(list(e.transferred_from))].slice(0, 5);
  const ids = [...new Set([...list(e.app_user_id), ...list(e.original_app_user_id), ...list(e.transferred_to)])].filter((x) => !moved.includes(x)).slice(0, 5);
  return { ids, moved, id: typeof e.id === "string" ? e.id.slice(0, 100) : null, type: typeof e.type === "string" ? e.type.slice(0, 60) : "?" };
}
