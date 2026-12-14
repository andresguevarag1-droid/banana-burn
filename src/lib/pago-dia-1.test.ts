// #357: pago desde el día 1 (decisión del 29 nov 2026). Desde PAY_NOW_FROM (1 dic, 00:00 de Costa Rica) no hay prueba
// gratis: al guardar la tarjeta se cobra ya el primer mes con 50 % (o el año) y queda la garantía de 7 días.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acceptBody } from "./consent-fixture";
import { fakeDb } from "./fake-db";
import type { CardRow, TrialChargeRow } from "./trial";

vi.mock("server-only", () => ({}));
type V = { demo: boolean; id: string; email: string; name: string; role: "free"; plan: string; onboarded: boolean; tz: string; country: string | null };
const state = vi.hoisted(() => ({ db: null as unknown, viewer: null as V | null }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => state.db }));
vi.mock("@/lib/supabase/server", () => ({ STAFF: ["admin", "superadmin"], createClient: async () => ({}), getViewer: async () => state.viewer }));
vi.mock("@/lib/security/db-rate-limit", async (orig) => ({ ...(await orig<object>()), dbRateLimit: async () => true, dbRateLimitAll: async () => true }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {} }), headers: async () => new Headers() }));
// after() de Next necesita una petición real: aquí corre en el momento (StartTrial por la API de Conversiones, #331).
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (task: () => unknown) => { void task(); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, unstable_cache: (f: unknown) => f }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), usePathname: () => "/bienvenida", useSearchParams: () => new URLSearchParams(), redirect: () => {} }));
const onvo = vi.hoisted(() => ({
  createChargedSubscription: vi.fn(), getPaymentMethod: vi.fn(), detachPaymentMethod: vi.fn(), cancelSubscription: vi.fn(),
  listCustomerSubscriptions: vi.fn(), getSubscription: vi.fn(), createCustomer: vi.fn(),
  createPaymentIntent: vi.fn(), confirmPaymentIntent: vi.fn(), getPaymentIntent: vi.fn(),
}));
vi.mock("@/lib/onvo", async (orig) => {
  const real = await orig<typeof import("./onvo")>();
  return { ...real, ...onvo, isOnvoConfigured: () => true, priceIdFor: (p: string, b: string) => `price_${p}_${b}` };
});
const tlp = vi.hoisted(() => ({ chargeSavedCard: vi.fn(), consultOrder: vi.fn(), removeCardToken: vi.fn(), createTokenizeUrl: vi.fn(), createPaymentUrl: vi.fn() }));
vi.mock("@/lib/tilopay", async (orig) => {
  const real = await orig<typeof import("./tilopay")>();
  return { ...real, ...tlp, isTilopayConfigured: () => true, tilopayOfferedTo: () => true };
});
const mail = vi.hoisted(() => ({
  notifyInApp: vi.fn(async () => true), sendChargeCanceled: vi.fn(async () => ({ ok: true })), sendChargeReminder: vi.fn(async () => ({ ok: true })),
  sendPaymentFailed: vi.fn(async () => ({ ok: true })), sendTrialStarted: vi.fn(async () => ({ ok: true })), sendPaymentReceipt: vi.fn(async () => ({ ok: true })),
  sendSubscriptionCanceled: vi.fn(async () => ({ ok: true })), sendCondoEndingEmail: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/email", () => mail);
vi.mock("@/lib/push", () => ({ sendPush: vi.fn(async () => 1), pushToUser: vi.fn(async () => 1) }));
vi.mock("@/lib/monitor/server", () => ({ recordServerError: vi.fn() }));

const { CARD_REQUIRED_FROM, cardRequiredFor } = await import("./card-required");
const { entitlementsFrom } = await import("./entitlements");
const { DAY_MS } = await import("./trial");
const { PAYMENT_FAILED } = await import("./pago-fallo");
const tb = await import("./trial-billing");
const vueltaRoute = await import("@/app/api/pagos/tilopay/vuelta/route");
const tarjetaRoute = await import("@/app/api/pagos/tarjeta/route");
const tilopayRoute = await import("@/app/api/pagos/tilopay/route");
const { PAY_NOW_FROM, payNowFor, payNowNow } = await import("./card-required");
const trial = await import("./trial");

const USER = "44444444-4444-4444-8444-444444444444";
/** 1 de diciembre de 2026 a las 00:01 de Costa Rica: un minuto después del cambio a pago desde el día 1. */
const CREATED = "2026-12-01T06:01:00.000Z";
/** 30 de noviembre a las 23:59 de Costa Rica: la última cuenta con 7 días gratis. */
const BEFORE = "2026-12-01T05:59:00.000Z";
const plus = (iso: string, days: number) => new Date(Date.parse(iso) + days * DAY_MS);
const ORIGIN = "https://bananaburn.app";
const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));

function setup(createdAt = CREATED, country: string | null = "CR") {
  const f = fakeDb({
    profiles: [{ id: USER, created_at: createdAt, plan: "free" }], users: [{ id: USER, email: "ana@prueba.test" }],
    billing_customers: [], subscriptions: [], trial_charges: [], payment_methods: [], payment_events: [], charge_keys: [],
    comp_grants: [], tester_grants: [], card_fingerprints: [], notification_prefs: [], push_subscriptions: [],
    condos: [{ id: 1, code: "las-palmas", name: "Las Palmas", status: "mes_gratis", free_ends_at: null, paid_plan: null, paid_until: null, card_required: false, free_until: null }],
    condo_members: [],
  }, { trial_charges: ["user_id", "idem_key"], payment_methods: ["provider_payment_method_id"], payment_events: ["event_key"], charge_keys: [{ cols: ["user_id", "periodo", "procesador"], where: (r) => r.estado === "reservado" }] });
  state.db = f.db;
  state.viewer = { demo: false, id: USER, email: "ana@prueba.test", name: "Ana", role: "free", plan: "free", onboarded: true, tz: "America/Costa_Rica", country };
  return f;
}
type F = ReturnType<typeof setup>;

/** Lo que ve la app (layout de /app y la bienvenida) en ese momento. */
const access = (f: F, now: Date, createdAt = CREATED) => entitlementsFrom({
  profilePlan: String(f.tables.profiles[0].plan), role: "free", createdAt, now,
  subs: f.tables.subscriptions as never,
  trialCharge: (f.tables.trial_charges[0] as unknown as TrialChargeRow | undefined) ?? null,
  card: (f.tables.payment_methods[0] as unknown as CardRow | undefined) ?? null,
});
const clock = (iso: string | Date) => vi.setSystemTime(new Date(iso));
const post = (body: unknown) => tarjetaRoute.POST(new Request(`${ORIGIN}/api/pagos/tarjeta`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, host: "bananaburn.app" }, body: JSON.stringify(body) }));
const failures = (f: F) => f.tables.payment_events.filter((e) => e.type === PAYMENT_FAILED);
/** Eventos que llegaron a Meta por la API de Conversiones. */
const metaEvents = () => (fetchMock.mock.calls as unknown as [string, RequestInit][])
  .filter(([url]) => String(url).includes("graph.facebook.com")).map(([, init]) => JSON.parse(String(init.body)).data[0]);
const subscribes = () => metaEvents().filter((e) => e.event_name === "Subscribe");
const startTrials = () => metaEvents().filter((e) => e.event_name === "StartTrial");
const goodCard = (id: string, customerId: string) => ({ id, customerId, status: "active", type: "card", card: { brand: "visa", last4: "4242", expMonth: 12, expYear: 2030 } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  for (const m of [...Object.values(onvo), ...Object.values(mail), ...Object.values(tlp)]) m.mockReset();
  for (const m of Object.values(mail)) m.mockResolvedValue({ ok: true } as never);
  mail.notifyInApp.mockResolvedValue(true as never);
  onvo.cancelSubscription.mockResolvedValue(null);
  onvo.detachPaymentMethod.mockResolvedValue(null);
  tlp.removeCardToken.mockResolvedValue(true);
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("META_CAPI_TOKEN", "token-de-prueba");
  vi.stubEnv("META_CAPI_TEST_CODE", "");
  vi.stubEnv("TILOPAY_STATE_SECRET", "secreto-de-prueba");
  vi.stubEnv("ONVO_WEBHOOK_SECRET", "webhook-de-prueba");
  vi.stubEnv("NEXT_PUBLIC_ONVO_PUBLISHABLE_KEY", "onvo_test_publishable");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("el cambio del 1 de diciembre", () => {
  it("la fecha es las 00:00 de Costa Rica del 1 dic y va después de la tarjeta obligatoria", () => {
    expect(PAY_NOW_FROM).toBe("2026-12-01T06:00:00.000Z");
    expect(Date.parse(PAY_NOW_FROM)).toBeGreaterThan(Date.parse(CARD_REQUIRED_FROM));
    expect(payNowFor(CREATED)).toBe(true);
    expect(payNowFor(BEFORE, undefined, new Date(BEFORE))).toBe(false);
    // Desde el 1 dic, también las cuentas anteriores: nadie tiene prueba.
    expect(payNowFor(BEFORE, undefined, new Date(CREATED))).toBe(true);
    expect(payNowFor(null, undefined, new Date(BEFORE))).toBe(false);
    expect(payNowNow(new Date(BEFORE))).toBe(false);
    expect(payNowNow(new Date(CREATED))).toBe(true);
    expect(cardRequiredFor(CREATED)).toBe(true);
  });

  it("cuenta nueva: la prueba termina con el alta y el primer cobro es inmediato con el 50 %", () => {
    expect(trial.trialEndFor(CREATED)).toBe(CREATED);
    expect(trial.kindFor({ createdAt: CREATED, now: plus(CREATED, 0.001) })).toBe("inmediato");
    expect(trial.onCardSaved(null, { createdAt: CREATED, now: plus(CREATED, 0.001) })).toEqual({ do: "create", kind: "inmediato" });
    expect(trial.promoFor("inmediato", false, true)).toBe("primer_mes_50");
    expect(trial.promoFor("inmediato", true, true)).toBeNull();
  });

  it("desde el 1 dic tampoco la cuenta del 30 nov tiene prueba: al dejar la tarjeta paga hoy", () => {
    expect(trial.trialEndFor(BEFORE)).toBe(BEFORE);
    expect(trial.kindFor({ createdAt: BEFORE, now: plus(CREATED, 0.01) })).toBe("inmediato");
  });

  it("sin tarjeta no hay acceso: la app manda al paso de la tarjeta", () => {
    const f = setup();
    expect(access(f, plus(CREATED, 0.001))).toMatchObject({ locked: true, trial: null, cardStep: "card" });
  });
});

describe("ONVO: guardar la tarjeta cobra hoy", () => {
  it("Entreno mensual: cobra $4.99 en el momento, activa el plan y manda Subscribe una vez", async () => {
    const f = setup();
    clock(plus(CREATED, 0.001));
    onvo.createCustomer.mockResolvedValue({ id: "cus_cr" });
    await post({ action: "preparar" });
    onvo.getPaymentMethod.mockResolvedValue(goodCard("pm_cr", "cus_cr"));
    onvo.createPaymentIntent.mockResolvedValue({ id: "pi_hoy" });
    onvo.confirmPaymentIntent.mockResolvedValue({ id: "pi_hoy", status: "succeeded" });
    onvo.getPaymentIntent.mockResolvedValue({ id: "pi_hoy", status: "succeeded", amount: 499, currency: "USD" });

    const res = await post({ action: "guardar", paymentMethodId: "pm_cr", plan: "entreno", billing: "mes", consent: acceptBody("entreno", "mes") });
    expect(res.status).toBe(200);
    const saved = await res.json();
    expect(saved.ok).toBe(true);
    expect(saved.outcome).not.toBe("programado");
    expect(onvo.createPaymentIntent).toHaveBeenCalledOnce();
    expect((onvo.createPaymentIntent.mock.calls as unknown[][])[0][0]).toMatchObject({ amountMinor: 499, customerId: "cus_cr" });
    expect(f.tables.trial_charges[0]).toMatchObject({ kind: "inmediato", promo: "primer_mes_50", amount_minor: 499 });
    expect(f.tables.subscriptions[0]).toMatchObject({ status: "active", plan: "entreno" });
    expect(f.tables.profiles[0].plan).toBe("entreno");
    // Entrena hoy mismo.
    expect(access(f, new Date())).toMatchObject({ locked: false, app: true, cardStep: "none" });
    expect(subscribes()).toHaveLength(1);
    expect(subscribes()[0]).toMatchObject({ custom_data: { value: 4.99, currency: "USD" } });
    // Sin prueba: no hay StartTrial.
    expect(startTrials()).toEqual([]);
    expect(failures(f)).toEqual([]);

    // El cron del día siguiente no vuelve a cobrar.
    clock(plus(CREATED, 1));
    await tb.sweepTrialCharges(new Date(), { skipReminders: true });
    expect(onvo.createPaymentIntent).toHaveBeenCalledOnce();
  });

  it("consentimiento con el precio completo: 409 con el monto correcto (el 50 %) y no se guarda nada", async () => {
    const f = setup();
    clock(plus(CREATED, 0.001));
    onvo.createCustomer.mockResolvedValue({ id: "cus_cr" });
    await post({ action: "preparar" });
    onvo.getPaymentMethod.mockResolvedValue(goodCard("pm_cr", "cus_cr"));
    const res = await post({ action: "guardar", paymentMethodId: "pm_cr", plan: "entreno", billing: "mes", consent: acceptBody("entreno", "mes", false) });
    expect(res.status).toBe(409);
    expect((await res.json()).consent).toMatchObject({ firstMinor: 499 });
    expect(f.tables.trial_charges).toEqual([]);
    expect(onvo.createPaymentIntent).not.toHaveBeenCalled();
  });

  it("tarjeta rechazada: queda el motivo, sin plan y sigue bloqueada", async () => {
    const f = setup();
    clock(plus(CREATED, 0.001));
    onvo.createCustomer.mockResolvedValue({ id: "cus_cr" });
    await post({ action: "preparar" });
    onvo.getPaymentMethod.mockResolvedValue(goodCard("pm_cr", "cus_cr"));
    onvo.createPaymentIntent.mockResolvedValue({ id: "pi_no" });
    onvo.confirmPaymentIntent.mockResolvedValue({ id: "pi_no", status: "requires_payment_method", lastPaymentError: { code: "card_declined", message: "Fondos insuficientes" } });
    onvo.getPaymentIntent.mockResolvedValue({ id: "pi_no", status: "requires_payment_method", amount: 499, currency: "USD" });
    const res = await post({ action: "guardar", paymentMethodId: "pm_cr", plan: "entreno", billing: "mes", consent: acceptBody("entreno", "mes") });
    const out = await res.json();
    expect(out.outcome).toBe("rechazado");
    expect(f.tables.subscriptions.filter((x) => x.status === "active")).toEqual([]);
    expect(f.tables.profiles[0].plan).toBe("free");
    // Vuelve a la bienvenida para probar con otra tarjeta (nada de acceso sin pagar).
    expect(access(f, new Date())).toMatchObject({ locked: true, cardStep: "card" });
    expect(subscribes()).toEqual([]);
  });
});

describe("Tilopay (tarjeta extranjera): la página de PAGO cobra hoy, sin verificación de centavos", () => {
  const start = (plan: string, billing: string) => tilopayRoute.POST(new Request(`${ORIGIN}/api/pagos/tilopay`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, host: "bananaburn.app" }, body: JSON.stringify({ purpose: "tarjeta", plan, billing, consent: acceptBody(plan as "completo", billing as "mes") }) }));

  it("Entreno + Nutrición mensual: la página muestra $7.49, la consulta activa el plan y guarda la tarjeta para el mes 2", async () => {
    const f = setup(CREATED, "CO");
    clock(plus(CREATED, 0.002));
    tlp.createPaymentUrl.mockResolvedValue("https://tilopay.test/pay/abc");
    const out = await start("completo", "mes");
    expect((await out.json()).ok).toBe(true);
    expect(tlp.createTokenizeUrl).not.toHaveBeenCalled();
    const call = (tlp.createPaymentUrl.mock.calls as unknown as [{ redirect: string; amountMinor: number; orderNumber: string }][])[0][0];
    expect(call.amountMinor).toBe(749);
    expect(call.orderNumber).toMatch(/^bbc-p[0-9a-f]+$/);
    expect(f.tables.billing_consents[0]).toMatchObject({ first_amount_minor: 749, full_amount_minor: 1499, processor: "tilopay" });
    expect(f.tables.subscriptions[0]).toMatchObject({ status: "incomplete", provider: "tilopay", plan: "completo", billing: "mes" });

    tlp.consultOrder.mockResolvedValue({ state: "approved", amountMinor: 749, currency: "USD", token: "tok_extranjera_456" });
    clock(plus(CREATED, 0.003));
    const back = await vueltaRoute.GET(new Request(`${call.redirect}&code=1&order=${call.orderNumber}&crd=tok_extranjera_456`));
    expect(back.status).toBe(303);
    expect(back.headers.get("location")).toContain("tilopay=pago_ok");
    expect(tlp.chargeSavedCard).not.toHaveBeenCalled();
    expect(f.tables.subscriptions[0]).toMatchObject({ status: "active" });
    expect(f.tables.payment_methods[0]).toMatchObject({ provider: "tilopay", provider_payment_method_id: "tok_extranjera_456" });
    expect(f.tables.profiles[0].plan).toBe("completo");
    expect(access(f, new Date())).toMatchObject({ locked: false, app: true, nutrition: true });
    expect(subscribes()).toHaveLength(1);
  });

  it("un cobro menor al monto aceptado no activa nada", async () => {
    const f = setup(CREATED, "CO");
    clock(plus(CREATED, 0.002));
    tlp.createPaymentUrl.mockResolvedValue("https://tilopay.test/pay/abc");
    await start("entreno", "mes");
    const call = (tlp.createPaymentUrl.mock.calls as unknown as [{ redirect: string; amountMinor: number; orderNumber: string }][])[0][0];
    expect(call.amountMinor).toBe(499);
    tlp.consultOrder.mockResolvedValue({ state: "approved", amountMinor: 100, currency: "USD", token: "tok_extranjera_456" });
    await vueltaRoute.GET(new Request(`${call.redirect}&code=1&order=${call.orderNumber}`));
    expect(f.tables.profiles[0].plan).toBe("free");
    expect(subscribes()).toEqual([]);
  });

  it("anual: la página cobra el año completo, sin la marca del 50 %", async () => {
    setup(CREATED, "CO");
    clock(plus(CREATED, 0.002));
    tlp.createPaymentUrl.mockResolvedValue("https://tilopay.test/pay/abc");
    await start("entreno", "anual");
    const call = (tlp.createPaymentUrl.mock.calls as unknown as [{ amountMinor: number; orderNumber: string }][])[0][0];
    expect(call.amountMinor).toBe(5999);
    expect(call.orderNumber).toMatch(/^bbc-[0-9a-f]+$/);
  });
});

describe("la bienvenida con pago desde el día 1", () => {
  const props = { name: "Ana", demo: false, initialGoal: null, glp1: false, country: "CR", intent: null, trialEndsAt: null, chargeAt: CREATED, cardRequired: true, onboarded: true, startOnCard: true, payNow: true };
  it("pide el pago de hoy con la garantía, sin prometer días gratis", async () => {
    const { Wizard } = await import("@/app/bienvenida/wizard");
    const html = renderToStaticMarkup(createElement(Wizard, props));
    expect(html).toContain("Tu plan está listo. Empieza hoy");
    expect(html).toContain("Empezar hoy por $4.99");
    expect(html).toContain("Garantía de 7 días");
    expect(html).toContain("Tu plan de entreno ya está guardado");
    expect(html).not.toMatch(/días gratis|Hoy no se cobra nada|sin tarjeta|ONVO|Tilopay/i);
    expect(html).not.toContain('aria-label="Atrás"');
  });

  it("junto al botón de pago van la devolución, cancelar y una persona real, sin scroll", async () => {
    const { Wizard } = await import("@/app/bienvenida/wizard");
    const html = renderToStaticMarkup(createElement(Wizard, props));
    const i = html.indexOf("data-pay-assurance");
    expect(i).toBeGreaterThan(html.indexOf("Empezar hoy por $4.99"));
    const block = html.slice(i, i + 2500);
    expect(block).toContain("te devolvemos el 100 %");
    expect(block).toContain("Cancelas en 2 toques");
    expect(block).toContain("hola@bananaburn.app");
  });

  it("textos del cobro: mensual con 50 % y anual a precio completo", async () => {
    const w = await import("@/app/bienvenida/wizard");
    expect(w.payNowLabel({ plan: "entreno", billing: "mes" })).toBe("Empezar hoy por $4.99");
    expect(w.payNowLine({ plan: "entreno", billing: "mes" })).toBe("Hoy se cobra $4.99, tu primer mes con 50 %. Garantía de 7 días: si no es para ti, te devolvemos el 100 %. Desde el segundo mes, $9.99 al mes. Cancelas cuando quieras desde Mi plan.");
    expect(w.payNowRows({ plan: "completo", billing: "anual" })[0][1]).toMatch(/del plan anual/);
  });

  it("el consentimiento dice que el cobro es hoy", async () => {
    const { consentFor } = await import("./billing-consent");
    expect(consentFor({ button: "Empezar hoy por $4.99", plan: "entreno", billing: "mes", promo: true, day: null, today: true }).text).toMatch(/autorizas que hoy se cobre \$4\.99/);
  });

  it("los textos de confianza cambian el 1 dic: garantía en vez de «hoy no se cobra nada»", async () => {
    const { cardTrust } = await import("./card-trust");
    const before = cardTrust("es-419", new Date(BEFORE))!;
    const after = cardTrust("es-419", new Date(CREATED))!;
    expect(before.securePoints[0][0]).toBe("Hoy no se cobra nada");
    expect(after.securePoints[0][0]).toBe("Garantía de 7 días, sin preguntas");
    expect(after.underCta).toBe("Garantía de 7 días sin preguntas · Primer mes al 50 % · Cancelas cuando quieras");
    expect(JSON.stringify(after)).not.toMatch(/Hoy no se cobra nada|días gratis|ONVO|Tilopay/);
    expect(JSON.stringify(cardTrust("en-US", new Date(CREATED)))).not.toMatch(/Nothing is charged today|free days|ONVO|Tilopay/);
  });

  it("la oferta de la portada y precios cambia el 1 dic", async () => {
    const { offer } = await import("./offer");
    const o = offer(new Date(CREATED));
    expect(o).toMatchObject({ payNow: true, cardRequired: true, signupChecks: ["Garantía de 7 días", "50 % el primer mes"] });
    expect(JSON.stringify({ ...o, from: null, pricingIntro: o.pricingIntro(17), faqTrial: o.faqTrial("Entreno + Nutrición") })).not.toMatch(/días gratis|Hoy no se cobra nada|ONVO|Tilopay/);
    expect(offer(new Date(BEFORE)).payNow).toBe(false);
  });
});
