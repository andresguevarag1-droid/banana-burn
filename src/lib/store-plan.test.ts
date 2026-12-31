import { describe, expect, it } from "vitest";
import { entitlementsFrom, type SubscriptionRow } from "./entitlements";
import { guaranteeFor } from "./garantia";
import { providerOfRow } from "./pay-provider";
import { firstPaymentStep } from "./primer-pago";
import { appleRenews, isApplePlan } from "./store-plan";

const NOW = new Date("2027-01-10T12:00:00Z"), day = (n: number) => new Date(NOW.getTime() + n * 864e5).toISOString();
const row = (o: Partial<SubscriptionRow> = {}): SubscriptionRow => ({ id: 1, user_id: "u", provider: "apple", provider_customer_id: null, provider_subscription_id: "apl:1", status: "active", price_id: null, plan: "entreno", billing: "mes", cancel_at_period_end: false, canceled_at: null, current_period_start: day(-1), current_period_end: day(29), created_at: day(-1), ...o });
const ent = (s: SubscriptionRow) => entitlementsFrom({ profilePlan: "free", role: "free", createdAt: day(-60), subs: [s], now: NOW, betaEndsAt: "2000-01-01T00:00:00Z" });

describe("plan de Apple", () => {
  it("da el mismo acceso que uno de la web, y se sabe que lo administra Apple", () => {
    expect(ent(row())).toMatchObject({ app: true, plan: "entreno", nutrition: false, status: "active", apple: true });
    expect(ent(row({ provider: "stripe", provider_subscription_id: "str:1" }))).toMatchObject({ app: true, plan: "entreno", nutrition: false, apple: false });
    expect(ent(row({ status: "trialing", current_period_end: day(5) }))).toMatchObject({ app: true, nutrition: true, apple: true });
    expect(ent(row({ provider: null }))).toMatchObject({ apple: true }); // select viejo sin provider
  });
  it("Apple reintentando el cobro: sin acceso, pero no se trata como vencido (no se vende otro)", () => {
    expect(ent(row({ status: "past_due", current_period_end: day(-2) }))).toMatchObject({ app: false, status: "past_due", apple: true });
    expect(ent(row({ status: "canceled", current_period_end: day(-2) }))).toMatchObject({ app: false, status: "canceled", apple: false });
  });
  it("sin invitación al anual de la web, sin garantía propia y sin correos del primer pago", () => {
    expect(ent(row({ created_at: day(-40) })).annualUpsell).toBe(false);
    expect(ent(row({ created_at: day(-40), provider: "stripe", provider_subscription_id: "str:1" })).annualUpsell).toBe(true);
    const g = (s: SubscriptionRow) => guaranteeFor({ createdAt: day(-3), subs: [s], request: null, now: NOW }).state;
    expect([g(row()), g(row({ provider: "stripe", provider_subscription_id: "str:1" }))]).toEqual(["no", "disponible"]);
    const f = (s: SubscriptionRow) => firstPaymentStep({ subs: [s], now: NOW, emailReminders: true });
    expect([f(row()), f(row({ provider: "stripe", provider_subscription_id: "str:1" }))]).toEqual([null, "primer_pago_d1"]);
  });
  it("nunca se confunde con otro procesador", () => {
    expect(() => providerOfRow({ provider: "apple" })).toThrow();
    expect(isApplePlan({ provider: "stripe", provider_subscription_id: "str:1" })).toBe(false);
    expect(appleRenews(row({ cancel_at_period_end: true }))).toBe(false);
  });
});
