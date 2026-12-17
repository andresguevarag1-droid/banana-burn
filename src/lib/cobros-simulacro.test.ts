import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { approved, DECLINED, NO_ANSWER } from "./stripe-fixture";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeDb } from "./fake-db";
import { idemKeyFor, type TrialChargeRow } from "./trial";
import { SIMULACRO_AT, chargeKeyOf, duplicateKeys, money, summarize, toCsv, type PlannedCharge } from "./cobros-simulacro";
import { ReadOnlyError, readOnly } from "./supabase/read-only";
import { releaseKeyAfter, renewalNext } from "./renewal-steps";

// ── Dobles: base en memoria, Stripe, correo, push y monitor. ──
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
vi.mock("@/lib/push", () => ({ pushToUser: vi.fn(async () => 1), sendPush: vi.fn(async () => 1) }));
vi.mock("@/lib/monitor/server", () => ({ recordServerError: vi.fn() }));

const { plannedOf, runCobros } = await import("./cobros-cron");
const tb = await import("./trial-billing");
const sb = await import("./stripe-billing");

const AT = new Date(SIMULACRO_AT);
const GRACE = "2026-11-08T06:00:00.000Z";
const plusDays = (d: Date, n: number) => new Date(d.getTime() + n * 864e5);
const u = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const U = {
  beta: u(1), betaPlus: u(2), anual: u(3), prueba: u(4), sinTarjeta: u(5), reintento: u(6), condo: u(7), regalo: u(8), renueva: u(9), vuelo: u(11),
};

/** Fila de trial_charges como la deja saveCard(): por defecto, beta con 50 % en Entreno mensual. */
const row = (id: number, user: string, over: Partial<TrialChargeRow> = {}): Record<string, unknown> => ({
  id, user_id: user, idem_key: idemKeyFor(user), kind: "beta", plan: "entreno", billing: "mes", amount_minor: 499, promo: "primer_mes_50",
  trial_started_at: "2026-10-20T00:00:00.000Z", trial_ends_at: GRACE, charge_at: GRACE, next_attempt_at: GRACE, status: "scheduled", attempts: 0,
  last_attempt_at: null, provider_subscription_id: null, last_error: null, reminder_sent_at: null, failure_notified_attempt: null, canceled_at: null,
  created_at: "2026-10-20T00:00:00.000Z", updated_at: "2026-10-20T00:00:00.000Z", ...over,
});
const card = (user: string, provider = "stripe") => ({
  user_id: user, provider, provider_customer_id: `cus_${user.slice(0, 8)}`, provider_payment_method_id: `pm_${user.slice(0, 8)}`, brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030, status: "active",
});
const KEY_UNIQUE = { cols: ["user_id", "periodo", "procesador"], where: (r: Record<string, unknown>) => r.estado === "reservado" };

function setup(seed: Record<string, Record<string, unknown>[]>) {
  const f = fakeDb({
    subscriptions: [], trial_charges: [], payment_methods: [], payment_events: [], comp_grants: [], tester_grants: [], charge_keys: [], profiles: [], users: [],
    notification_prefs: [], push_subscriptions: [], ...seed,
  }, { trial_charges: ["user_id", "idem_key"], payment_methods: ["provider_payment_method_id"], charge_keys: [KEY_UNIQUE] });
  state.db = f.db;
  return f;
}

/** El 8 de noviembre: una cuenta por caso. */
function noviembre() {
  return setup({
    profiles: Object.values(U).map((id) => ({ id, plan: "free", created_at: "2026-10-20T00:00:00.000Z" })),
    users: Object.values(U).map((id) => ({ id, email: `${id.slice(0, 8)}@correo.test` })),
    trial_charges: [
      row(1, U.beta),
      row(2, U.betaPlus, { plan: "completo", amount_minor: 749 }),
      row(3, U.anual, { plan: "completo", billing: "anual", amount_minor: 8999 }),
      row(4, U.prueba, { kind: "prueba", promo: null, amount_minor: 999, trial_started_at: "2026-11-01T06:10:00.000Z", trial_ends_at: "2026-11-08T06:10:00.000Z", charge_at: "2026-11-08T06:10:00.000Z", next_attempt_at: "2026-11-08T06:10:00.000Z" }),
      row(5, U.reintento, { plan: "completo", amount_minor: 749, status: "retry_scheduled", attempts: 1, next_attempt_at: "2026-11-08T06:15:00.000Z", last_error: "Fondos insuficientes" }),
      row(6, U.condo),
      row(7, U.regalo),
      row(8, U.vuelo, { status: "unknown", attempts: 1, last_error: "sin respuesta de Stripe (red)" }),
    ],
    payment_methods: [card(U.beta), card(U.betaPlus), card(U.anual), card(U.prueba), card(U.reintento), card(U.condo), card(U.regalo), card(U.vuelo), card(U.renueva)],
    comp_grants: [
      { id: 1, user_id: U.condo, source: "condominio", plan: "completo", starts_at: "2026-11-01T00:00:00.000Z", expires_at: "2026-12-01T00:00:00.000Z", revoked_at: null },
      { id: 2, user_id: U.regalo, source: "regalo", plan: "entreno", starts_at: "2026-11-01T00:00:00.000Z", expires_at: "2026-12-01T00:00:00.000Z", revoked_at: null },
    ],
    subscriptions: [
      { id: 50, user_id: U.renueva, provider: "stripe", provider_customer_id: "cus_r", provider_subscription_id: "str:bbs-1", status: "active", plan: "entreno", billing: "mes", current_period_start: "2026-10-08T00:00:00.000Z", current_period_end: "2026-11-08T00:00:00.000Z", cancel_at_period_end: false, renewal_attempts: 0, next_renewal_attempt_at: null, last_renewal_error: null },
    ],
  });
}

const simulate = async () => plannedOf(await runCobros(AT, { dryRun: true }));
const of = (list: PlannedCharge[], user: string) => list.filter((p) => p.userId === user);
const processorCalls = () => [...Object.values(stripe)].reduce((n, m) => n + m.mock.calls.length, 0);

beforeEach(() => {
  // Reloj fijo: las reglas que leen la fecha de hoy (planes vigentes, promo) no dependen del día en que corre CI.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AT);
  for (const m of [...Object.values(stripe), ...Object.values(mail)]) m.mockReset();
});

describe("simulacro del 8 de noviembre (dryRun)", () => {
  it("beta vencida: cobra el primer mes con 50 % ($4.99 y $7.49) con la tarjeta guardada", async () => {
    noviembre();
    const { planned, errors } = await simulate();
    expect(errors).toBe(0);
    expect(of(planned, U.beta)).toEqual([expect.objectContaining({ accion: "cobrar", origen: "fin_beta", procesador: "stripe", montoMinor: 499, montoEsperadoMinor: 499, promo50: true, periodo: "primer_cobro" })]);
    expect(of(planned, U.betaPlus)).toEqual([expect.objectContaining({ accion: "cobrar", origen: "fin_beta", procesador: "stripe", montoMinor: 749, promo50: true })]);
  });
  it("antes del fin de la gracia, la beta no se cobra", async () => {
    noviembre();
    const { planned } = plannedOf(await runCobros(new Date("2026-11-08T05:59:00.000Z"), { dryRun: true }));
    expect(planned.filter((p) => p.accion === "cobrar" && p.origen === "fin_beta")).toEqual([]);
  });
  it("prueba sin tarjeta: no hay nada que cobrar", async () => {
    noviembre();
    const { planned } = await simulate();
    expect(of(planned, U.sinTarjeta)).toEqual([]);
  });
  it("tarjeta guardada al terminar la prueba de 7 días: precio normal", async () => {
    noviembre();
    const { planned } = await simulate();
    expect(of(planned, U.prueba)).toEqual([expect.objectContaining({ accion: "cobrar", origen: "prueba", procesador: "stripe", montoMinor: 999, promo50: false })]);
  });
  it("anual: precio normal (sin 50 %) y con temporada incluida para canjear", async () => {
    noviembre();
    const { planned } = await simulate();
    expect(of(planned, U.anual)).toEqual([expect.objectContaining({ accion: "cobrar", montoMinor: 8999, promo50: false, temporadaIncluida: true })]);
  });
  it("cobro rechazado con reintento: el reintento del día siguiente aparece como reintento", async () => {
    noviembre();
    const { planned } = await simulate();
    expect(of(planned, U.reintento)).toEqual([expect.objectContaining({ accion: "cobrar", origen: "reintento", montoMinor: 749 })]);
  });
  it("cortesía activa: la de condominio frena el cobro; otra cortesía no lo frena y queda marcada para revisar", async () => {
    noviembre();
    const { planned } = await simulate();
    expect(of(planned, U.condo)).toEqual([expect.objectContaining({ accion: "omitir", motivo: "condominio" })]);
    expect(of(planned, U.regalo)).toEqual([expect.objectContaining({ accion: "cobrar", cortesia: true })]);
  });
  it("renovación con la tarjeta guardada", async () => {
    noviembre();
    const { planned } = await simulate();
    expect(of(planned, U.renueva)).toEqual([expect.objectContaining({ accion: "cobrar", origen: "renovacion", procesador: "stripe", montoMinor: 999, periodo: "2026-11-08T00:00:00.000Z", fila: 50 })]);
  });
  it("cobro en vuelo: solo se consulta, nunca se cobra de nuevo", async () => {
    noviembre();
    const { planned } = await simulate();
    expect(of(planned, U.vuelo)).toEqual([expect.objectContaining({ accion: "consultar" })]);
  });
  it("tester o plan ya pagado: no se cobra", async () => {
    const f = noviembre();
    f.tables.tester_grants.push({ id: 1, user_id: U.beta, starts_at: "2026-11-01T00:00:00.000Z", expires_at: "2026-12-01T00:00:00.000Z", revoked_at: null });
    f.tables.subscriptions.push({ id: 60, user_id: U.prueba, provider: "stripe", status: "active", plan: "entreno", billing: "mes", current_period_end: "2026-12-01T00:00:00.000Z", cancel_at_period_end: false });
    const { planned } = await simulate();
    expect(of(planned, U.beta)[0]).toMatchObject({ accion: "omitir", motivo: "tester" });
    expect(of(planned, U.prueba)[0]).toMatchObject({ accion: "omitir", motivo: "ya_paga" });
  });
  it("en dryRun no se llama a Stripe y no se escribe nada en la base", async () => {
    const f = noviembre();
    const before = JSON.stringify(f.tables);
    const { errors } = await simulate();
    expect(errors).toBe(0);
    expect(processorCalls()).toBe(0);
    expect(f.rpcCalls).toEqual([]);
    expect(JSON.stringify(f.tables)).toBe(before);
    expect(mail.sendPaymentFailed).not.toHaveBeenCalled();
  });
  it("correr el cron dos veces seguidas en dryRun: mismo resultado y 0 cobros duplicados", async () => {
    noviembre();
    const a = await simulate();
    const b = await simulate();
    expect(b.planned).toEqual(a.planned);
    expect(duplicateKeys([...a.planned])).toEqual([]);
    expect(duplicateKeys([...b.planned])).toEqual([]);
    expect(a.planned.filter((p) => p.accion === "cobrar")).toHaveLength(7);
    expect(processorCalls()).toBe(0);
  });
  it("con la llave ya reservada (cobro hecho o en vuelo), el simulacro no lo cuenta como cobro", async () => {
    const f = noviembre();
    f.tables.charge_keys.push({ id: 1, user_id: U.beta, periodo: "primer_cobro", procesador: "stripe", origen: "primer_cobro", referencia: "x", estado: "reservado" });
    const { planned } = await simulate();
    expect(of(planned, U.beta)[0]).toMatchObject({ accion: "omitir", motivo: "llave_ocupada" });
  });
  it("el reporte identifica por id y nunca lleva correo ni nombre", async () => {
    noviembre();
    const { planned } = await simulate();
    const csv = toCsv(planned);
    const json = JSON.stringify(planned);
    expect(csv.split("\n")[0]).toBe("userId,fila,origen,procesador,plan,billing,montoMinor,montoEsperadoMinor,promo50,periodo,accion,motivo,cortesia,temporadaIncluida");
    for (const out of [csv, json]) {
      expect(out).not.toMatch(/@|correo\.test|email|nombre|last4|4242|pm_|cus_/);
    }
  });
});

describe("resumen del simulacro", () => {
  it("cuenta por procesador, por mes y año, y el 50 % por monto, en formato es-419", async () => {
    noviembre();
    const { planned } = await simulate();
    const s = summarize(planned, SIMULACRO_AT);
    expect(s.cobros).toBe(7);
    expect(s.primerMes50).toEqual({ "499": 2, "749": 2 });
    expect(s.anual).toEqual({ cobros: 1, montoMinor: 8999 });
    expect(s.porProcesador.stripe.cobros).toBe(7);
    expect(s.temporadasIncluidas).toBe(1);
    expect(s.conCortesia).toBe(1);
    expect(s.consultar).toBe(1);
    expect(s.omitidos).toEqual({ condominio: 1 });
    expect(s.duplicados).toBe(0);
    expect([money(999), money(1499), money(499), money(104000)]).toEqual(["$9.99", "$14.99", "$4.99", "$1,040.00"]);
  });
  it("detecta una llave que se cobraría dos veces", () => {
    const p = { userId: U.beta, periodo: "primer_cobro", procesador: "stripe", accion: "cobrar" } as PlannedCharge;
    expect(duplicateKeys([p, { ...p }])).toEqual([chargeKeyOf(p)]);
    expect(duplicateKeys([p, { ...p, periodo: "2026-12-08T00:00:00.000Z" }])).toEqual([]);
    expect(duplicateKeys([p, { ...p, accion: "consultar" }])).toEqual([]);
  });
});

describe("cliente de solo lectura", () => {
  it("deja leer y bloquea toda escritura antes de salir", async () => {
    const f = setup({ trial_charges: [row(1, U.beta)] });
    const ro = readOnly(f.db);
    expect(((await ro.from("trial_charges").select("id")).data as { id: number }[])[0].id).toBe(1);
    expect(() => ro.from("trial_charges").update({ status: "charging" })).toThrow(ReadOnlyError);
    expect(() => ro.from("charge_keys").insert({})).toThrow(ReadOnlyError);
    expect(() => ro.from("payment_methods").upsert({})).toThrow(ReadOnlyError);
    expect(() => ro.from("subscriptions").delete()).toThrow(ReadOnlyError);
    expect(() => ro.rpc("tester_hold_charge", {})).toThrow(ReadOnlyError);
    expect(() => ro.auth.admin.getUserById(U.beta)).toThrow(ReadOnlyError);
    expect(f.tables.trial_charges[0].status).toBe("scheduled");
  });
});

describe("llave única de cobro (0062): un mismo cobro nunca se hace dos veces", () => {
  const normalRow = () => row(1, U.beta, { promo: null, amount_minor: 999 });
  it("el cron real dos veces seguidas: un solo cobro y una sola llave reservada", async () => {
    const f = setup({ trial_charges: [normalRow()], payment_methods: [card(U.beta)] });
    stripe.chargeSavedCard.mockImplementation(approved);
    await tb.sweepTrialCharges(AT, { skipReminders: true });
    await tb.sweepTrialCharges(AT, { skipReminders: true });
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
    expect(f.tables.charge_keys).toEqual([expect.objectContaining({ user_id: U.beta, periodo: "primer_cobro", procesador: "stripe", estado: "reservado" })]);
  });
  it("si la llave ya está reservada (otra fila u otro proceso), no llama a Stripe y devuelve el intento", async () => {
    const f = setup({ trial_charges: [normalRow()], payment_methods: [card(U.beta)], charge_keys: [{ id: 1, user_id: U.beta, periodo: "primer_cobro", procesador: "stripe", origen: "primer_cobro", referencia: "otro", estado: "reservado" }] });
    expect(await tb.attemptCharge(f.db, { ...f.tables.trial_charges[0] } as unknown as TrialChargeRow, AT)).toBe("aplazado");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
    expect(f.tables.trial_charges[0]).toMatchObject({ status: "scheduled", attempts: 0, last_error: "llave de cobro ocupada" });
  });
  it("cobro rechazado: libera la llave y el reintento del día siguiente la vuelve a reservar", async () => {
    const f = setup({ trial_charges: [normalRow()], payment_methods: [card(U.beta)] });
    stripe.chargeSavedCard.mockResolvedValueOnce(DECLINED).mockImplementationOnce(approved);
    expect(await tb.attemptCharge(f.db, { ...f.tables.trial_charges[0] } as unknown as TrialChargeRow, AT)).toBe("rechazado");
    expect(f.tables.charge_keys).toEqual([expect.objectContaining({ estado: "liberado", motivo: "rechazado" })]);
    expect(await tb.attemptCharge(f.db, { ...f.tables.trial_charges[0] } as unknown as TrialChargeRow, plusDays(AT, 1))).toBe("enviado");
    expect(stripe.chargeSavedCard).toHaveBeenCalledTimes(2);
    expect(f.tables.charge_keys.map((k) => k.estado)).toEqual(["liberado", "reservado"]);
  });
  it("sin respuesta de Stripe: la llave queda reservada (nunca se cobra a ciegas)", async () => {
    const f = setup({ trial_charges: [normalRow()], payment_methods: [card(U.beta)] });
    stripe.chargeSavedCard.mockResolvedValue(NO_ANSWER);
    expect(await tb.attemptCharge(f.db, { ...f.tables.trial_charges[0] } as unknown as TrialChargeRow, AT)).toBe("por_confirmar");
    expect(f.tables.charge_keys).toEqual([expect.objectContaining({ estado: "reservado" })]);
  });
  it("si la base no deja reservar la llave (p. ej. sin 0062), no cobra", async () => {
    const f = setup({ trial_charges: [normalRow()], payment_methods: [card(U.beta)] });
    const broken = new Proxy(f.db, {
      get(t, p) {
        if (p !== "from") return Reflect.get(t, p);
        return (table: string) => (table === "charge_keys"
          ? { insert: async () => ({ data: null, error: { message: "relation does not exist", code: "42P01" } }) }
          : t.from(table));
      },
    }) as SupabaseClient;
    expect(await tb.attemptCharge(broken, { ...f.tables.trial_charges[0] } as unknown as TrialChargeRow, AT)).toBe("aplazado");
    expect(stripe.chargeSavedCard).not.toHaveBeenCalled();
  });
  it("la renovación reserva la llave del periodo; rechazada la libera; con la llave ocupada no cobra", async () => {
    const sub = { id: 50, user_id: U.renueva, provider: "stripe", provider_customer_id: "cus_r", provider_subscription_id: "str:bbs-1", status: "active", plan: "entreno", billing: "mes", current_period_start: "2026-10-08T00:00:00.000Z", current_period_end: "2026-11-08T00:00:00.000Z", cancel_at_period_end: false, renewal_attempts: 0, next_renewal_attempt_at: null, last_renewal_error: null };
    const f = setup({ subscriptions: [sub], payment_methods: [card(U.renueva)], users: [{ id: U.renueva, email: "x@correo.test" }], profiles: [{ id: U.renueva, plan: "entreno" }] });
    stripe.chargeSavedCard.mockResolvedValue(DECLINED);
    await sb.sweepStripeRenewals(AT);
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
    expect(stripe.chargeSavedCard.mock.calls[0][0]).toMatchObject({ amountMinor: 999 });
    expect(f.tables.charge_keys).toEqual([expect.objectContaining({ user_id: U.renueva, periodo: "2026-11-08T00:00:00.000Z", procesador: "stripe", origen: "renovacion", estado: "liberado" })]);
    // Otro proceso tomó la llave del periodo antes del reintento: no se cobra.
    f.tables.charge_keys.push({ id: 9, user_id: U.renueva, periodo: "2026-11-08T00:00:00.000Z", procesador: "stripe", origen: "renovacion", referencia: "otro", estado: "reservado" });
    await sb.sweepStripeRenewals(plusDays(AT, 1.1));
    expect(stripe.chargeSavedCard).toHaveBeenCalledOnce();
    expect(f.tables.subscriptions[0]).toMatchObject({ renewal_attempts: 1, last_renewal_error: "insufficient_funds: Fondos insuficientes" });
  });
  it("después de cada paso de una renovación, la llave se libera solo si no se cobró", () => {
    expect(releaseKeyAfter(renewalNext(1, "declined", AT))).toBe(true);
    expect(releaseKeyAfter(renewalNext(3, "declined", AT))).toBe(true);
    expect(releaseKeyAfter(renewalNext(1, "sin_tarjeta", AT))).toBe(true);
    expect(releaseKeyAfter(renewalNext(1, "approved", AT))).toBe(false);
    expect(releaseKeyAfter(renewalNext(1, "unknown", AT))).toBe(false);
  });
});

afterEach(() => { vi.useRealTimers(); });
