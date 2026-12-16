// #329: sin consentimiento guardado no se programa el cobro. ONVO (saveCard) y Tilopay (salida y vuelta firmada) piden la
// aceptación del cobro recurrente; el servidor guarda la fila de billing_consents con sus montos y fecha antes de programarlo.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardarTarjeta } from "./card-fixture";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeDb } from "./fake-db";
import { CONSENT_VERSION } from "./billing-consent";
import { accept } from "./consent-fixture";

const state: { db: SupabaseClient | null } = { db: null };
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => state.db }));
const onvo = vi.hoisted(() => ({
  createChargedSubscription: vi.fn(), detachPaymentMethod: vi.fn(), cancelSubscription: vi.fn(),
  listCustomerSubscriptions: vi.fn(), getSubscription: vi.fn(),
  createPaymentIntent: vi.fn(), confirmPaymentIntent: vi.fn(), getPaymentIntent: vi.fn(),
}));
vi.mock("@/lib/onvo", async (orig) => {
  const real = await orig<typeof import("./onvo")>();
  return { ...real, ...onvo, isOnvoConfigured: () => true, priceIdFor: (p: string, b: string) => `price_${p}_${b}` };
});
const tlp = vi.hoisted(() => ({ chargeSavedCard: vi.fn(), consultOrder: vi.fn(), removeCardToken: vi.fn() }));
vi.mock("@/lib/tilopay", async (orig) => {
  const real = await orig<typeof import("./tilopay")>();
  return { ...real, ...tlp, isTilopayConfigured: () => true };
});
const mail = vi.hoisted(() => ({
  notifyInApp: vi.fn(async () => true), sendChargeCanceled: vi.fn(async () => ({ ok: true })), sendChargeReminder: vi.fn(async () => ({ ok: true })),
  sendPaymentFailed: vi.fn(async () => ({ ok: true })), sendTrialStarted: vi.fn(async () => ({ ok: true })), sendPaymentReceipt: vi.fn(async () => ({ ok: true })),
  sendSubscriptionCanceled: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/email", () => mail);
vi.mock("@/lib/push", () => ({ sendPush: vi.fn(async () => 1) }));
vi.mock("@/lib/monitor/server", () => ({ recordServerError: vi.fn() }));

const tb = await import("./trial-billing");

const U = "11111111-1111-4111-8111-111111111111";
const CREATED = "2026-11-23T15:00:00.000Z";
const T0 = new Date("2026-11-23T15:05:00.000Z");
const viewer = { demo: false, id: U, email: "u@prueba.test", name: "Ana", role: "free" as const, plan: "free", onboarded: true, tz: "America/Costa_Rica", country: "CR" };

function setup() {
  const f = fakeDb({
    profiles: [{ id: U, created_at: CREATED, plan: "free" }],
    users: [{ id: U, email: "u@prueba.test" }],
    billing_customers: [{ user_id: U, provider_customer_id: "cus_u" }],
    subscriptions: [], trial_charges: [], payment_methods: [], payment_events: [], notification_prefs: [], push_subscriptions: [], comp_grants: [], card_fingerprints: [], billing_consents: [],
  }, { trial_charges: ["user_id", "idem_key"], payment_methods: ["provider_payment_method_id"] });
  state.db = f.db;
  return f;
}

beforeEach(() => {
  // Reloj fijo: las reglas que leen la fecha de hoy (planes vigentes, promo) no dependen del día en que corre CI.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  vi.clearAllMocks();
});

describe("sin consentimiento no se programa el cobro", () => {
  it("sin consentimiento: error claro y nada guardado (ni tarjeta, ni cobro, ni consentimiento)", async () => {
    const f = setup();
    await expect(guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "entreno", billing: "mes" }, T0)).rejects.toThrow(tb.CONSENT_MISSING);
    await expect(guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: null }, T0)).rejects.toThrow(tb.CONSENT_MISSING);
    expect(f.tables.trial_charges).toEqual([]);
    expect(f.tables.payment_methods).toEqual([]);
    expect(f.tables.billing_consents).toEqual([]);
  });

  it("mensual: guarda la aceptación con el 50 % del primer mes, el precio normal y la misma fecha del cobro programado", async () => {
    const f = setup();
    const r = await guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes") }, T0);
    expect(r.outcome).toBe("programado");
    const charge = f.tables.trial_charges[0];
    expect(charge).toMatchObject({ status: "scheduled", amount_minor: 499 });
    expect(f.tables.billing_consents).toHaveLength(1);
    expect(Object.keys(f.tables.billing_consents[0]).filter((k) => /ip/.test(k))).toEqual(["ip_country"]);
    expect(f.tables.billing_consents[0]).toMatchObject({
      user_id: U, accepted_at: T0.toISOString(), text_version: CONSENT_VERSION, plan: "entreno", billing: "mes",
      first_amount_minor: 499, full_amount_minor: 999, first_charge_at: charge.charge_at, processor: "onvo", ip_country: "CR",
    });
  });

  it("anual: primer cobro y cobro de cada año al precio normal", async () => {
    const f = setup();
    await guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "completo", billing: "anual", consent: accept("completo", "anual", true, null) }, T0);
    expect(f.tables.billing_consents[0]).toMatchObject({ plan: "completo", billing: "anual", first_amount_minor: 8999, full_amount_minor: 8999, ip_country: null });
  });

  it("si no se puede guardar el consentimiento, no se programa el cobro", async () => {
    const f = setup();
    const real = f.db.from.bind(f.db);
    state.db = { ...f.db, from: (t: string) => (t === "billing_consents" ? { insert: async () => ({ data: null, error: { code: "42P01" } }) } : real(t)) } as unknown as SupabaseClient;
    await expect(guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes") }, T0)).rejects.toThrow(/autorización/);
    expect(f.tables.trial_charges).toEqual([]);
  });

  it("cambiar la tarjeta de un cobro ya programado no pide otra aceptación", async () => {
    const f = setup();
    await guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes") }, T0);
    const r = await guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "entreno", billing: "mes" }, new Date(T0.getTime() + 3600_000));
    expect(r.outcome).toBe("sin_cambio");
    expect(f.tables.billing_consents).toHaveLength(1);
  });
});

describe("cobro inmediato: también pide y guarda el consentimiento", () => {
  const D9 = new Date("2026-12-02T15:00:00.000Z");
  const failed = (f: ReturnType<typeof setup>) => f.tables.trial_charges.push({
    id: 7, user_id: U, idem_key: `trial:${U}`, kind: "prueba", plan: "entreno", billing: "mes", amount_minor: 999, promo: null,
    trial_started_at: CREATED, trial_ends_at: "2026-11-30T15:00:00.000Z", charge_at: "2026-11-30T15:00:00.000Z", next_attempt_at: null,
    status: "failed", attempts: 1, last_attempt_at: "2026-11-30T15:00:00.000Z", provider_subscription_id: null, last_error: "rechazada", updated_at: "2026-11-30T15:00:00.000Z",
  });

  it("muro después de un rechazo («Guardar tarjeta y pagar»): sin consentimiento no se cobra ni se guarda la tarjeta", async () => {
    const f = setup(); failed(f);
    await expect(guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "entreno", billing: "mes" }, D9)).rejects.toThrow(tb.CONSENT_MISSING);
    expect(onvo.createChargedSubscription).not.toHaveBeenCalled();
    expect(f.tables.payment_methods).toEqual([]);
    expect(f.tables.billing_consents).toEqual([]);
  });

  it("muro después de un rechazo: con consentimiento guarda la fila con el cobro de hoy y cobra", async () => {
    const f = setup(); failed(f);
    onvo.createChargedSubscription.mockResolvedValue({ id: "sub_hoy", status: "active" });
    const r = await guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes", false) }, D9);
    expect(r.outcome).toBe("enviado");
    expect(onvo.createChargedSubscription).toHaveBeenCalledOnce();
    expect(f.tables.billing_consents).toHaveLength(1);
    expect(f.tables.billing_consents[0]).toMatchObject({ user_id: U, accepted_at: D9.toISOString(), first_charge_at: D9.toISOString(), first_amount_minor: 999, full_amount_minor: 999, processor: "onvo" });
  });

  it("prueba terminada sin cobro (cobro inmediato al crear): la fila queda antes de cobrar, al precio normal", async () => {
    const f = setup();
    onvo.createChargedSubscription.mockResolvedValue({ id: "sub_ya", status: "active" });
    // La pantalla mostraba el 50 %, pero ya no le toca: 409 con el monto real y nada cobrado.
    await expect(guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes") }, D9)).rejects.toMatchObject({ status: 409, terms: { promo: false, firstMinor: 999 } });
    expect(onvo.createChargedSubscription).not.toHaveBeenCalled();
    expect(f.tables.payment_methods).toEqual([]);
    const r = await guardarTarjeta(viewer, { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes", false) }, D9);
    expect(r.outcome).toBe("enviado");
    expect(f.tables.billing_consents[0]).toMatchObject({ first_amount_minor: 999, first_charge_at: f.tables.trial_charges[0].charge_at });
    expect(Date.parse(String(f.tables.billing_consents[0].first_charge_at))).toBeLessThanOrEqual(D9.getTime());
  });
});

afterEach(() => { vi.useRealTimers(); });
