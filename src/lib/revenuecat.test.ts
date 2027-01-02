// Fase 3 de la app de iPhone: cada caso de una compra de Apple, con RevenueCat y la base simulados.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./fake-db";
import type { RcSubscription } from "./revenuecat";

let current: ReturnType<typeof fakeDb>;
const cancelOnvo = vi.fn(async () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => current?.db ?? null }));
vi.mock("@/lib/onvo", async (o) => ({ ...(await o<typeof import("./onvo")>()), cancelSubscription: cancelOnvo }));
vi.mock("@/lib/monitor/server", () => ({ recordServerError: vi.fn(), beat: vi.fn(), checkErrorRate: vi.fn() }));
vi.mock("@/lib/security/limits", () => ({ hitLimit: async () => ({ ok: true }), tooMany: () => new Response(null, { status: 429 }) }));

const rc = await import("./revenuecat");
const { POST } = await import("@/app/api/pagos/tienda/webhook/route");
const { entitlementsFrom } = await import("./entitlements");
const { canBuyInApp } = await import("./store-products");
const { sweepTrialCharges: _s } = await import("./trial-billing");
void _s;

const A = "a1a1a1a1-0000-4000-8000-0000000000a1", B = "b2b2b2b2-0000-4000-8000-0000000000b2";
const NOW = new Date("2027-01-10T12:00:00Z"), day = (n: number) => new Date(NOW.getTime() + n * 864e5).toISOString();
const MES = "app.bananaburn.entreno.mes", MES_C = "app.bananaburn.completo.mes", ANUAL = "app.bananaburn.entreno.anual";
const sub = (o: Partial<RcSubscription> = {}): RcSubscription => ({ store: "app_store", period_type: "normal", purchase_date: day(-5), expires_date: day(25), unsubscribe_detected_at: null, billing_issues_detected_at: null, grace_period_expires_date: null, refunded_at: null, ...o });

/** Lo que RevenueCat contesta por cada persona. */
let remote: Record<string, Record<string, RcSubscription> | number> = {};
let at = NOW.toISOString();
const calls: { url: string; auth: string | null; method: string }[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW);
  vi.stubEnv("REVENUECAT_SECRET_KEY", "secreta-de-prueba"); vi.stubEnv("REVENUECAT_WEBHOOK_AUTH", "aviso-de-prueba");
  remote = {}; at = NOW.toISOString(); calls.length = 0; cancelOnvo.mockClear();
  current = fakeDb({ profiles: [{ id: A, plan: "free" }, { id: B, plan: "free" }], subscriptions: [], comp_grants: [], payment_events: [] }, { subscriptions: ["provider_subscription_id"], payment_events: ["event_key"] });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const id = decodeURIComponent(url.split("/").pop()!);
    calls.push({ url, auth: new Headers(init?.headers).get("authorization"), method: init?.method ?? "GET" });
    const r = remote[id] ?? {};
    return typeof r === "number" ? new Response("{}", { status: r }) : Response.json({ request_date: at, subscriber: { subscriptions: r } });
  }));
  vi.spyOn(console, "error").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const rows = (id = A) => current.tables.subscriptions.filter((r) => r.user_id === id);
const planOf = (id = A) => current.tables.profiles.find((p) => p.id === id)!.plan;
const access = (id = A) => entitlementsFrom({ profilePlan: "free", role: "free", createdAt: day(-90), subs: rows(id) as never, now: new Date(), betaEndsAt: "2000-01-01T00:00:00Z" });
const hook = (event: unknown, auth: string | null = "aviso-de-prueba") => POST(new Request("https://x.test/api/pagos/tienda/webhook", { method: "POST", headers: auth ? { authorization: auth } : {}, body: JSON.stringify({ event }) }));
const ev = (o: Record<string, unknown> = {}) => ({ id: "e1", type: "INITIAL_PURCHASE", app_user_id: A, ...o });

describe("casos de una compra", () => {
  it("compra: abre la app con el plan correcto, en una sola fila", async () => {
    remote[A] = { [MES]: sub() };
    expect(await rc.syncStores(current.db, A)).toBe("guardado");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ provider: "apple", provider_subscription_id: `apl:${A}`, plan: "entreno", billing: "mes", status: "active", price_id: MES });
    expect(access()).toMatchObject({ app: true, plan: "entreno", nutrition: false, store: "apple" });
    expect(planOf()).toBe("entreno");
  });
  it("prueba gratis: todo incluido con cualquier plan, y no cuenta como que ya pagó", async () => {
    remote[A] = { [MES]: sub({ period_type: "trial", expires_date: day(6) }) };
    await rc.syncStores(current.db, A);
    expect(access()).toMatchObject({ app: true, status: "trialing", nutrition: true });
    expect(rows()[0].current_period_start).toBeNull();
  });
  it("renovación: la misma fila con la fecha nueva", async () => {
    remote[A] = { [MES]: sub({ expires_date: day(1) }) }; await rc.syncStores(current.db, A);
    remote[A] = { [MES]: sub({ purchase_date: day(0), expires_date: day(31) }) }; await rc.syncStores(current.db, A);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ status: "active", current_period_end: day(31) });
  });
  it("cancelación: sigue hasta su fecha y luego se cierra", async () => {
    remote[A] = { [MES]: sub({ unsubscribe_detected_at: day(-1) }) }; await rc.syncStores(current.db, A);
    expect(access()).toMatchObject({ app: true, status: "canceling" });
    vi.setSystemTime(new Date(day(26))); at = day(26); await rc.syncStores(current.db, A);
    expect(access()).toMatchObject({ app: false, status: "canceled" });
    expect(planOf()).toBe("free");
  });
  it("vencimiento sin aviso de cancelación: un día de margen y se cierra", async () => {
    remote[A] = { [MES]: sub({ expires_date: day(-0.5) }) }; await rc.syncStores(current.db, A);
    expect(access().app).toBe(true);
    vi.setSystemTime(new Date(day(1))); at = day(1); await rc.syncStores(current.db, A);
    expect(rows()[0].status).toBe("expired"); expect(access().app).toBe(false);
  });
  it("reembolso: se cierra ya, aunque quedaran días", async () => {
    remote[A] = { [ANUAL]: sub({ expires_date: day(300) }) }; await rc.syncStores(current.db, A);
    remote[A] = { [ANUAL]: sub({ expires_date: day(300), refunded_at: day(0) }) }; await rc.syncStores(current.db, A);
    expect(access().app).toBe(false); expect(planOf()).toBe("free");
  });
  it("pago fallido: con gracia sigue; sin gracia se pausa y no se ofrece otro plan; a los 60 días termina", async () => {
    const fail = { expires_date: day(-1), billing_issues_detected_at: day(-1) };
    remote[A] = { [MES]: sub({ ...fail, grace_period_expires_date: day(5) }) }; await rc.syncStores(current.db, A);
    expect(access()).toMatchObject({ app: true, status: "past_due" });
    remote[A] = { [MES]: sub(fail) }; await rc.syncStores(current.db, A);
    expect(access()).toMatchObject({ app: false, status: "past_due", store: "apple" });
    remote[A] = { [MES]: sub({ expires_date: day(-61), billing_issues_detected_at: day(-61) }) }; await rc.syncStores(current.db, A);
    expect(rows()[0].status).toBe("expired");
  });
  it("cambio de plan: vale la última compra vigente", async () => {
    remote[A] = { [MES]: sub({ purchase_date: day(-20) }), [MES_C]: sub({ purchase_date: day(0) }) };
    await rc.syncStores(current.db, A);
    expect(rows()).toHaveLength(1); expect(access()).toMatchObject({ plan: "completo", nutrition: true });
    remote[A] = { [MES]: sub(), [MES_C]: sub({ purchase_date: day(0), expires_date: day(-3), unsubscribe_detected_at: day(-4) }) };
    await rc.syncStores(current.db, A);
    expect(access().plan).toBe("entreno");
  });
  it("la compra pasó a otra cuenta: la nueva la recibe y la anterior la pierde", async () => {
    remote[A] = { [MES]: sub() }; await rc.syncStores(current.db, A);
    remote[A] = {}; remote[B] = { [MES]: sub() };
    expect((await hook({ id: "t1", type: "TRANSFER", transferred_from: [A], transferred_to: [B] })).status).toBe(200);
    expect([access(A).app, access(B).app]).toEqual([false, true]);
  });
  it("una respuesta vacía suelta no le quita a nadie lo que pagó", async () => {
    remote[A] = { [MES]: sub() }; await rc.syncStores(current.db, A);
    remote[A] = {};
    expect(await rc.syncStores(current.db, A)).toBe("sin_compra");
    expect(access().app).toBe(true);
  });
  it("ni la tienda de prueba, ni otra tienda, ni un producto desconocido dan acceso", async () => {
    remote[A] = { [MES]: sub({ store: "test_store" }), [ANUAL]: sub({ store: "promotional" }), otro: sub() };
    expect(await rc.syncStores(current.db, A)).toBe("sin_compra");
    expect(rows()).toHaveLength(0);
  });
  it("con un plan de la web que se renovaba: la web deja de cobrar y conserva lo pagado", async () => {
    const web = { user_id: A, plan: "entreno", billing: "mes", status: "active", cancel_at_period_end: false, current_period_end: day(10), created_at: day(-20) };
    current.tables.subscriptions.push({ id: 1, provider: "stripe", provider_subscription_id: "str:1", ...web }, { id: 2, provider: "onvo", provider_subscription_id: "sub_2", ...web });
    remote[A] = { [MES_C]: sub() }; await rc.syncStores(current.db, A);
    expect(rows().filter((r) => r.provider !== "apple").map((r) => [r.status, r.cancel_at_period_end, r.current_period_end])).toEqual([["active", true, day(10)], ["active", true, day(10)]]);
    expect(cancelOnvo).toHaveBeenCalledExactlyOnceWith("sub_2");
  });
});

describe("avisos de RevenueCat", () => {
  it("sin el encabezado correcto no pasa nada", async () => {
    remote[A] = { [MES]: sub() };
    for (const bad of [null, "", "otro", "Bearer aviso-de-prueba"]) expect((await hook(ev(), bad)).status).toBe(401);
    expect(calls).toHaveLength(0); expect(rows()).toHaveLength(0);
    vi.stubEnv("REVENUECAT_WEBHOOK_AUTH", "");
    expect((await hook(ev(), "")).status).toBe(503);
  });
  it("no le cree al cuerpo: si dice compra y RevenueCat dice que no hay, no hay acceso", async () => {
    expect((await hook(ev({ product_id: MES, expiration_at_ms: Date.parse(day(900)), entitlement_ids: ["todo"] }))).status).toBe(200);
    expect(rows()).toHaveLength(0);
    expect(calls[0]).toMatchObject({ url: `https://api.revenuecat.com/v1/subscribers/${A}`, auth: "Bearer secreta-de-prueba" });
  });
  it("repetido o en desorden: queda igual, y una respuesta vieja no pisa a una nueva", async () => {
    remote[A] = { [MES]: sub({ unsubscribe_detected_at: day(0) }) };
    await hook(ev({ id: "e2", type: "CANCELLATION" })); await hook(ev({ id: "e2", type: "CANCELLATION" })); await hook(ev());
    expect(rows()).toHaveLength(1); expect(access().status).toBe("canceling");
    expect(current.tables.payment_events).toHaveLength(2);
    expect(JSON.stringify(current.tables.payment_events)).not.toMatch(/product|price|mail/i);
    at = day(-1); remote[A] = { [MES]: sub() };
    expect(await rc.syncStores(current.db, A)).toBe("viejo");
    expect(access().status).toBe("canceling");
  });
  it("si RevenueCat falla responde 500 para que lo reintente; el aviso de prueba y las cuentas ajenas responden bien", async () => {
    remote[A] = 503;
    expect((await hook(ev())).status).toBe(500);
    expect((await hook({ id: "x", type: "TEST", app_user_id: "$RCAnonymousID:abc" })).status).toBe(200);
    expect((await hook(ev({ app_user_id: "c3c3c3c3-0000-4000-8000-0000000000c3" }))).status).toBe(200);
    expect((await hook(null)).status).toBe(200);
    expect(rows()).toHaveLength(0);
  });
});

it("repaso diario: solo vuelve a preguntar por lo de Apple que ya venció", async () => {
  remote[A] = { [MES]: sub({ expires_date: day(1) }) }; await rc.syncStores(current.db, A);
  current.tables.subscriptions.push({ id: 9, user_id: B, provider: "stripe", provider_subscription_id: "str:9", status: "active", current_period_end: day(-1) });
  vi.setSystemTime(new Date(day(3))); at = day(3); calls.length = 0;
  remote[A] = { [MES]: sub({ purchase_date: day(1), expires_date: day(32) }) };
  expect(await rc.sweepStores(current.db, new Date())).toEqual({ seen: 1, errors: 0 });
  expect(calls).toHaveLength(1); expect(rows()[0].current_period_end).toBe(day(32));
});

it("borrar la cuenta: RevenueCat olvida el id, y si falla no frena el borrado", async () => {
  await rc.forgetStores(A); expect(calls[0].method).toBe("DELETE");
  remote[A] = 500; await expect(rc.forgetStores(A)).resolves.toBeUndefined();
});

describe("configuración: todo o nada", () => {
  const full = { REVENUECAT_IOS_PUBLIC_KEY: "appl_x", REVENUECAT_SECRET_KEY: "s", REVENUECAT_WEBHOOK_AUTH: "w", APPLE_APP_ID: "1234567890", APPLE_OFFER_CODE_ENTRENO: "PRIMERMES", APPLE_OFFER_CODE_COMPLETO: "PRIMERMESN" };
  it("completa vende; si falta cualquier pieza, no", () => {
    expect(rc.storeConfigFrom(full, "apple")).toMatchObject({ store: "apple", apple: { appId: "1234567890" }, testStore: false });
    for (const k of Object.keys(full)) expect(rc.storeConfigFrom({ ...full, [k]: "" }, "apple"), k).toBeNull();
  });
  it("la llave secreta puesta por error como pública no sale al teléfono, y la tienda de prueba no funciona en producción", () => {
    expect(rc.storeConfigFrom({ ...full, REVENUECAT_IOS_PUBLIC_KEY: "sk_x" }, "apple")).toBeNull();
    expect(rc.storeConfigFrom({ ...full, REVENUECAT_IOS_PUBLIC_KEY: "test_x", VERCEL_ENV: "production" }, "apple")).toBeNull();
    expect(rc.storeConfigFrom({ ...full, REVENUECAT_IOS_PUBLIC_KEY: "test_x", VERCEL_ENV: "preview" }, "apple")?.testStore).toBe(true);
  });
});

// Google Play (0092): mismas reglas que Apple, con lo que cambia de esa tienda.
describe("compras de Google Play", () => {
  const play = (o: Partial<RcSubscription> = {}) => sub({ store: "play_store", ...o });
  it("compra: el identificador trae el plan básico y aun así abre el plan correcto, en su propia fila", async () => {
    for (const id of [MES_C, `${MES_C}:mes`]) {
      current.tables.subscriptions.length = 0; remote[A] = { [id]: play() };
      expect(await rc.syncStores(current.db, A)).toBe("guardado");
      expect(rows()).toHaveLength(1);
      expect(rows()[0]).toMatchObject({ provider: "google", provider_subscription_id: `gpl:${A}`, plan: "completo", price_id: MES_C });
      expect(access()).toMatchObject({ app: true, plan: "completo", nutrition: true, store: "google" });
    }
  });
  it("en pausa: sin acceso, pero no se le vende otro plan; al reanudar vuelve solo", async () => {
    remote[A] = { [MES]: play({ expires_date: day(-3), auto_resume_date: day(20) }) }; await rc.syncStores(current.db, A);
    expect(access()).toMatchObject({ app: false, status: "past_due", store: "google" });
    expect(canBuyInApp(access())).toBe(false);
    remote[A] = { [MES]: play({ purchase_date: day(0), expires_date: day(30) }) }; await rc.syncStores(current.db, A);
    expect(access()).toMatchObject({ app: true, status: "active" });
  });
  it("pidió pausa pero su mes sigue pagado: conserva el acceso", async () => {
    remote[A] = { [MES]: play({ auto_resume_date: day(50) }) }; await rc.syncStores(current.db, A);
    expect(access()).toMatchObject({ app: true, status: "active" });
  });
  it("cancelación, reembolso y pago retenido", async () => {
    remote[A] = { [MES]: play({ unsubscribe_detected_at: day(-1) }) }; await rc.syncStores(current.db, A);
    expect(access()).toMatchObject({ app: true, status: "canceling" });
    remote[A] = { [MES]: play({ expires_date: day(-1), billing_issues_detected_at: day(-2) }) }; await rc.syncStores(current.db, A);
    expect(access()).toMatchObject({ app: false, status: "past_due" });
    remote[A] = { [MES]: play({ refunded_at: day(0) }) }; await rc.syncStores(current.db, A);
    expect(access().app).toBe(false);
  });
  it("venía de Apple, ya vencido: cada tienda en su fila y vale la vigente", async () => {
    remote[A] = { [MES]: sub({ expires_date: day(-20), unsubscribe_detected_at: day(-30) }), [`${MES_C}:mes`]: play() };
    await rc.syncStores(current.db, A);
    expect(rows().map((r) => r.provider).sort()).toEqual(["apple", "google"]);
    expect(access()).toMatchObject({ app: true, plan: "completo", store: "google" });
  });
  it("con un plan de la web que se renovaba: la web deja de cobrar", async () => {
    current.tables.subscriptions.push({ id: 1, user_id: A, provider: "stripe", provider_subscription_id: "str:1", plan: "entreno", billing: "mes", status: "active", cancel_at_period_end: false, current_period_end: day(10), created_at: day(-20) });
    remote[A] = { [MES]: play() }; await rc.syncStores(current.db, A);
    expect(rows().find((r) => r.provider === "stripe")).toMatchObject({ cancel_at_period_end: true });
    expect(rows().find((r) => r.provider === "google")).toMatchObject({ cancel_at_period_end: false });
  });
  it("las dos tiendas cobrando a la vez: no toca ninguna y avisa al equipo", async () => {
    const { recordServerError } = await import("@/lib/monitor/server");
    remote[A] = { [MES]: sub(), [`${MES_C}:mes`]: play() }; await rc.syncStores(current.db, A);
    expect(rows().every((r) => r.cancel_at_period_end === false)).toBe(true);
    expect(recordServerError).toHaveBeenCalledWith("pagos/reembolso", "refund_review");
  });
  it("repaso diario: con las dos tiendas vencidas pregunta una sola vez por persona", async () => {
    remote[A] = { [MES]: sub({ expires_date: day(1) }), [`${MES_C}:mes`]: play({ expires_date: day(1) }) }; await rc.syncStores(current.db, A);
    vi.setSystemTime(new Date(day(5))); at = day(5); calls.length = 0;
    expect(await rc.sweepStores(current.db, new Date())).toEqual({ seen: 1, errors: 0 });
    expect(calls).toHaveLength(1);
  });
  it("sin su llave, o con la de iPhone, no vende en Android", () => {
    const env = { REVENUECAT_ANDROID_PUBLIC_KEY: "goog_x", REVENUECAT_SECRET_KEY: "s", REVENUECAT_WEBHOOK_AUTH: "w" };
    expect(rc.storeConfigFrom(env, "google")).toEqual({ store: "google", publicKey: "goog_x", apple: null, testStore: false });
    expect(rc.storeConfigFrom(env, "apple")).toBeNull();
    for (const k of Object.keys(env)) expect(rc.storeConfigFrom({ ...env, [k]: "" }, "google"), k).toBeNull();
    for (const bad of ["appl_x", "sk_x", "test_x"]) expect(rc.storeConfigFrom({ ...env, REVENUECAT_ANDROID_PUBLIC_KEY: bad }, "google")).toBeNull();
  });
});
