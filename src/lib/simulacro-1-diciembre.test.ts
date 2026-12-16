// #313: simulacro del 23 de noviembre de 2026. Desde CARD_REQUIRED_FROM (00:00 de Costa Rica) toda cuenta nueva deja tarjeta
// para empezar su prueba. Aquí se recorre la cadena completa de una cuenta creada el 1 dic a las 00:01 de Costa Rica, con
// (El recorrido de cobro de hoy está en stripe-solo.test.ts; aquí quedan las reglas de fechas con tarjetas ya guardadas.)
// ONVO y Tilopay simulados (sin red ni base real): bienvenida, tarjeta, prueba activa, cobro del
// día 8 por el cron y Subscribe por la API de Conversiones. Tilopay no manda webhook: el cobro se confirma con su respuesta
// servidor a servidor (o con la consulta de la orden). La guía para probarlo en producción: docs/qa/simulacro-1-diciembre.md.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accept } from "./consent-fixture";
import { guardarTarjeta } from "./card-fixture";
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
const tlp = vi.hoisted(() => ({ chargeSavedCard: vi.fn(), consultOrder: vi.fn(), removeCardToken: vi.fn() }));
vi.mock("@/lib/tilopay", async (orig) => {
  const real = await orig<typeof import("./tilopay")>();
  return { ...real, ...tlp, isTilopayConfigured: () => true };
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
const { CONDO_FREE_DAYS } = await import("./condos");
const { DAY_MS } = await import("./trial");
const tb = await import("./trial-billing");
const { Wizard } = await import("@/app/bienvenida/wizard");

const USER = "44444444-4444-4444-8444-444444444444";
/** 23 de noviembre de 2026 a las 00:01 de Costa Rica: un minuto después del corte. */
const CREATED = "2026-11-23T06:01:00.000Z";
/** 22 de noviembre de 2026 a las 23:59 de Costa Rica: un minuto antes del corte. */
const BEFORE = "2026-11-23T05:59:00.000Z";
/** Día 8: el cron de cobros de las 00:20 de Costa Rica (vercel.json "20 6 * * *"). */
const DAY8 = "2026-11-30T06:20:00.000Z";
const plus = (iso: string, days: number) => new Date(Date.parse(iso) + days * DAY_MS);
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
  vi.stubEnv("ONVO_WEBHOOK_SECRET", "webhook-de-prueba");
  vi.stubEnv("NEXT_PUBLIC_ONVO_PUBLISHABLE_KEY", "onvo_test_publishable");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("el corte", () => {
  it("la app y la base usan la misma fecha (0073) y la cuenta de las 00:01 cae después", () => {
    expect(CARD_REQUIRED_FROM).toBe("2026-11-23T06:00:00.000Z");
    expect(readFileSync("supabase/migrations/0073_tarjeta_desde_23_noviembre.sql", "utf8")).toContain("timestamptz '2026-11-23 06:00:00+00'");
    expect(cardRequiredFor(CREATED)).toBe(true);
    expect(cardRequiredFor(BEFORE)).toBe(false);
  });
});

describe("4. Condominio después del corte", () => {
  it("deja la tarjeta desde el enlace del condominio y el primer cobro es al terminar su mes gratis, a precio normal", async () => {
    const f = setup();
    const join = plus(CREATED, 0.01);
    clock(join);
    const saved = await guardarTarjeta(state.viewer!, { customerId: "cus_condo", paymentMethodId: "pm_condo", plan: "entreno", billing: "mes", condo: "las-palmas", consent: accept("entreno", "mes", false) });
    expect(saved.outcome).toBe("programado");
    const freeEnd = plus(join.toISOString(), CONDO_FREE_DAYS).toISOString();
    expect(f.tables.trial_charges[0]).toMatchObject({ status: "scheduled", charge_at: freeEnd, next_attempt_at: freeEnd, promo: null, amount_minor: 999 });
    expect(f.tables.comp_grants[0]).toMatchObject({ user_id: USER, source: "condominio", plan: "completo", expires_at: freeEnd });
    expect(f.tables.condo_members[0]).toMatchObject({ user_id: USER, condo_id: 1 });

    // Día 8: no se cobra nada.
    clock(DAY8);
    await tb.sweepTrialCharges(new Date(), { skipReminders: true });
    expect(onvo.createChargedSubscription).not.toHaveBeenCalled();
    expect(onvo.createPaymentIntent).not.toHaveBeenCalled();
    expect(f.tables.trial_charges[0]).toMatchObject({ status: "scheduled", attempts: 0 });

    // Al terminar su mes gratis: el primer cobro, a precio normal, con una suscripción de ONVO.
    onvo.createChargedSubscription.mockResolvedValue({ id: "sub_condo", status: "active" });
    clock(plus(freeEnd, 0.01));
    await tb.sweepTrialCharges(new Date(), { skipReminders: true });
    expect(onvo.createChargedSubscription).toHaveBeenCalledOnce();
    expect((onvo.createChargedSubscription.mock.calls as unknown[][])[0][0]).toMatchObject({ customerId: "cus_condo", paymentMethodId: "pm_condo", plan: "entreno", billing: "mes" });
    expect(onvo.createPaymentIntent).not.toHaveBeenCalled();
  });
});

describe("5. Cuenta del 22 de noviembre a las 23:59", () => {
  it("sigue con las reglas de antes: 7 días gratis sin tarjeta y la tarjeta es opcional", async () => {
    const f = setup(BEFORE);
    clock(plus(BEFORE, 0.01));
    expect(access(f, new Date(), BEFORE)).toMatchObject({ access: "trial", app: true, nutrition: true, locked: false, cardStep: "trial" });
    expect(access(f, new Date(), BEFORE).trial?.daysLeft).toBe(7);
    const html = renderToStaticMarkup(createElement(Wizard, { name: "Ana", demo: true, initialGoal: null, glp1: false, country: "CR", intent: null, trialEndsAt: plus(BEFORE, 7).toISOString(), chargeAt: plus(BEFORE, 7).toISOString(), cardOffer: true, startOnCard: true }));
    expect(html).toContain("Empezar gratis sin tarjeta");
    // Al sexto día sigue dentro de su prueba sin haber dejado tarjeta.
    expect(access(f, plus(BEFORE, 6.9), BEFORE)).toMatchObject({ access: "trial", locked: false });
  });
});
