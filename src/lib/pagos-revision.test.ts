// Revisión de pagos (24 oct 2026): doble cobro en renovaciones, compra directa y cobro programado a la vez, cobros sin confirmar, promoción una vez por tarjeta.
import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { approved, NO_ANSWER, paidIntent } from "./stripe-fixture";
import { guardarTarjeta } from "./card-fixture";
import { accept } from "./consent-fixture";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeDb } from "./fake-db";
import { idemKeyFor, type TrialChargeRow } from "./trial";
// #357: desde el 1 dic 2026 nadie tiene prueba gratis (payNowFor). Estas pruebas cubren las reglas de antes: reloj del 29 nov.
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-29T12:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

const state: { db: SupabaseClient | null } = { db: null };
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => state.db }));
const stripe = vi.hoisted(() => ({ chargeSavedCard: vi.fn(), findIntentByOrder: vi.fn(), detachPaymentMethod: vi.fn() }));
vi.mock("@/lib/stripe", async (orig) => ({ ...(await orig<typeof import("./stripe")>()), ...stripe, isStripeConfigured: () => true }));
const mail = vi.hoisted(() => ({
  notifyInApp: vi.fn(async () => true), sendChargeCanceled: vi.fn(async () => ({ ok: true })), sendChargeReminder: vi.fn(async () => ({ ok: true })),
  sendPaymentFailed: vi.fn(async () => ({ ok: true })), sendTrialStarted: vi.fn(async () => ({ ok: true })), sendPaymentReceipt: vi.fn(async () => ({ ok: true })),
  sendSubscriptionCanceled: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/email", () => mail);
vi.mock("@/lib/push", () => ({ sendPush: vi.fn(async () => 1) }));
const mon = vi.hoisted(() => ({ recordServerError: vi.fn() }));
vi.mock("@/lib/monitor/server", () => mon);

const tb = await import("./trial-billing");
const sb = await import("./stripe-billing");

const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const T0 = new Date("2026-12-10T15:00:00.000Z");
const iso = (d: Date) => d.toISOString();
const plusH = (d: Date, h: number) => new Date(d.getTime() + h * 3600_000);
const viewer = (id: string) => ({ demo: false, id, email: `${id.slice(0, 4)}@prueba.test`, name: "Ana", role: "free" as const, plan: "free", onboarded: true, tz: "America/Costa_Rica", country: "CO" });

function setup(extra: Record<string, Record<string, unknown>[]> = {}) {
  const f = fakeDb({
    profiles: [{ id: U, created_at: "2026-11-20T12:00:00.000Z", plan: "completo" }, { id: OTHER, created_at: "2026-11-20T12:00:00.000Z", plan: "free" }],
    users: [{ id: U, email: "u@prueba.test" }, { id: OTHER, email: "o@prueba.test" }],
    billing_customers: [{ user_id: U, provider_customer_id: "cus_u" }, { user_id: OTHER, provider_customer_id: "cus_o" }],
    subscriptions: [], trial_charges: [], payment_methods: [], payment_events: [], notification_prefs: [], push_subscriptions: [], comp_grants: [], card_fingerprints: [], billing_consents: [],
    ...extra,
  }, { trial_charges: ["user_id", "idem_key"], payment_methods: ["provider_payment_method_id"], payment_events: ["event_key"] });
  state.db = f.db;
  return f;
}

/** Plan que vence en T0 (mensual, Entreno + Nutrición). */
function paidSub(f: ReturnType<typeof setup>, over: Record<string, unknown> = {}) {
  const r = { id: 7, user_id: U, provider: "stripe", provider_customer_id: "cus_u", provider_subscription_id: "str:bbf-abc-1", status: "active", plan: "completo", billing: "mes", cancel_at_period_end: false, canceled_at: null, current_period_start: "2026-11-10T15:00:00.000Z", current_period_end: iso(T0), renewal_attempts: 0, next_renewal_attempt_at: null, last_renewal_error: null, created_at: "2026-11-10T15:00:00.000Z", ...over };
  f.tables.subscriptions.push(r);
  f.tables.payment_methods.push({ user_id: U, provider: "stripe", provider_customer_id: "cus_u", provider_payment_method_id: "pm_u", status: "active" });
  return r;
}
const sub = (f: ReturnType<typeof setup>, id = 7) => f.tables.subscriptions.find((s) => s.id === id)!;

beforeEach(() => {
  for (const m of [...Object.values(stripe), ...Object.values(mail), mon.recordServerError]) m.mockReset();
  for (const m of Object.values(mail)) m.mockResolvedValue({ ok: true } as never);
  mail.notifyInApp.mockResolvedValue(true as never);
  stripe.detachPaymentMethod.mockResolvedValue(null);
  stripe.chargeSavedCard.mockImplementation(approved);
});

describe("1. renovaciones: nunca dos cobros", () => {
  it("la marca 'por confirmar' queda en el MISMO reclamo, antes de cobrar", async () => {
    const f = setup();
    paidSub(f);
    stripe.chargeSavedCard.mockImplementation(async (i) => {
      // En el momento del cobro, la fila ya tiene la marca: si el proceso muere aquí, la próxima corrida solo consulta.
      expect(String(sub(f).last_renewal_error)).toMatch(/^por confirmar:bbr-7-/);
      return approved(i);
    });
    await sb.sweepStripeRenewals(T0);
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
    expect(sub(f)).toMatchObject({ status: "active", last_renewal_error: null, renewal_attempts: 0 });
  });
  it("si la activación falla después de cobrar, la próxima corrida consulta la orden y activa, sin volver a cobrar", async () => {
    const f = setup();
    paidSub(f);
    stripe.chargeSavedCard.mockImplementation(approved);
    // La base falla al registrar el cobro aprobado (p. ej. un corte): la renovación queda a medias.
    const origFrom = f.db.from.bind(f.db);
    let broken = true;
    (f.db as unknown as { from: (t: string) => unknown }).from = (t: string) => { if (t === "payment_events" && broken) throw new Error("corte"); return origFrom(t); };
    const s1 = await sb.sweepStripeRenewals(T0);
    expect(s1?.errors).toBe(1);
    expect(String(sub(f).last_renewal_error)).toMatch(/^por confirmar:/);
    broken = false;
    stripe.findIntentByOrder.mockResolvedValue(paidIntent(1499));
    await sb.sweepStripeRenewals(plusH(T0, 1));
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
    expect(stripe.findIntentByOrder).toHaveBeenCalledOnce();
    expect(sub(f)).toMatchObject({ status: "active", last_renewal_error: null });
    expect(Date.parse(String(sub(f).current_period_end))).toBeGreaterThan(T0.getTime());
  });
  it("sin respuesta: espera y consulta; más de un día sin respuesta pasa a revisión (alerta y app_errors), nunca cobra de nuevo", async () => {
    const f = setup();
    paidSub(f);
    stripe.chargeSavedCard.mockResolvedValue(NO_ANSWER);
    await sb.sweepStripeRenewals(T0);
    expect(String(sub(f).last_renewal_error)).toMatch(/^por confirmar:/);
    stripe.findIntentByOrder.mockRejectedValue(new Error("red"));
    await sb.sweepStripeRenewals(plusH(T0, 25));
    expect(String(sub(f).last_renewal_error)).toMatch(/^revisar:bbr-7-/);
    expect(mon.recordServerError).toHaveBeenCalledWith("pagos/renovacion-por-confirmar", "renewal_review");
    await sb.sweepStripeRenewals(plusH(T0, 32));
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
  });
  it("sin tiempo suficiente en la función no empieza un cobro nuevo", async () => {
    const f = setup();
    paidSub(f);
    await sb.sweepStripeRenewals(T0, { chargeBy: Date.now() - 1 });
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(sub(f)).toMatchObject({ renewal_attempts: 0, last_renewal_error: null });
  });
  it("9. si cancela entre la lectura y el reclamo, no se cobra", async () => {
    const f = setup();
    const r = paidSub(f);
    stripe.chargeSavedCard.mockImplementation(approved);
    // La lectura del barrido ya la vio; justo antes del reclamo, la persona cancela.
    const origFrom = f.db.from.bind(f.db);
    let reads = 0;
    (f.db as unknown as { from: (t: string) => unknown }).from = (t: string) => {
      const q = origFrom(t) as unknown as { select: (...a: unknown[]) => unknown };
      if (t === "subscriptions" && ++reads === 3) r.cancel_at_period_end = true;
      return q;
    };
    await sb.sweepStripeRenewals(T0);
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
  });
  it("10. un cobro por confirmar se sigue consultando aunque la persona cancele después", async () => {
    const f = setup();
    paidSub(f, { cancel_at_period_end: true, last_renewal_error: "por confirmar:bbr-7-20261210-1", renewal_attempts: 1, next_renewal_attempt_at: iso(T0) });
    stripe.findIntentByOrder.mockResolvedValue(paidIntent(1499));
    await sb.sweepStripeRenewals(plusH(T0, 1));
    expect(stripe.findIntentByOrder).toHaveBeenCalledWith("cus_u", "bbr-7-20261210-1");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    // Cobrado antes de cancelar: tiene su periodo, y se cierra al final (sigue cancelado al final del periodo).
    expect(sub(f)).toMatchObject({ status: "active", cancel_at_period_end: true, last_renewal_error: null });
  });
});


describe("5 y 6. compra directa y cobro programado", () => {
  it("con una compra directa en curso, el cobro de la tarjeta guardada se aplaza (sin doble cobro)", async () => {
    const f = setup({ subscriptions: [{ id: 20, user_id: OTHER, provider: "stripe", provider_subscription_id: "str:bbs-abc", status: "incomplete", plan: "entreno", billing: "mes", created_at: iso(plusH(T0, -0.5)) }] });
    f.tables.payment_methods.push({ user_id: OTHER, provider: "stripe", provider_customer_id: "cus_o", provider_payment_method_id: "pm_o_1", status: "active" });
    f.tables.trial_charges.push({ id: 3, user_id: OTHER, idem_key: idemKeyFor(OTHER), kind: "prueba", plan: "entreno", billing: "mes", amount_minor: 999, promo: null, trial_started_at: "2026-11-20T12:00:00.000Z", trial_ends_at: "2026-11-27T12:00:00.000Z", charge_at: "2026-11-27T12:00:00.000Z", next_attempt_at: "2026-11-27T12:00:00.000Z", status: "scheduled", attempts: 0, last_attempt_at: null, provider_subscription_id: null, last_error: null, updated_at: "2026-11-20T12:00:00.000Z" });
    const r = await tb.attemptCharge(f.db, f.tables.trial_charges[0] as unknown as TrialChargeRow, T0);
    expect(r).toBe("aplazado");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(f.tables.trial_charges[0]).toMatchObject({ status: "scheduled", attempts: 0, next_attempt_at: iso(plusH(T0, 1.5)) });
  });
});

describe("7. cobro sin confirmar más de un día: revisión y deja de bloquear", () => {
  it("pasa a revisión (alerta y app_errors); la persona puede pagar y guardar otra tarjeta sin que se cobre sola", async () => {
    const f = setup();
    f.tables.payment_methods.push({ user_id: OTHER, provider: "stripe", provider_customer_id: "cus_o", provider_payment_method_id: "pm_o_2", status: "active" });
    f.tables.trial_charges.push({ id: 4, user_id: OTHER, idem_key: idemKeyFor(OTHER), kind: "prueba", plan: "entreno", billing: "mes", amount_minor: 999, promo: null, trial_started_at: "2026-11-20T12:00:00.000Z", trial_ends_at: "2026-11-27T12:00:00.000Z", charge_at: "2026-11-27T12:00:00.000Z", next_attempt_at: "2026-11-27T12:00:00.000Z", status: "unknown", attempts: 1, last_attempt_at: iso(plusH(T0, -30)), provider_subscription_id: "str:bbf-q-1", last_error: "sin respuesta", updated_at: iso(plusH(T0, -30)) });
    stripe.findIntentByOrder.mockRejectedValue(new Error("red"));
    await tb.sweepTrialCharges(T0);
    expect(String(f.tables.trial_charges[0].last_error)).toMatch(/^revisar:/);
    expect(mon.recordServerError).toHaveBeenCalledWith("pagos/cobro-por-confirmar", "charge_review");
    // Ya no bloquea: puede guardar otra tarjeta, y guardarla no cobra sola.
    const out = await guardarTarjeta(viewer(OTHER), { paymentMethodId: "pm_nueva", plan: "entreno", billing: "mes" }, T0);
    expect(out.outcome).toBe("sin_cambio");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(f.tables.trial_charges[0].status).toBe("unknown");
  });
});

describe("8. promoción una vez por tarjeta", () => {
  it("la misma tarjeta en una cuenta nueva no vuelve a ganar el 50 %", async () => {
    const f = setup({ profiles: [{ id: U, created_at: "2026-12-08T12:00:00.000Z", plan: "free" }, { id: OTHER, created_at: "2026-12-09T12:00:00.000Z", plan: "free" }] });
    await guardarTarjeta(viewer(U), { paymentMethodId: "pm_a", plan: "entreno", billing: "mes", consent: accept("entreno", "mes") }, T0);
    expect(f.tables.trial_charges.find((t) => t.user_id === U)).toMatchObject({ promo: "primer_mes_50", amount_minor: 499 });
    // #329: la pantalla le mostró $4.99 (con el 50 %): 409 con el monto real y nada guardado, ni tarjeta ni consentimiento.
    const err = await guardarTarjeta(viewer(OTHER), { paymentMethodId: "pm_b", plan: "entreno", billing: "mes", consent: accept("entreno", "mes") }, T0).catch((e) => e);
    expect(err).toBeInstanceOf(tb.ConsentMismatch);
    expect(err).toMatchObject({ status: 409, terms: { promo: false, firstMinor: 999, fullMinor: 999 } });
    expect(err.message).toContain("$9.99");
    expect(f.tables.trial_charges.filter((t) => t.user_id === OTHER)).toEqual([]);
    expect(f.tables.payment_methods.filter((t) => t.user_id === OTHER)).toEqual([]);
    expect(f.tables.billing_consents.filter((t) => t.user_id === OTHER)).toEqual([]);
    // Con el texto corregido ($9.99) vuelve a tocar el botón: se guarda lo que vio.
    await guardarTarjeta(viewer(OTHER), { paymentMethodId: "pm_b", plan: "entreno", billing: "mes", consent: accept("entreno", "mes", false) }, T0);
    expect(f.tables.trial_charges.find((t) => t.user_id === OTHER)).toMatchObject({ promo: null, amount_minor: 999 });
    expect(f.tables.billing_consents.find((t) => t.user_id === OTHER)).toMatchObject({ first_amount_minor: 999, full_amount_minor: 999 });
    expect(f.tables.card_fingerprints).toHaveLength(2);
  });
});

