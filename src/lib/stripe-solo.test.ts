// 16 dic 2026: todo pago y toda tarjeta nueva van por Stripe, en todos los países. Recorre los cobros de punta a punta con un
// Stripe simulado (API REST) y una base en memoria. Si algo llama a ONVO o Tilopay, la prueba falla.
// Empezó por un caso real: el 15 dic una cuenta vieja tocó el plan anual 3 veces en el muro y ONVO respondió 400.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeDb } from "./fake-db";
import { accept } from "./consent-fixture";
import type { TrialChargeRow } from "./trial";

vi.mock("server-only", () => ({}));
const state: { db: SupabaseClient | null } = { db: null };
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => state.db }));
vi.mock("@/lib/supabase/server", () => ({ STAFF: ["admin", "superadmin"], createClient: async () => ({}), getViewer: async () => null }));
const mail = vi.hoisted(() => ({
  notifyInApp: vi.fn(async () => true), sendChargeCanceled: vi.fn(async () => ({ ok: true })), sendChargeReminder: vi.fn(async () => ({ ok: true })),
  sendPaymentFailed: vi.fn(async () => ({ ok: true })), sendTrialStarted: vi.fn(async () => ({ ok: true })), sendPaymentReceipt: vi.fn(async () => ({ ok: true })),
  sendSubscriptionCanceled: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/email", () => mail);
vi.mock("@/lib/push", () => ({ sendPush: vi.fn(async () => 1), pushToUser: vi.fn(async () => 1) }));
vi.mock("@/lib/monitor/server", () => ({ recordServerError: vi.fn() }));
vi.mock("@/lib/meta-capi", () => ({ sendChargeSubscribe: vi.fn(async () => {}), sendCapi: vi.fn(async () => {}) }));
const legacy = vi.hoisted(() => ({ cancelSubscription: vi.fn(async () => null) }));
vi.mock("@/lib/onvo", async (orig) => ({ ...(await orig<typeof import("./onvo")>()), ...legacy }));

const sb = await import("./stripe-billing");
const tb = await import("./trial-billing");
const cp = await import("./challenge-purchase");

const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-12-16T18:00:00.000Z");
const DAY = 864e5;
const at = (d: number) => new Date(NOW.getTime() + d * DAY);
const viewer = (id = U) => ({ demo: false, id, email: `${id.slice(0, 4)}@prueba.test`, name: "Ana", role: "free" as const, plan: "free", onboarded: true, tz: "America/Costa_Rica", country: "CR" });

// ── Stripe simulado ──
type PI = { id: string; status: string; amount: number; currency: string; customer: string; metadata: Record<string, string>; payment_method: unknown; client_secret: string; last_payment_error?: unknown };
let pis: PI[] = [];
let sis: Record<string, unknown>[] = [];
let calls: { method: string; path: string; body: URLSearchParams; key: string | null }[] = [];
/** Qué responde Stripe al próximo cobro con la tarjeta guardada. */
let offSession: "ok" | "rechazo" | "sin_respuesta" | "cobra_y_se_corta" = "ok";
const CARD = (id: string) => ({ id, type: "card", card: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030, fingerprint: `fp_${id}` } });
const metaOf = (b: URLSearchParams) => Object.fromEntries([...b].filter(([k]) => k.startsWith("metadata[")).map(([k, v]) => [k.slice(9, -1), v]));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

async function stripeApi(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input));
  if (url.hostname !== "api.stripe.com") throw new Error(`llamada fuera de Stripe: ${url.hostname}`);
  const body = new URLSearchParams(String(init?.body ?? ""));
  const key = (init?.headers as Record<string, string>)["Idempotency-Key"] ?? null;
  calls.push({ method: init?.method ?? "GET", path: url.pathname, body, key });
  const id = url.pathname.split("/")[3];
  if (url.pathname === "/v1/customers") return json({ id: `cus_${body.get("metadata[user_id]")!.slice(0, 4)}` });
  if (url.pathname.endsWith("/detach")) return json({ id });
  if (url.pathname === "/v1/setup_intents") {
    const si = { id: `seti_${String(sis.length + 1).padStart(10, "0")}`, status: "requires_payment_method", customer: body.get("customer"), metadata: metaOf(body), client_secret: "seti_secret", payment_method: null };
    sis.push(si);
    return json(si);
  }
  if (url.pathname.startsWith("/v1/setup_intents/")) return json(sis.find((s) => s.id === id) ?? {}, sis.some((s) => s.id === id) ? 200 : 404);
  if (url.pathname === "/v1/payment_intents" && init?.method === "GET") return json({ data: pis.filter((p) => p.customer === url.searchParams.get("customer")) });
  if (url.pathname === "/v1/payment_intents") {
    const pi: PI = { id: `pi_${String(pis.length + 1).padStart(10, "0")}`, status: "requires_payment_method", amount: Number(body.get("amount")), currency: "usd", customer: body.get("customer")!, metadata: metaOf(body), payment_method: null, client_secret: "pi_secret" };
    if (body.get("off_session") !== "true") { pis.push(pi); return json(pi); }
    if (offSession === "sin_respuesta") throw new Error("red");
    if (offSession === "rechazo") return json({ error: { code: "card_declined", decline_code: "insufficient_funds", message: "no", payment_intent: pi } }, 402);
    pi.status = "succeeded"; pi.payment_method = CARD(body.get("payment_method")!); pis.push(pi);
    if (offSession === "cobra_y_se_corta") throw new Error("red");
    return json(pi);
  }
  return json(pis.find((p) => p.id === id) ?? {}, pis.some((p) => p.id === id) ? 200 : 404);
}
/** La persona llena el formulario de Stripe y su banco aprueba. */
const pay = (pi = pis.at(-1)!) => { pi.status = "succeeded"; pi.payment_method = CARD("pm_1"); return pi.id; };
const saveInForm = (pm = "pm_1") => { const si = sis.at(-1)!; si.status = "succeeded"; si.payment_method = CARD(pm); return si.id as string; };
const charges = () => calls.filter((c) => c.method === "POST" && c.path === "/v1/payment_intents" && c.body.get("off_session") === "true");

function setup(extra: Record<string, Record<string, unknown>[]> = {}) {
  const f = fakeDb({
    // Cuentas viejas, de antes de la tarjeta obligatoria (23 nov): son las que ven el muro de planes.
    profiles: [{ id: U, created_at: "2026-10-20T12:00:00.000Z", plan: "free" }, { id: OTHER, created_at: "2026-10-20T12:00:00.000Z", plan: "free" }],
    subscriptions: [], trial_charges: [], payment_methods: [], payment_events: [], partner_trials: [], billing_consents: [], charge_keys: [], card_fingerprints: [],
    comp_grants: [], tester_grants: [], notification_prefs: [], billing_customers: [], challenge_purchases: [], challenge_entitlements: [], promo_offers: [], condo_members: [],
    condos: [{ id: 1, code: "las-palmas", name: "Las Palmas", status: "mes_gratis", free_ends_at: null, paid_plan: null, paid_until: null, card_required: true, free_until: "2027-01-01T06:00:00.000Z" }],
    ...extra,
  }, { trial_charges: ["user_id", "idem_key"], payment_methods: ["provider_payment_method_id"], payment_events: ["event_key"], charge_keys: [{ cols: ["user_id", "periodo", "procesador"], where: (r) => r.estado === "reservado" }] });
  state.db = f.db;
  return f;
}
const sub = (over: Record<string, unknown>) => ({ id: 5, user_id: U, provider: "onvo", provider_subscription_id: "sub_vieja", status: "active", plan: "entreno", billing: "mes", cancel_at_period_end: false, canceled_at: null, current_period_start: "2026-12-01T00:00:00.000Z", current_period_end: "2027-01-01T00:00:00.000Z", created_at: "2026-11-01T00:00:00.000Z", last_renewal_error: null, renewal_attempts: 0, next_renewal_attempt_at: null, ...over });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  pis = []; sis = []; calls = []; offSession = "ok";
  vi.stubGlobal("fetch", vi.fn(stripeApi));
  for (const [k, v] of Object.entries({ STRIPE_SECRET_KEY: "sk_test_x", NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_ENABLED: "1" })) vi.stubEnv(k, v);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("pagar un plan hoy", () => {
  it("el caso del 15 dic: cuenta vieja sin plan, en Costa Rica, paga el anual desde el muro", async () => {
    const f = setup();
    expect(await sb.quotePayToday(viewer(), "entreno", "anual")).toEqual({ promo: true });
    const s = await sb.startStripePayToday(viewer(), "entreno", "anual", accept("entreno", "anual"));
    expect(s.amountMinor).toBe(5999);
    expect(f.tables.subscriptions[0]).toMatchObject({ provider: "stripe", status: "incomplete", plan: "entreno", billing: "anual" });
    expect(await sb.confirmStripePayment(pay(), U)).toEqual({ outcome: "pago_ok" });
    expect(f.tables.subscriptions[0]).toMatchObject({ status: "active", provider_subscription_id: `str:${s.order}` });
    expect(f.tables.profiles[0].plan).toBe("entreno");
    expect(f.tables.payment_methods[0]).toMatchObject({ provider: "stripe", provider_payment_method_id: "pm_1", last4: "4242" });
    // El webhook del mismo pago llega después: nada se repite.
    await sb.handleStripeEvent({ id: "evt_1", type: "payment_intent.succeeded", data: { object: pis[0] as never } });
    expect(mail.sendPaymentReceipt).toHaveBeenCalledOnce();
  });

  it("nunca pagó: primer mes a $4.99; ya pagó antes: precio normal y se le avisa antes de cobrar", async () => {
    setup();
    expect((await sb.startStripePayToday(viewer(), "entreno", "mes", accept("entreno", "mes"))).amountMinor).toBe(499);
    const f = setup({ subscriptions: [sub({ status: "canceled", current_period_end: "2026-12-02T00:00:00.000Z" })] });
    expect(await sb.quotePayToday(viewer(), "entreno", "mes")).toEqual({ promo: false });
    await expect(sb.startStripePayToday(viewer(), "entreno", "mes", accept("entreno", "mes"))).rejects.toMatchObject({ status: 409, terms: { promo: false, firstMinor: 999 } });
    expect(f.tables.subscriptions).toHaveLength(1);
    expect((await sb.startStripePayToday(viewer(), "entreno", "mes", accept("entreno", "mes", false))).amountMinor).toBe(999);
  });

  it("cambia de plan con uno viejo de ONVO: al confirmarse, el viejo se cancela allá y no cobra más", async () => {
    const f = setup({ subscriptions: [sub({})] });
    await sb.startStripePayToday(viewer(), "completo", "anual", accept("completo", "anual", false));
    expect(legacy.cancelSubscription).not.toHaveBeenCalled();
    await sb.confirmStripePayment(pay(), U);
    expect(legacy.cancelSubscription).toHaveBeenCalledWith("sub_vieja");
    expect(f.tables.subscriptions.map((s) => [s.provider, s.status])).toEqual([["onvo", "canceled"], ["stripe", "active"]]);
    expect(f.tables.profiles[0].plan).toBe("completo");
  });

  it("renovación rechazada: paga el mismo plan con otra tarjeta y vuelve a tener acceso", async () => {
    const f = setup({ subscriptions: [sub({ provider: "stripe", provider_subscription_id: "str:bbsp-a", status: "past_due", current_period_end: "2026-12-15T00:00:00.000Z", last_renewal_error: "insufficient_funds", renewal_attempts: 1, next_renewal_attempt_at: at(1).toISOString() })] });
    await sb.startStripePayToday(viewer(), "entreno", "mes", accept("entreno", "mes", false));
    await sb.confirmStripePayment(pay(), U);
    expect(f.tables.subscriptions.map((s) => s.status)).toEqual(["canceled", "active"]);
    // El reintento de la renovación vieja ya no cobra.
    await sb.sweepStripeRenewals(at(2));
    expect(charges()).toHaveLength(0);
  });

  it("no deja pagar dos veces: mismo plan activo, o un cobro en vuelo", async () => {
    setup({ subscriptions: [sub({})] });
    expect(await sb.quotePayToday(viewer(), "entreno", "mes")).toEqual({ error: "Ya tienes este plan activo." });
    setup({ subscriptions: [sub({ status: "past_due", last_renewal_error: "por confirmar:bbr-5-1" })] });
    expect(await sb.quotePayToday(viewer(), "entreno", "mes")).toMatchObject({ error: expect.stringContaining("procesando un cobro") });
    setup({ trial_charges: [{ id: 1, user_id: U, status: "unknown", last_error: null }] });
    expect(await sb.quotePayToday(viewer(), "entreno", "mes")).toMatchObject({ error: expect.stringContaining("procesando un cobro") });
    expect(calls).toHaveLength(0);
  });

  it("sin las llaves de Stripe no hay otro procesador de respaldo: lo dice y no cobra", async () => {
    setup();
    vi.stubEnv("STRIPE_ENABLED", "");
    expect(await sb.quotePayToday(viewer(), "entreno", "mes")).toMatchObject({ error: expect.stringContaining("no están disponibles") });
  });
});

describe("guardar una tarjeta sin cobrar hoy (condominio)", () => {
  const save = async (f: ReturnType<typeof setup>) => {
    await sb.startStripeCard(viewer(), { plan: "entreno", billing: "mes", condo: "las-palmas", consent: accept("entreno", "mes", false) });
    const r = await sb.confirmStripeCard(saveInForm(), viewer());
    expect(r).toMatchObject({ outcome: "guardada", result: { outcome: "programado", card: { last4: "4242" } } });
    return f.tables.trial_charges[0] as unknown as TrialChargeRow;
  };
  const JAN1 = new Date("2027-01-01T06:20:00.000Z");

  it("gratis hasta el 1 de enero, ese día cobra $9.99 una sola vez, y al mes renueva con la misma tarjeta", async () => {
    const f = setup();
    expect(await save(f)).toMatchObject({ status: "scheduled", charge_at: "2027-01-01T06:00:00.000Z", amount_minor: 999, promo: null });
    expect(f.tables.payment_methods[0]).toMatchObject({ provider: "stripe", provider_customer_id: "cus_1111" });
    expect(charges()).toHaveLength(0);
    vi.setSystemTime(JAN1);
    await Promise.all([tb.sweepTrialCharges(JAN1, { skipReminders: true }), tb.sweepTrialCharges(JAN1, { skipReminders: true })]);
    expect(charges()).toHaveLength(1);
    expect(charges()[0].body.get("amount")).toBe("999");
    expect(f.tables.trial_charges[0].status).toBe("succeeded");
    expect(f.tables.subscriptions[0]).toMatchObject({ provider: "stripe", status: "active", plan: "entreno" });
    // Valores por defecto de la base (la base en memoria no los pone).
    Object.assign(f.tables.subscriptions[0], { cancel_at_period_end: false, renewal_attempts: 0, next_renewal_attempt_at: null });
    const feb = new Date("2027-02-01T07:00:00.000Z");
    vi.setSystemTime(feb);
    expect(await sb.sweepStripeRenewals(feb)).toMatchObject({ renewed: 1 });
    expect(charges()).toHaveLength(2);
  });

  it("confirmar dos veces la misma tarjeta no la duplica; la de otra cuenta no se acepta", async () => {
    const f = setup();
    await save(f);
    expect(await sb.confirmStripeCard(sis[0].id as string, viewer())).toMatchObject({ outcome: "guardada", result: { outcome: "sin_cambio" } });
    expect(await sb.confirmStripeCard(sis[0].id as string, viewer(OTHER))).toMatchObject({ outcome: "rechazada" });
    expect(f.tables.payment_methods).toHaveLength(1);
    expect(f.tables.trial_charges).toHaveLength(1);
  });

  it("sin aceptar el cobro recurrente no se abre el formulario", async () => {
    setup();
    await expect(sb.startStripeCard(viewer(), { plan: "entreno", billing: "mes", consent: null })).rejects.toThrow(tb.CONSENT_MISSING);
    expect(sis).toHaveLength(0);
  });

  it("rechazo: avisa, libera la llave y reintenta otro día con otra orden", async () => {
    const f = setup();
    await save(f);
    offSession = "rechazo";
    vi.setSystemTime(JAN1);
    await tb.sweepTrialCharges(JAN1, { skipReminders: true });
    expect(f.tables.trial_charges[0]).toMatchObject({ status: "retry_scheduled", attempts: 1 });
    expect(f.tables.subscriptions[0].status).toBe("expired");
    expect(mail.sendPaymentFailed).toHaveBeenCalledOnce();
    offSession = "ok";
    const retry = new Date(String(f.tables.trial_charges[0].next_attempt_at));
    vi.setSystemTime(retry);
    await tb.sweepTrialCharges(retry, { skipReminders: true });
    expect(f.tables.trial_charges[0].status).toBe("succeeded");
    expect(new Set(charges().map((c) => c.key)).size).toBe(2);
  });

  it("se corta la conexión después de cobrar: lo encuentra por la orden, activa y no cobra otra vez (aunque pasen días)", async () => {
    const f = setup();
    await save(f);
    offSession = "cobra_y_se_corta";
    vi.setSystemTime(JAN1);
    await tb.sweepTrialCharges(JAN1, { skipReminders: true });
    expect(f.tables.trial_charges[0].status).toBe("unknown");
    const later = new Date(JAN1.getTime() + 3 * DAY);
    vi.setSystemTime(later);
    await tb.sweepTrialCharges(later, { skipReminders: true });
    expect(charges()).toHaveLength(1);
    expect(f.tables.trial_charges[0].status).toBe("succeeded");
    expect(f.tables.subscriptions[0].status).toBe("active");
  });

  it("la petición nunca llegó a Stripe: solo entonces se vuelve a intentar", async () => {
    const f = setup();
    await save(f);
    offSession = "sin_respuesta";
    vi.setSystemTime(JAN1);
    await tb.sweepTrialCharges(JAN1, { skipReminders: true });
    offSession = "ok";
    for (const d of [1, 2]) { const t = new Date(JAN1.getTime() + d * DAY); vi.setSystemTime(t); await tb.sweepTrialCharges(t, { skipReminders: true }); }
    expect(pis).toHaveLength(1);
    expect(f.tables.trial_charges[0].status).toBe("succeeded");
  });

  it("quitar la tarjeta la desconecta en Stripe", async () => {
    const f = setup();
    await save(f);
    expect(await tb.cancelTrial(viewer(), false)).toMatchObject({ cardKept: false });
    expect(calls.some((c) => c.path === "/v1/payment_methods/pm_1/detach")).toBe(true);
    expect(f.tables.payment_methods[0].status).toBe("disconnected");
  });
});

describe("renovación por confirmar: se busca en Stripe, no se repite a ciegas", () => {
  const END = new Date("2027-01-11T18:00:00.000Z");
  const DUE = new Date(END.getTime() + 3600_000);
  const card = { user_id: U, provider: "stripe", provider_customer_id: "cus_1111", provider_payment_method_id: "pm_1", status: "active" };
  const start = (over: Record<string, unknown> = {}) => setup({
    subscriptions: [sub({ provider: "stripe", provider_customer_id: "cus_1111", provider_subscription_id: "str:bbs-x", current_period_start: "2026-12-11T18:00:00.000Z", current_period_end: END.toISOString(), ...over })],
    payment_methods: [{ ...card }],
  });
  const sweep = (d: Date) => { vi.setSystemTime(d); return sb.sweepStripeRenewals(d); };
  const later = (days: number) => new Date(DUE.getTime() + days * DAY);

  it("cobró y se cortó la respuesta: 3 días después activa el periodo y no cobra otra vez", async () => {
    const f = start();
    offSession = "cobra_y_se_corta";
    expect(await sweep(DUE)).toMatchObject({ pending: 1 });
    offSession = "ok";
    expect(await sweep(later(3))).toMatchObject({ renewed: 1 });
    expect(charges()).toHaveLength(1);
    expect(f.tables.subscriptions[0]).toMatchObject({ status: "active", last_renewal_error: null, renewal_attempts: 0 });
    expect(Date.parse(String(f.tables.subscriptions[0].current_period_end))).toBeGreaterThan(END.getTime());
  });

  it("lo encuentra aunque la tarjeta ya no esté guardada", async () => {
    const f = start();
    offSession = "cobra_y_se_corta";
    await sweep(DUE);
    f.tables.payment_methods[0].status = "disconnected";
    expect(await sweep(later(2))).toMatchObject({ renewed: 1 });
    expect(charges()).toHaveLength(1);
  });

  it("nunca llegó a Stripe: se cobra una sola vez, con la misma orden", async () => {
    start();
    offSession = "sin_respuesta";
    await sweep(DUE);
    offSession = "ok";
    expect(await sweep(later(2))).toMatchObject({ renewed: 1 });
    expect(pis).toHaveLength(1);
    expect(new Set(charges().map((c) => c.key)).size).toBe(1);
  });

  it("nunca llegó y la persona canceló mientras tanto: no se le cobra", async () => {
    const f = start();
    offSession = "sin_respuesta";
    await sweep(DUE);
    offSession = "ok";
    f.tables.subscriptions[0].cancel_at_period_end = true;
    await sweep(later(2));
    expect(pis).toHaveLength(0);
    expect(charges()).toHaveLength(1);
    expect(f.tables.subscriptions[0].status).toBe("canceled");
    expect(f.tables.charge_keys.every((k) => k.estado === "liberado")).toBe(true);
  });

  it("Stripe no responde la consulta: no cobra y lo vuelve a mirar después", async () => {
    const f = start();
    offSession = "cobra_y_se_corta";
    await sweep(DUE);
    offSession = "ok";
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("red"); }));
    expect(await sweep(later(2))).toMatchObject({ pending: 1 });
    expect(String(f.tables.subscriptions[0].last_renewal_error)).toMatch(/^revisar:/);
    vi.stubGlobal("fetch", vi.fn(stripeApi));
    expect(await sweep(later(3))).toMatchObject({ renewed: 1 });
    expect(charges()).toHaveLength(1);
  });
});

describe("retos y temporadas: un solo pago", () => {
  const buy = (f: ReturnType<typeof setup>) => cp.openPurchase(f.db, viewer(), { slug: "abdomen-21", title: "reto Abdomen", amountMinor: 449, listMinor: 499, discountPct: 10, page: "/pago/reto" });

  it("crea el cobro, lo otorga al consultarlo en Stripe y no guarda la tarjeta", async () => {
    const f = setup();
    expect(await buy(f)).toEqual({ url: "/pago/reto?pi=pi_0000000001" });
    expect(await buy(f)).toEqual({ url: "/pago/reto?pi=pi_0000000001" }); // doble clic
    expect(f.tables.challenge_purchases).toHaveLength(1);
    expect(calls.at(-1)!.body.get("setup_future_usage")).toBeNull();
    expect(await cp.confirmPurchase("pi_0000000001", U)).toEqual({ paid: false, slug: "abdomen-21" }); // todavía no pagó
    pay();
    expect(await cp.confirmPurchase("pi_0000000001", OTHER)).toBeNull();
    expect(await cp.confirmPurchase("pi_0000000001", U)).toEqual({ paid: true, slug: "abdomen-21" });
    await sb.handleStripeEvent({ id: "evt_2", type: "payment_intent.succeeded", data: { object: pis[0] as never } });
    expect(f.tables.challenge_entitlements.filter((e) => e.user_id === U)).toHaveLength(1);
    expect(f.tables.payment_methods).toHaveLength(0);
  });

  it("un pago menor al precio no otorga nada", async () => {
    const f = setup();
    await buy(f);
    pay();
    pis[0].amount = 100;
    expect(await cp.confirmPurchase("pi_0000000001", U)).toMatchObject({ paid: false });
    expect(f.tables.challenge_entitlements).toHaveLength(0);
  });
});

describe("nada nuevo puede empezar en ONVO ni en Tilopay", () => {
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : []; });

  // Menos /admin (enlaza sus paneles para devolver cobros viejos) y el webhook que cierra lo que ya existía en ONVO.
  it("las pantallas no cargan sus formularios ni eligen procesador", () => {
    for (const p of [...walk("src/components"), ...walk("src/app")].filter((x) => !/\/admin\/|api\/pagos\/webhook\//.test(x))) {
      const s = readFileSync(p, "utf8");
      expect(s, p).not.toMatch(/onvopay\.com|tilopay\.com|NEXT_PUBLIC_ONVO|tilopayOfferedTo|isOnvoConfigured|providerFor/);
    }
  });

  it("sus módulos no pueden crear clientes, guardar tarjetas ni abrir una página de pago", () => {
    expect(readFileSync("src/lib/onvo.ts", "utf8")).not.toMatch(/export (async )?function (createCustomer|createSubscription|getPaymentMethod)\(/);
    expect(readFileSync("src/lib/tilopay.ts", "utf8")).not.toMatch(/processTokenize"|processPayment"/);
  });
});

// 0091: lo que se compró con Apple lo cobra Apple. El motor propio nunca lo cobra, renueva, cancela ni reemplaza.
describe.each([["apple", "apl:2000000123", /Apple/], ["google", "gpl:2000000123", /Google Play/]] as const)("plan comprado en la tienda: %s", (provider, provider_subscription_id, NAME) => {
  const apple = (over: Record<string, unknown> = {}) => sub({ provider, provider_subscription_id, provider_customer_id: null, status: "active", current_period_start: "2026-11-16T00:00:00.000Z", current_period_end: "2026-12-16T00:00:00.000Z", renewal_attempts: 0, next_renewal_attempt_at: null, last_renewal_error: null, ...over });
  const CARD_ROW = { user_id: U, provider: "stripe", provider_customer_id: "cus_1111", provider_payment_method_id: "pm_1", status: "active" };

  it("con el periodo vencido y una tarjeta guardada, ningún cobro propio lo toca", async () => {
    const { sweepTilopayRenewals } = await import("./tilopay-billing");
    const { sweepOnvoIntro } = await import("./onvo-intro");
    for (const over of [{}, { status: "past_due" }, { status: "trialing" }, { cancel_at_period_end: true }]) {
      const f = setup({ subscriptions: [apple(over)], payment_methods: [CARD_ROW] });
      const before = JSON.stringify(f.tables.subscriptions);
      await sb.sweepStripeRenewals(at(3));
      await sweepTilopayRenewals(at(3));
      await sweepOnvoIntro(at(3));
      expect(JSON.stringify(f.tables.subscriptions)).toBe(before);
    }
    expect(calls).toHaveLength(0);
    expect(legacy.cancelSubscription).not.toHaveBeenCalled();
  });

  it("un cobro programado de la web no se hace si ya paga con Apple", async () => {
    const f = setup({
      subscriptions: [apple({ current_period_end: at(20).toISOString() })], payment_methods: [CARD_ROW],
      trial_charges: [{ id: 1, user_id: U, idem_key: "k", kind: "trial", plan: "entreno", billing: "mes", amount_minor: 499, promo: null, trial_started_at: at(-7).toISOString(), trial_ends_at: at(-1).toISOString(), charge_at: at(-1).toISOString(), next_attempt_at: at(-1).toISOString(), status: "scheduled", attempts: 0, last_attempt_at: null, provider_subscription_id: null, last_error: null }],
    });
    await tb.sweepTrialCharges(NOW, { skipReminders: true });
    expect(charges()).toHaveLength(0);
    expect(f.tables.trial_charges[0].status).not.toBe("succeeded");
  });

  it("la web no vende otro plan mientras Apple pueda cobrar; si ya canceló allá, sí", async () => {
    const live = { current_period_end: at(10).toISOString() };
    for (const over of [live, { ...live, status: "trialing" }, { status: "past_due" }]) {
      setup({ subscriptions: [apple(over)] });
      expect(await sb.quotePayToday(viewer(), "completo", "anual")).toMatchObject({ error: expect.stringMatching(NAME) });
      await expect(sb.startStripePayToday(viewer(), "completo", "anual", accept("completo", "anual", false))).rejects.toMatchObject({ status: 409 });
    }
    expect(calls).toHaveLength(0);
    setup({ subscriptions: [apple({ ...live, cancel_at_period_end: true })] });
    expect(await sb.quotePayToday(viewer(), "completo", "anual")).toEqual({ promo: false });
  });

  it("si pagó en la web mientras compraba en la app: no marca cancelado el de Apple y avisa al equipo", async () => {
    const { recordServerError } = await import("@/lib/monitor/server");
    const f = setup();
    await sb.startStripePayToday(viewer(), "entreno", "mes", accept("entreno", "mes"));
    f.tables.subscriptions.push(apple({ id: 99, current_period_end: at(30).toISOString() }));
    await sb.confirmStripePayment(pay(), U);
    expect(f.tables.subscriptions.find((s) => s.id === 99)).toMatchObject({ status: "active", cancel_at_period_end: false });
    expect(recordServerError).toHaveBeenCalledWith("pagos/reembolso", "refund_review");
  });

  it("cancelar desde aquí no finge: explica dónde. Con uno de cada uno, solo cancela el de la web", async () => {
    const { cancelAtPeriodEndFor } = await import("./billing");
    const f = setup({ subscriptions: [apple()] });
    await expect(cancelAtPeriodEndFor(U)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(new RegExp(`${NAME.source}.*solo se cancela ahí`)) });
    expect(f.tables.subscriptions[0].cancel_at_period_end).toBe(false);
    const g = setup({ subscriptions: [apple(), sub({ id: 6, provider: "stripe", provider_subscription_id: "str:x", current_period_end: at(9).toISOString() })] });
    await cancelAtPeriodEndFor(U);
    expect(g.tables.subscriptions.map((s) => s.cancel_at_period_end)).toEqual([false, true]);
    expect(legacy.cancelSubscription).not.toHaveBeenCalled();
  });
});
