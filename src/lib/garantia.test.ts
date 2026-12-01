// #357: garantía de 7 días: cuándo aplica (pura) y qué hace pedirla (corta el plan, registra y avisa al equipo).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./fake-db";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => state.db }));
const onvo = vi.hoisted(() => ({ cancelSubscription: vi.fn(async () => null) }));
vi.mock("@/lib/onvo", async (orig) => ({ ...(await orig<object>()), ...onvo }));
const mail = vi.hoisted(() => ({ notifyInApp: vi.fn(async () => true), sendSubscriptionCanceled: vi.fn(async () => ({ ok: true })), sendPaymentFailed: vi.fn(), sendPaymentReceipt: vi.fn() }));
vi.mock("@/lib/email", () => mail);
const avisos = vi.hoisted(() => ({ enqueueAdminEvent: vi.fn(async () => undefined), kickAdminDispatch: vi.fn(async () => undefined) }));
vi.mock("@/lib/admin-avisos-server", () => avisos);
vi.mock("@/lib/monitor/server", () => ({ recordServerError: vi.fn() }));

const { guaranteeFor, GUARANTEE_DAYS } = await import("./garantia");
const { requestGuarantee, resolveGuarantee } = await import("./garantia-server");
const { alertText } = await import("./admin-avisos");

const USER = "55555555-5555-4555-8555-555555555555";
const CREATED = "2026-12-01T06:01:00.000Z";
const PAID = "2026-12-01T06:03:00.000Z";
const DAY = 86_400_000;
const at = (iso: string, days: number) => new Date(Date.parse(iso) + days * DAY);
const sub = (o: Record<string, unknown> = {}) => ({ id: 7, user_id: USER, status: "active", created_at: PAID, provider: "onvo", provider_subscription_id: "onvo-pi:pi_hoy", provider_customer_id: "cus_1", plan: "entreno", billing: "mes", price_id: "price", cancel_at_period_end: false, canceled_at: null, current_period_start: PAID, current_period_end: at(PAID, 30).toISOString(), ...o });
const viewer = { demo: false, id: USER, email: "ana@prueba.test", name: "Ana", role: "free" as const, plan: "entreno", onboarded: true, tz: "America/Costa_Rica", country: "CR" };

describe("cuándo aplica", () => {
  it("cuenta del pago desde el día 1 con su primer plan activo: hasta 7 días después del cobro", () => {
    const g = guaranteeFor({ createdAt: CREATED, subs: [sub()], request: null, now: at(PAID, 6.9) });
    expect(g).toMatchObject({ state: "disponible", paidAt: PAID, until: at(PAID, GUARANTEE_DAYS).toISOString() });
    expect(guaranteeFor({ createdAt: CREATED, subs: [sub()], request: null, now: at(PAID, 7) }).state).toBe("no");
  });

  it("aplica también a cuentas anteriores que pagan desde el 1 dic; no a pagos de antes, renovaciones ni planes cancelados", () => {
    expect(guaranteeFor({ createdAt: "2026-11-30T12:00:00.000Z", subs: [sub()], request: null, now: at(PAID, 1) }).state).toBe("disponible");
    expect(guaranteeFor({ createdAt: "2026-11-10T12:00:00.000Z", subs: [sub({ created_at: "2026-11-20T12:00:00.000Z" })], request: null, now: new Date("2026-11-22T12:00:00.000Z") }).state).toBe("no");
    expect(guaranteeFor({ createdAt: CREATED, subs: [sub({ id: 1, created_at: "2026-12-01T07:00:00.000Z", status: "canceled" }), sub({ id: 2, created_at: at(PAID, 2).toISOString() })], request: null, now: at(PAID, 3) }).state).toBe("no");
    expect(guaranteeFor({ createdAt: CREATED, subs: [sub({ status: "canceled" })], request: null, now: at(PAID, 1) }).state).toBe("no");
    // Un intento rechazado (incomplete/expired) no cuenta como plan pagado.
    expect(guaranteeFor({ createdAt: CREATED, subs: [sub({ id: 1, status: "expired" }), sub({ id: 2 })], request: null, now: at(PAID, 1) }).state).toBe("disponible");
  });

  it("una sola vez: ya pedida muestra su estado", () => {
    expect(guaranteeFor({ createdAt: CREATED, subs: [sub()], request: { status: "pendiente", requested_at: PAID }, now: at(PAID, 1) })).toEqual({ state: "pedida", status: "pendiente", requestedAt: PAID });
  });
});

function setup(s = sub()) {
  const f = fakeDb({
    profiles: [{ id: USER, created_at: CREATED, plan: "entreno" }], subscriptions: [s], refund_requests: [], payment_events: [], comp_grants: [],
    trial_charges: [{ id: 3, user_id: USER, status: "succeeded", plan: "entreno", billing: "mes", amount_minor: 499 }],
  }, { refund_requests: ["user_id"], payment_events: ["event_key"] });
  state.db = f.db;
  return f;
}

describe("pedirla", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("registra $4.99, corta el plan en el momento, avisa al equipo y a la persona", async () => {
    const f = setup();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(PAID, 2));
    const r = await requestGuarantee(viewer, "No tengo tiempo ahora", at(PAID, 2));
    vi.useRealTimers();
    expect(r).toEqual({ amountMinor: 499 });
    expect(f.tables.refund_requests[0]).toMatchObject({ user_id: USER, subscription_id: 7, provider: "onvo", reference: "onvo-pi:pi_hoy", amount_minor: 499, paid_at: PAID, reason: "No tengo tiempo ahora", status: "pendiente" });
    expect(f.tables.subscriptions[0]).toMatchObject({ status: "canceled", cancel_at_period_end: true, current_period_end: at(PAID, 2).toISOString() });
    expect(f.tables.profiles[0].plan).toBe("free");
    // El primer mes con 50 % lo renovamos nosotros: no hay suscripción que cancelar en ONVO.
    expect(onvo.cancelSubscription).not.toHaveBeenCalled();
    expect(avisos.enqueueAdminEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ kind: "sistema", userId: USER, amountMinor: 499, data: expect.objectContaining({ motivo: "garantia" }) }));
    expect(mail.notifyInApp).toHaveBeenCalledWith(USER, expect.objectContaining({ kind: "garantia" }));
  });

  it("anual con suscripción recurrente de ONVO: la cancela allá también", async () => {
    setup(sub({ provider_subscription_id: "sub_onvo_1", billing: "anual" }));
    await requestGuarantee(viewer, null, at(PAID, 1));
    expect(onvo.cancelSubscription).toHaveBeenCalledWith("sub_onvo_1");
  });

  it("dos veces: la segunda responde que ya la pidió y no toca nada más", async () => {
    const f = setup();
    await requestGuarantee(viewer, null, at(PAID, 1));
    await expect(requestGuarantee(viewer, null, at(PAID, 1.1))).rejects.toMatchObject({ status: 409 });
    expect(f.tables.refund_requests).toHaveLength(1);
  });

  it("pasado el día 7 no se corta nada", async () => {
    const f = setup();
    await expect(requestGuarantee(viewer, null, at(PAID, 7.01))).rejects.toMatchObject({ status: 400 });
    expect(f.tables.subscriptions[0].status).toBe("active");
    expect(f.tables.refund_requests).toEqual([]);
  });

  it("el equipo la marca reembolsada una sola vez y la persona recibe el aviso", async () => {
    const f = setup();
    await requestGuarantee(viewer, null, at(PAID, 1));
    const id = Number(f.tables.refund_requests[0].id);
    await resolveGuarantee(id, "staff-1", "reembolsado", null, at(PAID, 2));
    expect(f.tables.refund_requests[0]).toMatchObject({ status: "reembolsado", resolved_by: "staff-1" });
    expect(mail.notifyInApp).toHaveBeenLastCalledWith(USER, expect.objectContaining({ title: "Tu devolución quedó hecha" }));
    await expect(resolveGuarantee(id, "staff-1", "reembolsado", null, at(PAID, 2))).rejects.toMatchObject({ status: 409 });
  });

  it("el aviso al dueño dice el monto y lleva a Pagos", () => {
    const t = alertText({ id: 1, event_key: "garantia:x", kind: "sistema", user_id: USER, amount_minor: 499, currency: "USD", data: { motivo: "garantia", plan: "entreno", billing: "mes", provider: "onvo" }, created_at: PAID } as never, { firstName: "Ana", country: "CR" });
    expect(t.title).toBe("Pidió su garantía: $4.99");
    expect(t.url).toBe("/admin/pagos#garantia");
  });
});
