// #68: Subscribe por la API de Conversiones cuando el cobro automático sale bien (fin de la prueba, primer mes con 50 %,
// renovaciones). #228: el pago de hoy usa el event_id de purchaseEventId, el mismo que manda el píxel de /pago/exito, para que
// Meta la cuente una vez.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DECLINED, NO_ANSWER, approved, paidIntent } from "./stripe-fixture";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeDb } from "./fake-db";
import { DAY_MS, idemKeyFor, scheduleFor, type TrialChargeRow } from "./trial";

vi.mock("server-only", () => ({}));
const state: { db: SupabaseClient | null } = { db: null };
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => state.db }));
const stripe = vi.hoisted(() => ({ chargeSavedCard: vi.fn(), findIntentByOrder: vi.fn(), detachPaymentMethod: vi.fn() }));
vi.mock("@/lib/stripe", async (orig) => ({ ...(await orig<typeof import("./stripe")>()), ...stripe, isStripeConfigured: () => true }));
vi.mock("@/lib/email", () => ({
  notifyInApp: vi.fn(async () => true), sendChargeCanceled: vi.fn(async () => ({ ok: true })), sendChargeReminder: vi.fn(async () => ({ ok: true })),
  sendPaymentFailed: vi.fn(async () => ({ ok: true })), sendTrialStarted: vi.fn(async () => ({ ok: true })), sendPaymentReceipt: vi.fn(async () => ({ ok: true })),
  sendSubscriptionCanceled: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/push", () => ({ sendPush: vi.fn(async () => 1) }));

const tb = await import("./trial-billing");
const billing = await import("./billing");
const { chargePayload } = await import("./meta-capi");
const { purchaseEventId } = await import("./meta-pixel");

const USER = "11111111-1111-4111-8111-111111111111";
const EMAIL = "ana@prueba.test";
const T0 = new Date("2026-11-10T15:00:00.000Z");
const D7 = new Date(T0.getTime() + 7 * DAY_MS);
const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));

function setup(extra: Record<string, Record<string, unknown>[]> = {}) {
  const f = fakeDb({
    profiles: [{ id: USER, created_at: "2026-11-09T12:00:00.000Z", plan: "free", email: EMAIL }],
    billing_customers: [{ user_id: USER, provider_customer_id: "cus_new" }],
    subscriptions: [], trial_charges: [], payment_methods: [], payment_events: [], notification_prefs: [], push_subscriptions: [],
    ...extra,
  }, { trial_charges: ["user_id", "idem_key"], payment_methods: ["provider_payment_method_id"], payment_events: ["event_key"] });
  state.db = f.db;
  return f;
}

function scheduled(f: ReturnType<typeof setup>, over: Partial<TrialChargeRow> = {}) {
  const s = scheduleFor("prueba", T0, "2026-11-01T06:00:00.000Z");
  f.tables.payment_methods.push({ user_id: USER, provider: "stripe", provider_customer_id: "cus_new", provider_payment_method_id: "pm_1", brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030, status: "active" });
  const r = { id: 1, user_id: USER, idem_key: idemKeyFor(USER), kind: "prueba", plan: "completo", billing: "mes", amount_minor: 749, promo: "primer_mes_50", trial_started_at: s.trialStartedAt, trial_ends_at: s.trialEndsAt, charge_at: s.chargeAt, next_attempt_at: s.chargeAt, status: "scheduled", attempts: 0, last_attempt_at: null, provider_subscription_id: null, last_error: null, reminder_sent_at: null, failure_notified_attempt: null, canceled_at: null, created_at: s.trialStartedAt, updated_at: s.trialStartedAt, ...over };
  f.tables.trial_charges.push(r);
  return r as unknown as TrialChargeRow;
}

/** Cuerpos que llegaron a Meta. */
const sent = () => (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => ({ url, body: JSON.parse(String(init.body)) }));

beforeEach(() => {
  for (const m of Object.values(stripe)) m.mockReset();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("META_CAPI_TOKEN", "token-de-prueba");
  vi.stubEnv("META_CAPI_TEST_CODE", "");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Subscribe del cobro automático", () => {
  it("cobro exitoso: manda 1 evento con el monto real en USD, event_id del cobro y sin datos personales en claro", async () => {
    const f = setup(); const r = scheduled(f);
    stripe.chargeSavedCard.mockImplementation(approved);
    expect(await tb.attemptCharge(f.db, r, D7)).toBe("enviado");
    const out = sent();
    expect(out).toHaveLength(1);
    expect(out[0].url).toMatch(/graph\.facebook\.com\/v23\.0\/\d+\/events\?access_token=/);
    const e = out[0].body.data[0];
    expect(e).toMatchObject({ event_name: "Subscribe", event_id: expect.stringMatching(/^stripe\.charge\.approved:bbf-/), action_source: "system_generated", custom_data: { value: 7.49, currency: "USD" } });
    expect(Object.keys(e.user_data)).toEqual(["external_id"]);
    expect(e.user_data.external_id).toMatch(/^[0-9a-f]{64}$/);
    const raw = JSON.stringify(out[0].body);
    expect(raw).not.toContain(USER);
    expect(raw).not.toContain(EMAIL);
  });

  it("cobro rechazado: no manda nada", async () => {
    const f = setup(); const r = scheduled(f);
    stripe.chargeSavedCard.mockResolvedValue(DECLINED);
    expect(await tb.attemptCharge(f.db, r, D7)).toBe("rechazado");
    const f2 = setup();
    expect(await tb.attemptCharge(f2.db, scheduled(f2, { promo: null, amount_minor: 1499 }), D7)).toBe("rechazado");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reintento: la respuesta perdida se confirma después y el cobro reprocesado no duplica el evento", async () => {
    const f = setup(); const r = scheduled(f);
    stripe.chargeSavedCard.mockResolvedValue(NO_ANSWER);
    expect(await tb.attemptCharge(f.db, r, D7)).toBe("por_confirmar");
    expect(fetchMock).not.toHaveBeenCalled();
    const order = (stripe.chargeSavedCard.mock.calls as unknown as [{ order: string }][])[0][0].order;
    stripe.findIntentByOrder.mockResolvedValue(paidIntent(749, order));
    await tb.runDueForUser(USER, new Date(D7.getTime() + 0.1 * DAY_MS));
    await tb.runDueForUser(USER, new Date(D7.getTime() + 0.2 * DAY_MS));
    // El mismo cobro verificado otra vez (p. ej. la consulta repetida): payment_events lo marca duplicado.
    const sub = f.tables.subscriptions[0] as never;
    expect(await billing.activateVerified(f.db, sub, { periodStart: D7.toISOString(), periodEnd: D7.toISOString(), amountMinor: 749, currency: "USD", reference: order, provider: "stripe", expectedMinor: 749, auto: true })).toMatchObject({ note: "duplicado" });
    expect(sent().map((x) => x.body.data[0].event_id)).toEqual([`stripe.charge.approved:${order}`]);
  });

  it("sin META_CAPI_TOKEN: cobra igual y no manda nada", async () => {
    vi.stubEnv("META_CAPI_TOKEN", "");
    const f = setup(); const r = scheduled(f);
    stripe.chargeSavedCard.mockImplementation(approved);
    expect(await tb.attemptCharge(f.db, r, D7)).toBe("enviado");
    expect(f.tables.profiles[0].plan).toBe("completo");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("#228: pago de hoy: 1 evento con el event_id de la suscripción", async () => {
    const f = setup({ subscriptions: [{ id: 5, user_id: USER, provider: "stripe", provider_subscription_id: "str:bbs-1", status: "incomplete", plan: "entreno", billing: "mes" }] });
    // periodEnd en el futuro real: con D7 ya pasado, el plan vencía y la prueba dependía de la fecha del día.
    const pay = { periodStart: D7.toISOString(), periodEnd: "2099-01-01T00:00:00.000Z", amountMinor: 999, currency: "USD", reference: "orden_1", provider: "stripe" as const };
    await billing.activateVerified(f.db, f.tables.subscriptions[0] as never, pay);
    expect(await billing.activateVerified(f.db, f.tables.subscriptions[0] as never, pay)).toMatchObject({ note: "duplicado" });
    expect(f.tables.profiles[0].plan).toBe("entreno");
    expect(sent().map((x) => x.body.data[0])).toMatchObject([{ event_name: "Subscribe", event_id: purchaseEventId("str:bbs-1"), custom_data: { value: 9.99, currency: "USD" } }]);
  });
});


describe("chargePayload", () => {
  it("sin monto, id o event_id no arma nada", () => {
    expect(chargePayload({ userId: USER, amountMinor: 0, eventId: "x" })).toBeNull();
    expect(chargePayload({ userId: "", amountMinor: 999, eventId: "x" })).toBeNull();
    expect(chargePayload({ userId: USER, amountMinor: 999, eventId: "" })).toBeNull();
  });
});
