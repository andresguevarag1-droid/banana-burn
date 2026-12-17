import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { approved, DECLINED, NO_ANSWER, paidIntent } from "./stripe-fixture";
import { guardarTarjeta } from "./card-fixture";
import { accept } from "./consent-fixture";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeDb } from "./fake-db";
import { DAY_MS, idemKeyFor, scheduleFor, type TrialChargeRow } from "./trial";

// ── Dobles: base en memoria, Stripe, correo y push. ──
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

const tb = await import("./trial-billing");

const BETA = "2026-11-01T06:00:00.000Z";
const GRACE = "2026-11-08T06:00:00.000Z";
const NEW_USER = "11111111-1111-4111-8111-111111111111";
const OLD_USER = "22222222-2222-4222-8222-222222222222";
const T0 = new Date("2026-11-10T15:00:00.000Z");
const plus = (d: Date, days: number) => new Date(d.getTime() + days * DAY_MS);
const viewer = (id: string) => ({ demo: false, id, email: `${id.slice(0, 4)}@prueba.test`, name: "Ana", role: "free" as const, plan: "free", onboarded: true, tz: "America/Costa_Rica", country: "CR" });

function setup(extra: Record<string, Record<string, unknown>[]> = {}) {
  const f = fakeDb({
    profiles: [{ id: NEW_USER, created_at: "2026-11-09T12:00:00.000Z", plan: "free" }, { id: OLD_USER, created_at: "2026-10-01T12:00:00.000Z", plan: "free" }],
    billing_customers: [{ user_id: NEW_USER, provider_customer_id: "cus_new" }, { user_id: OLD_USER, provider_customer_id: "cus_old" }],
    subscriptions: [], trial_charges: [], payment_methods: [], payment_events: [], notification_prefs: [], push_subscriptions: [],
    ...extra,
  }, { trial_charges: ["user_id", "idem_key"], payment_methods: ["provider_payment_method_id"] });
  state.db = f.db;
  return f;
}

/** Fila programada y tarjeta guardada, como las deja saveCard(). */
function scheduled(f: ReturnType<typeof setup>, over: Partial<TrialChargeRow> = {}) {
  const s = scheduleFor("prueba", T0, BETA);
  f.tables.payment_methods.push({ user_id: NEW_USER, provider: "stripe", provider_customer_id: "cus_new", provider_payment_method_id: "pm_1", brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030, status: "active" });
  const r = { id: 1, user_id: NEW_USER, idem_key: idemKeyFor(NEW_USER), kind: "prueba", plan: "completo", billing: "mes", amount_minor: 1499, trial_started_at: s.trialStartedAt, trial_ends_at: s.trialEndsAt, charge_at: s.chargeAt, next_attempt_at: s.chargeAt, status: "scheduled", attempts: 0, last_attempt_at: null, provider_subscription_id: null, last_error: null, reminder_sent_at: null, failure_notified_attempt: null, canceled_at: null, created_at: s.trialStartedAt, updated_at: s.trialStartedAt, ...over };
  f.tables.trial_charges.push(r);
  return r as TrialChargeRow;
}
const charge = (f: ReturnType<typeof setup>) => f.tables.trial_charges[0] as unknown as TrialChargeRow;

beforeEach(() => {
  // Reloj fijo: las reglas que leen la fecha de hoy (planes vigentes, promo) no dependen del día en que corre CI.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  for (const m of [...Object.values(stripe), ...Object.values(mail)]) m.mockReset();
  for (const m of Object.values(mail)) m.mockResolvedValue({ ok: true } as never);
  mail.notifyInApp.mockResolvedValue(true as never);
  stripe.detachPaymentMethod.mockResolvedValue(null);
  stripe.chargeSavedCard.mockImplementation(approved);
});

describe("guardar la tarjeta", () => {
  it("cuenta nueva: guarda marca y últimos 4 y programa el cobro al final de SU prueba (alta + 7 días), sin cobrar hoy", async () => {
    const f = setup();
    const r = await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_1", plan: "completo", billing: "anual", consent: accept("completo", "anual") }, T0);
    expect(r.outcome).toBe("programado");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(f.tables.payment_methods[0]).toMatchObject({ brand: "visa", last4: "4242", status: "active", provider_payment_method_id: "pm_1" });
    // Alta el 9 de noviembre a las 12:00: la prueba (y el cobro) terminan el 16 a la misma hora, aunque guarde la tarjeta el 10.
    expect(charge(f)).toMatchObject({ kind: "prueba", status: "scheduled", plan: "completo", billing: "anual", amount_minor: 8999, promo: "primer_mes_50", trial_started_at: "2026-11-09T12:00:00.000Z", charge_at: "2026-11-16T12:00:00.000Z" });
    expect(r.charge).toMatchObject({ promo: false, amount: 89.99 });
    expect(mail.sendTrialStarted).toHaveBeenCalledOnce();
  });
  it("0043: plan mensual con la tarjeta lista antes del primer cobro: 50 % del primer mes; cambiar a anual lo quita, volver a mensual lo devuelve", async () => {
    const f = setup();
    const r = await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_1", plan: "completo", billing: "mes", consent: accept("completo", "mes") }, T0);
    expect(charge(f)).toMatchObject({ amount_minor: 749, promo: "primer_mes_50" });
    expect(r.charge).toMatchObject({ promo: true, amount: 7.49, fullAmount: 14.99 });
    expect((mail.sendTrialStarted.mock.calls as unknown[][])[0][0]).toMatchObject({ amount: 7.49, promo: true });
    await tb.changeTrialPlan(viewer(NEW_USER), "completo", "anual", T0);
    expect(charge(f)).toMatchObject({ amount_minor: 8999 });
    await tb.changeTrialPlan(viewer(NEW_USER), "entreno", "mes", T0);
    expect(charge(f)).toMatchObject({ amount_minor: 499 });
  });
  it("0043: quien ya pagó un plan antes no gana el 50 %", async () => {
    const f = setup({ subscriptions: [{ id: 3, user_id: NEW_USER, status: "canceled", plan: "entreno", current_period_start: "2026-09-01T00:00:00Z", current_period_end: "2026-10-01T00:00:00Z", cancel_at_period_end: false }] });
    await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes", false) }, T0);
    expect(charge(f)).toMatchObject({ amount_minor: 999, promo: null });
  });
  it("0045: cuenta de la beta antes del 1 de noviembre: se cobra el 8 de noviembre (00:00 Costa Rica), con el 50 %", async () => {
    const f = setup();
    await guardarTarjeta(viewer(OLD_USER), { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes") }, new Date("2026-10-25T12:00:00Z"));
    expect(charge(f)).toMatchObject({ kind: "beta", charge_at: GRACE, trial_ends_at: GRACE, next_attempt_at: GRACE, promo: "primer_mes_50", amount_minor: 499 });
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
  });
  it("0045: cuenta de la beta que guarda la tarjeta entre el 1 y el 7 de noviembre: también se cobra el 8, nunca antes", async () => {
    const f = setup();
    const r = await guardarTarjeta(viewer(OLD_USER), { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes") }, new Date("2026-11-03T12:00:00Z"));
    expect(r.outcome).toBe("programado");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(charge(f)).toMatchObject({ kind: "beta", charge_at: GRACE, promo: "primer_mes_50", amount_minor: 499 });
  });
  it("0045: una fila de la beta que ya tocaba antes del 8 (p. ej. movida por el mes de tester) no se cobra: pasa al 8", async () => {
    const f = setup();
    f.tables.payment_methods.push({ user_id: OLD_USER, provider: "stripe", provider_customer_id: "cus_old", provider_payment_method_id: "pm_9", status: "active" });
    f.tables.trial_charges.push({ id: 5, user_id: OLD_USER, idem_key: idemKeyFor(OLD_USER), kind: "beta", plan: "entreno", billing: "mes", amount_minor: 499, promo: "primer_mes_50", trial_started_at: "2026-10-25T12:00:00.000Z", trial_ends_at: "2026-11-03T00:00:00.000Z", charge_at: "2026-11-03T00:00:00.000Z", next_attempt_at: "2026-11-03T00:00:00.000Z", status: "scheduled", attempts: 0, last_attempt_at: null, provider_subscription_id: null, last_error: null, updated_at: "2026-10-25T12:00:00.000Z" });
    const row = f.tables.trial_charges[0] as unknown as TrialChargeRow;
    expect(await tb.attemptCharge(f.db, row, new Date("2026-11-04T00:00:00Z"))).toBe("aplazado");
    expect(f.tables.trial_charges[0]).toMatchObject({ status: "scheduled", next_attempt_at: GRACE, attempts: 0 });
  });
  it("cuenta de la beta desde el 8 de noviembre: se cobra en ese momento", async () => {
    const f = setup();
    stripe.chargeSavedCard.mockImplementation(approved);
    const r = await guardarTarjeta(viewer(OLD_USER), { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes", false) }, new Date("2026-11-09T12:00:00Z"));
    expect(r.outcome).toBe("enviado");
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
    expect(stripe.chargeSavedCard.mock.calls[0][0]).toMatchObject({ customerId: "cus_old", paymentMethodId: "pm_1", amountMinor: 999 });
    expect(charge(f)).toMatchObject({ kind: "inmediato", status: "succeeded", attempts: 1, promo: null, amount_minor: 999 });
    expect(f.tables.subscriptions[0]).toMatchObject({ provider: "stripe", status: "active", plan: "entreno", billing: "mes" });
    expect(f.tables.profiles.find((p) => p.id === OLD_USER)!.plan).toBe("entreno");
  });
  it("con un plan pagado vigente no se programa nada", async () => {
    setup({ subscriptions: [{ id: 9, user_id: NEW_USER, status: "active", plan: "entreno", current_period_end: plus(T0, 20).toISOString(), cancel_at_period_end: false }] });
    await expect(guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes") }, T0)).rejects.toThrow(/Ya tienes un plan/);
  });
});

describe("el cobro del día 7 es idempotente", () => {
  it("no cobra antes del día 7", async () => {
    const f = setup(); const r = scheduled(f);
    expect(await tb.attemptCharge(f.db, r, plus(T0, 6.99))).toBe("omitido");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
  });
  it("dos procesos a la vez (cron y visita a la app): un solo cobro", async () => {
    const f = setup(); const r = scheduled(f);
    stripe.chargeSavedCard.mockImplementation(async (i) => { await new Promise((x) => setTimeout(x, 5)); return approved(i); });
    const now = plus(T0, 7);
    const [a, b] = await Promise.all([tb.attemptCharge(f.db, r, now), tb.attemptCharge(f.db, r, now)]);
    expect([a, b].sort()).toEqual(["enviado", "omitido"]);
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
    expect(charge(f)).toMatchObject({ status: "succeeded", attempts: 1 });
  });
  it("el barrido del cron repetido no vuelve a cobrar", async () => {
    const f = setup(); scheduled(f);
    stripe.chargeSavedCard.mockImplementation(approved);
    const now = plus(T0, 7.1);
    await tb.sweepTrialCharges(now);
    await tb.sweepTrialCharges(now);
    await tb.runDueForUser(NEW_USER, now);
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
  });
  it("8 de noviembre: el cron de cobros con 4 a la vez cobra cada cuenta una sola vez, aunque corran dos barridos juntos", async () => {
    const f = setup(); scheduled(f);
    f.tables.payment_methods.push({ user_id: OLD_USER, provider: "stripe", provider_customer_id: "cus_old", provider_payment_method_id: "pm_2", brand: "visa", last4: "1111", exp_month: 12, exp_year: 2030, status: "active" });
    f.tables.trial_charges.push({ ...(f.tables.trial_charges[0] as Record<string, unknown>), id: 2, user_id: OLD_USER, idem_key: idemKeyFor(OLD_USER) });
    stripe.chargeSavedCard.mockImplementation(async (i) => { await new Promise((x) => setTimeout(x, 5)); return approved(i); });
    const now = plus(T0, 7.1);
    const [a, b] = await Promise.all([tb.sweepTrialCharges(now, { concurrency: 4, skipReminders: true }), tb.sweepTrialCharges(now, { concurrency: 4, skipReminders: true })]);
    expect(stripe.chargeSavedCard).toHaveBeenCalledTimes(2);
    expect(a.sent + b.sent).toBe(2);
    expect(f.tables.trial_charges.map((r) => (r as unknown as TrialChargeRow).status)).toEqual(["succeeded", "succeeded"]);
  });
  it("si ya pagó por otro lado, no cobra (reemplazado)", async () => {
    const f = setup({ subscriptions: [{ id: 9, user_id: NEW_USER, status: "active", plan: "completo", current_period_end: plus(T0, 30).toISOString(), cancel_at_period_end: false }] });
    const r = scheduled(f);
    expect(await tb.attemptCharge(f.db, r, plus(T0, 7))).toBe("reemplazado");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(charge(f).status).toBe("superseded");
  });
  it("si paga otro plan antes del día 7, el cobro programado se reemplaza", async () => {
    const f = setup(); scheduled(f);
    await tb.trialOnActivated(f.db, { user_id: NEW_USER, provider_subscription_id: "sub_checkout" });
    expect(charge(f).status).toBe("superseded");
  });
});

describe("rechazo del día 7 y reintento del día 8", () => {
  it("#328: rechazo: reintento al día siguiente y a los 3 días; al tercer rechazo, sin más intentos", async () => {
    const f = setup(); const r = scheduled(f);
    stripe.chargeSavedCard.mockResolvedValue(DECLINED);
    const d7 = plus(T0, 7); // 17 nov, 09:00 en Costa Rica
    expect(await tb.attemptCharge(f.db, r, d7)).toBe("rechazado");
    expect(charge(f)).toMatchObject({ status: "retry_scheduled", attempts: 1, next_attempt_at: "2026-11-18T06:00:00.000Z" });
    expect(mail.sendPaymentFailed).toHaveBeenCalledOnce();
    // Gracia: el primer rechazo no pausa el acceso.
    expect((mail.sendPaymentFailed.mock.calls as unknown as [Record<string, unknown>][])[0][0]).toMatchObject({ paused: false, attempt: 1, retryDate: "2026-11-18T06:00:00.000Z", updateUrl: "/app/suscripcion#tarjeta" });
    // Antes del día siguiente no reintenta.
    expect(await tb.attemptCharge(f.db, charge(f), plus(d7, 0.5))).toBe("omitido");
    // Día +1: segundo intento, falla y pausa.
    expect(await tb.attemptCharge(f.db, charge(f), new Date("2026-11-18T06:20:00.000Z"))).toBe("rechazado");
    expect(charge(f)).toMatchObject({ status: "retry_scheduled", attempts: 2, next_attempt_at: "2026-11-20T06:00:00.000Z" });
    expect((mail.sendPaymentFailed.mock.calls as unknown as [Record<string, unknown>][])[1][0]).toMatchObject({ paused: true, attempt: 2, retryDate: "2026-11-20T06:00:00.000Z" });
    // Día +3: tercer y último intento.
    expect(await tb.attemptCharge(f.db, charge(f), new Date("2026-11-20T06:20:00.000Z"))).toBe("rechazado");
    expect(charge(f)).toMatchObject({ status: "failed", attempts: 3, next_attempt_at: null });
    expect((mail.sendPaymentFailed.mock.calls as unknown as [Record<string, unknown>][])[2][0]).toMatchObject({ paused: true, attempt: 3, retryDate: null });
    expect(await tb.attemptCharge(f.db, charge(f), plus(d7, 8))).toBe("omitido");
    expect(stripe.chargeSavedCard).toHaveBeenCalledTimes(3);
  });
  it("tarjeta nueva después del rechazo: cobra en ese momento", async () => {
    const f = setup(); scheduled(f, { status: "retry_scheduled", attempts: 1, next_attempt_at: plus(T0, 8).toISOString() });
    stripe.chargeSavedCard.mockImplementation(approved);
    const r = await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_2", plan: "completo", billing: "mes", consent: accept("completo", "mes", false) }, plus(T0, 7.3));
    expect(r.outcome).toBe("enviado");
    expect(stripe.detachPaymentMethod).toHaveBeenCalledWith("pm_1");
    expect(stripe.chargeSavedCard.mock.calls[0][0]).toMatchObject({ paymentMethodId: "pm_2" });
  });
});

describe("respuesta perdida de Stripe: nunca se cobra dos veces", () => {
  it("tiempo agotado: queda por confirmar y no se reintenta a ciegas", async () => {
    const f = setup(); const r = scheduled(f);
    stripe.chargeSavedCard.mockResolvedValue(NO_ANSWER);
    expect(await tb.attemptCharge(f.db, r, plus(T0, 7))).toBe("por_confirmar");
    expect(charge(f).status).toBe("unknown");
    expect(await tb.attemptCharge(f.db, charge(f), plus(T0, 7.1))).toBe("omitido");
  });
  it("la reconciliación encuentra el cobro por su orden y activa el plan, sin volver a cobrar", async () => {
    const f = setup(); const r = scheduled(f);
    stripe.chargeSavedCard.mockResolvedValue(NO_ANSWER);
    await tb.attemptCharge(f.db, r, plus(T0, 7));
    const order = stripe.chargeSavedCard.mock.calls[0][0].order as string;
    stripe.findIntentByOrder.mockResolvedValue(paidIntent(1499, order));
    await tb.sweepTrialCharges(plus(T0, 7.01));
    expect(stripe.findIntentByOrder).toHaveBeenCalledWith("cus_new", order);
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
    expect(charge(f).status).toBe("succeeded");
    expect(f.tables.profiles.find((p) => p.id === NEW_USER)!.plan).toBe("completo");
  });
  it("Stripe no tiene nada de este intento después de 30 min: se reprograma (y se cobra una vez)", async () => {
    const f = setup(); scheduled(f, { status: "unknown", attempts: 1, last_attempt_at: plus(T0, 7).toISOString() });
    stripe.findIntentByOrder.mockResolvedValue(null);
    stripe.chargeSavedCard.mockImplementation(approved);
    await tb.sweepTrialCharges(new Date(plus(T0, 7).getTime() + 31 * 60_000));
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
    expect(charge(f)).toMatchObject({ status: "succeeded", attempts: 1 });
  });
  it("si Stripe no responde la consulta, sigue por confirmar y no se cobra", async () => {
    const f = setup(); scheduled(f, { status: "unknown", attempts: 1, last_attempt_at: plus(T0, 7).toISOString() });
    stripe.findIntentByOrder.mockRejectedValue(new Error("red"));
    await tb.sweepTrialCharges(plus(T0, 8));
    expect(charge(f).status).toBe("unknown");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
  });
  it("una tarjeta de antes de Stripe no se puede cobrar: cuenta como sin tarjeta", async () => {
    const f = setup(); const r = scheduled(f);
    f.tables.payment_methods[0].provider = "otro";
    expect(await tb.attemptCharge(f.db, r, plus(T0, 7))).toBe("sin_tarjeta");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    await expect(tb.resumeTrial(viewer(NEW_USER), plus(T0, 4))).rejects.toThrow();
  });
});

describe("cancelar antes del día 7", () => {
  it("no se cobra, el acceso sigue hasta el fin de la prueba y la tarjeta se desconecta en Stripe", async () => {
    const f = setup(); scheduled(f);
    const r = await tb.cancelTrial(viewer(NEW_USER), false, plus(T0, 3));
    expect(r).toEqual({ accessUntil: plus(T0, 7).toISOString(), cardKept: false });
    expect(stripe.detachPaymentMethod).toHaveBeenCalledWith("pm_1");
    expect(f.tables.payment_methods[0].status).toBe("disconnected");
    expect(charge(f)).toMatchObject({ status: "canceled", next_attempt_at: null });
    expect(await tb.attemptCharge(f.db, charge(f), plus(T0, 7))).toBe("omitido");
    await tb.sweepTrialCharges(plus(T0, 7.5));
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(mail.sendChargeCanceled).toHaveBeenCalledOnce();
  });
  it("puede conservar la tarjeta y volver a su plan antes del día 7", async () => {
    const f = setup(); scheduled(f);
    expect(await tb.cancelTrial(viewer(NEW_USER), true, plus(T0, 3))).toMatchObject({ cardKept: true });
    expect(stripe.detachPaymentMethod).not.toHaveBeenCalled();
    const v = await tb.resumeTrial(viewer(NEW_USER), plus(T0, 4));
    expect(v).toMatchObject({ phase: "programado", chargeAt: plus(T0, 7).toISOString() });
  });
  it("con el cobro en curso no se puede cancelar", async () => {
    const f = setup(); scheduled(f, { status: "pending", attempts: 1 });
    await expect(tb.cancelTrial(viewer(NEW_USER), false, plus(T0, 7))).rejects.toThrow(/procesando/);
  });
});

describe("aviso del día 5", () => {
  it("se manda una sola vez, por correo, campanita y push", async () => {
    const f = setup(); scheduled(f);
    await tb.sweepTrialCharges(plus(T0, 5.2));
    await tb.sweepTrialCharges(plus(T0, 5.4));
    await tb.runDueForUser(NEW_USER, plus(T0, 5.5));
    expect(mail.sendChargeReminder).toHaveBeenCalledOnce();
    expect(mail.notifyInApp).toHaveBeenCalledWith(NEW_USER, expect.objectContaining({ body: "En 2 días se cobra tu plan de $14.99. Puedes cancelar sin costo hasta el día 7." }));
  });
  it("el día 4 todavía no", async () => {
    const f = setup(); scheduled(f);
    await tb.sweepTrialCharges(plus(T0, 4));
    expect(mail.sendChargeReminder).not.toHaveBeenCalled();
  });
});


describe("testers de la beta: nunca se cobra durante el mes de tester (0029)", () => {
  /** Como la base: tester_hold_charge aplaza el cobro al final del mes de tester y devuelve esa fecha. */
  function asTester(f: ReturnType<typeof setup>, until: Date | null) {
    const db = f.db as unknown as { rpc: (fn: string, args: { p_user: string }) => Promise<{ data: unknown; error: null }> };
    db.rpc = async (fn, args) => {
      if (fn !== "tester_hold_charge" || !until || args.p_user !== NEW_USER) return { data: null, error: null };
      const r = f.tables.trial_charges[0] as Record<string, unknown>;
      if (r && r.status === "scheduled" && Date.parse(String(r.charge_at)) < until.getTime()) Object.assign(r, { moved_from: r.moved_from ?? r.charge_at, charge_at: until.toISOString(), next_attempt_at: until.toISOString(), reminder_sent_at: null, tester_hold: true });
      return { data: until.toISOString(), error: null };
    };
  }
  it("el día 7 de un tester no se cobra: se aplaza al final de su mes de tester", async () => {
    const f = setup({ tester_grants: [] }); const r = scheduled(f);
    const until = plus(T0, 25);
    asTester(f, until);
    expect(await tb.attemptCharge(f.db, r, plus(T0, 7))).toBe("aplazado");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(charge(f)).toMatchObject({ status: "scheduled", attempts: 0, charge_at: until.toISOString(), next_attempt_at: until.toISOString(), tester_hold: true });
    await tb.sweepTrialCharges(plus(T0, 7.5));
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
  });
  it("el aviso de 2 días antes no sale para la fecha vieja; sale antes de la nueva y lo dice", async () => {
    const f = setup({ tester_grants: [] }); scheduled(f);
    const until = plus(T0, 25);
    asTester(f, until);
    await tb.sweepTrialCharges(plus(T0, 5.2));
    expect(mail.sendChargeReminder).not.toHaveBeenCalled();
    await tb.sweepTrialCharges(plus(T0, 23.5));
    expect(mail.sendChargeReminder).toHaveBeenCalledOnce();
    expect(mail.sendChargeReminder).toHaveBeenCalledWith(expect.objectContaining({ moved: "tester", chargeAt: until.toISOString() }));
    expect(mail.notifyInApp).toHaveBeenCalledWith(NEW_USER, expect.objectContaining({ body: expect.stringContaining("Tu mes de tester termina en 2 días") }));
  });
  it("si lo hacen tester justo después de la revisión, se devuelve el intento sin contarlo y no se cobra", async () => {
    const f = setup({ tester_grants: [{ id: 1, user_id: NEW_USER, revoked_at: null, starts_at: plus(T0, 6).toISOString(), expires_at: plus(T0, 36).toISOString() }] });
    const r = scheduled(f);
    asTester(f, null); // la primera revisión no lo ve (carrera)
    expect(await tb.attemptCharge(f.db, r, plus(T0, 7))).toBe("aplazado");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(charge(f)).toMatchObject({ status: "scheduled", attempts: 0 });
  });
  it("sin tester (o sin la migración) cobra como siempre", async () => {
    const f = setup({ tester_grants: [] }); const r = scheduled(f);
    asTester(f, null);
    stripe.chargeSavedCard.mockImplementation(approved);
    expect(await tb.attemptCharge(f.db, r, plus(T0, 7))).toBe("enviado");
  });
});

describe("0043: primer mes con 50 %", () => {
  const half = { promo: "primer_mes_50", amount_minor: 749 } as Partial<TrialChargeRow>;
  it("cobra el monto con descuento y activa un mes", async () => {
    const f = setup(); const r = scheduled(f, half);
    stripe.chargeSavedCard.mockImplementation(approved);
    expect(await tb.attemptCharge(f.db, r, plus(T0, 7))).toBe("enviado");
    expect(stripe.chargeSavedCard.mock.calls[0][0]).toMatchObject({ amountMinor: 749, customerId: "cus_new", paymentMethodId: "pm_1" });
    expect(f.tables.subscriptions[0]).toMatchObject({ status: "active", plan: "completo", billing: "mes" });
    expect(charge(f)).toMatchObject({ status: "succeeded" });
    expect(f.tables.profiles.find((p) => p.id === NEW_USER)!.plan).toBe("completo");
  });
  it("si Stripe cobró menos de lo que dice el servidor, no se activa", async () => {
    const f = setup(); const r = scheduled(f, half);
    stripe.chargeSavedCard.mockImplementation((i) => approved({ ...i, amountMinor: 100 }));
    await tb.attemptCharge(f.db, r, plus(T0, 7));
    expect(f.tables.profiles.find((p) => p.id === NEW_USER)!.plan).toBe("free");
  });
  it("el monto lo calcula el servidor, no el que quedó guardado en la fila", async () => {
    const f = setup(); const r = scheduled(f, { ...half, amount_minor: 1 });
    stripe.chargeSavedCard.mockImplementation(approved);
    await tb.attemptCharge(f.db, r, plus(T0, 7));
    expect(stripe.chargeSavedCard.mock.calls[0][0].amountMinor).toBe(749);
  });
  it("rechazo: reintento al día siguiente", async () => {
    const f = setup(); const r = scheduled(f, half);
    stripe.chargeSavedCard.mockResolvedValue(DECLINED);
    expect(await tb.attemptCharge(f.db, r, plus(T0, 7))).toBe("rechazado");
    expect(charge(f)).toMatchObject({ status: "retry_scheduled" });
  });
});

describe("0066: condominio con tarjeta (Soho Paradisus): gratis hasta el 1 de enero y luego precio normal", () => {
  const UNTIL = "2027-01-01T06:00:00.000Z";
  const soho = { id: 5, code: "soho-paradisus", name: "Soho Paradisus", status: "mes_gratis", free_starts_at: "2026-11-04T00:00:00.000Z", free_ends_at: UNTIL, paid_plan: null, paid_until: null, card_required: true, free_until: UNTIL };
  const withCondo = (c: Record<string, unknown> = soho) => setup({ condos: [c], condo_members: [], comp_grants: [] });

  it("cuenta nueva: el cobro nace programado para el 1 de enero, a precio normal y sin cobrar hoy; queda vinculada con acceso hasta esa fecha", async () => {
    const f = withCondo();
    const r = await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", condo: "soho-paradisus", consent: accept("entreno", "mes", false) }, T0);
    expect(r.outcome).toBe("programado");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(charge(f)).toMatchObject({ status: "scheduled", charge_at: UNTIL, next_attempt_at: UNTIL, moved_from: "2026-11-16T12:00:00.000Z", promo: null, amount_minor: 999 });
    expect(f.tables.comp_grants[0]).toMatchObject({ user_id: NEW_USER, plan: "completo", source: "condominio", expires_at: UNTIL });
    expect(f.tables.condo_members[0]).toMatchObject({ condo_id: 5, user_id: NEW_USER });
    expect((mail.sendTrialStarted.mock.calls as unknown[][])[0][0]).toMatchObject({ amount: 9.99, promo: false, chargeAt: UNTIL });
  });
  it("cuenta vieja cuya prueba ya terminó: tampoco se cobra hoy", async () => {
    const f = withCondo();
    await guardarTarjeta(viewer(OLD_USER), { paymentMethodId: "pm_1", plan: "completo", billing: "mes", condo: "soho-paradisus", consent: accept("completo", "mes", false) }, T0);
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(charge(f)).toMatchObject({ status: "scheduled", charge_at: UNTIL, promo: null, amount_minor: 1499 });
    expect(f.tables.comp_grants).toHaveLength(1);
  });
  it("ya tenía el cobro programado: pasa al 1 de enero y pierde el 50 % (precio normal)", async () => {
    const f = withCondo();
    const original = scheduled(f, { plan: "entreno", amount_minor: 499, promo: "primer_mes_50" } as Partial<TrialChargeRow>).charge_at;
    await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_2", plan: "entreno", billing: "mes", condo: "soho-paradisus", consent: accept("entreno", "mes") }, T0);
    expect(charge(f)).toMatchObject({ status: "scheduled", charge_at: UNTIL, moved_from: original, promo: null, amount_minor: 999, reminder_sent_at: null });
    expect(f.tables.comp_grants[0]).toMatchObject({ expires_at: UNTIL, source: "condominio" });
  });
  it("un condominio sin tarjeta ignora el código: la tarjeta se guarda como siempre (con el 50 %)", async () => {
    const f = withCondo({ ...soho, card_required: false, free_until: null });
    await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", condo: "soho-paradisus", consent: accept("entreno", "mes") }, T0);
    expect(charge(f)).toMatchObject({ charge_at: "2026-11-16T12:00:00.000Z", promo: "primer_mes_50", amount_minor: 499 });
    expect(f.tables.comp_grants).toHaveLength(0);
  });
  it("después del 1 de enero el enlace ya no aplica", async () => {
    const f = withCondo();
    await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", condo: "soho-paradisus", consent: accept("entreno", "mes", false) }, new Date("2027-01-02T12:00:00.000Z"));
    expect(f.tables.comp_grants).toHaveLength(0);
  });

  it("probar primero: entra sin tarjeta por 7 días y, al dejar la tarjeta desde cualquier pantalla, sigue gratis hasta el 1 de enero", async () => {
    const f = withCondo();
    const { joinCondo } = await import("./condos-server");
    expect((await joinCondo(NEW_USER, "soho-paradisus", T0)).kind).toBe("join");
    expect(f.tables.comp_grants[0]).toMatchObject({ source: "condominio", expires_at: plus(T0, 7).toISOString() });
    expect(f.tables.condo_members[0]).toMatchObject({ condo_id: 5, user_id: NEW_USER });
    expect(f.tables.trial_charges).toHaveLength(0);
    // Deja la tarjeta desde Mi plan (sin código): el condominio aplica igual.
    await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_1", plan: "completo", billing: "mes", consent: accept("completo", "mes", false) }, plus(T0, 3));
    expect(charge(f)).toMatchObject({ status: "scheduled", charge_at: UNTIL, promo: null, amount_minor: 1499 });
    expect(f.tables.comp_grants[0]).toMatchObject({ expires_at: UNTIL });
  });
  it("probar primero: si deja la tarjeta después de que terminó su prueba, tampoco se cobra hoy", async () => {
    const f = withCondo();
    const { joinCondo } = await import("./condos-server");
    await joinCondo(OLD_USER, "soho-paradisus", T0);
    await guardarTarjeta(viewer(OLD_USER), { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes", false) }, plus(T0, 12));
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(charge(f)).toMatchObject({ status: "scheduled", charge_at: UNTIL, amount_minor: 999 });
    expect(f.tables.comp_grants[0]).toMatchObject({ expires_at: UNTIL });
  });

  // Auditoría del 4 nov: casos que no estaban cubiertos.
  it("cancela y vuelve a dejar la tarjeta: el cobro vuelve al 1 de enero, no se cobra ya y el acceso se extiende", async () => {
    const f = withCondo();
    const { joinCondo } = await import("./condos-server");
    await joinCondo(NEW_USER, "soho-paradisus", T0);
    await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_1", plan: "entreno", billing: "mes", consent: accept("entreno", "mes", false) }, plus(T0, 2));
    expect(f.tables.comp_grants[0]).toMatchObject({ expires_at: UNTIL });
    // Cancela: pierde la extensión y vuelve a su prueba del condominio (7 días desde que se unió).
    const c = await tb.cancelTrial(viewer(NEW_USER), true, plus(T0, 3));
    expect(f.tables.comp_grants[0]).toMatchObject({ expires_at: plus(T0, 7).toISOString() });
    expect(c.accessUntil).toBe(plus(T0, 7).toISOString());
    // Después de su prueba deja la tarjeta otra vez: ni cobro inmediato ni 50 %.
    await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_2", plan: "entreno", billing: "mes", consent: accept("entreno", "mes", false) }, plus(T0, 12));
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(charge(f)).toMatchObject({ status: "scheduled", charge_at: UNTIL, next_attempt_at: UNTIL, promo: null, amount_minor: 999 });
    expect(f.tables.comp_grants[0]).toMatchObject({ expires_at: UNTIL });
  });
  it("cobro rechazado de su prueba y luego se une y deja tarjeta: se reprograma al 1 de enero", async () => {
    const f = withCondo();
    scheduled(f, { status: "failed", attempts: 2, next_attempt_at: null } as Partial<TrialChargeRow>);
    const { joinCondo } = await import("./condos-server");
    await joinCondo(NEW_USER, "soho-paradisus", plus(T0, 10));
    await guardarTarjeta(viewer(NEW_USER), { paymentMethodId: "pm_9", plan: "completo", billing: "mes", consent: accept("completo", "mes", false) }, plus(T0, 11));
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(charge(f)).toMatchObject({ status: "scheduled", charge_at: UNTIL, attempts: 2, promo: null, amount_minor: 1499 });
    expect(f.tables.comp_grants[0]).toMatchObject({ expires_at: UNTIL });
  });
  it("con cobro programado para después del 1 de enero, el 50 % se quita igual", async () => {
    const f = withCondo();
    scheduled(f, { plan: "entreno", amount_minor: 499, promo: "primer_mes_50", charge_at: "2027-01-03T12:00:00.000Z", next_attempt_at: "2027-01-03T12:00:00.000Z", trial_ends_at: "2027-01-03T12:00:00.000Z" } as Partial<TrialChargeRow>);
    const { joinCondo } = await import("./condos-server");
    await joinCondo(NEW_USER, "soho-paradisus", T0);
    expect(charge(f)).toMatchObject({ charge_at: "2027-01-03T12:00:00.000Z", promo: null, amount_minor: 999 });
  });
  it("una tarjeta que no es de Stripe no da la extensión hasta el 1 de enero", async () => {
    const f = withCondo();
    const { joinCondo } = await import("./condos-server");
    await joinCondo(NEW_USER, "soho-paradisus", T0);
    scheduled(f);
    (f.tables.payment_methods[0] as Record<string, unknown>).provider = "otro";
    expect((await joinCondo(NEW_USER, "soho-paradisus", plus(T0, 1))).kind).toBe("ya_vinculado");
    expect(f.tables.comp_grants[0]).toMatchObject({ expires_at: plus(T0, 7).toISOString() });
  });
});

afterEach(() => { vi.useRealTimers(); });
