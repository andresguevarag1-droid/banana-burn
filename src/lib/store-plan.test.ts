import { describe, expect, it } from "vitest";
import { entitlementsFrom, type SubscriptionRow } from "./entitlements";
import { guaranteeFor } from "./garantia";
import { providerOfRow } from "./pay-provider";
import { firstPaymentStep } from "./primer-pago";
import { renderToStaticMarkup } from "react-dom/server";
import { StorePlanCard } from "@/app/(app)/app/suscripcion/store-plan-card";
import { storeRenews, isStorePlan } from "./store-plan";

const NOW = new Date("2027-01-10T12:00:00Z"), day = (n: number) => new Date(NOW.getTime() + n * 864e5).toISOString();
const row = (o: Partial<SubscriptionRow> = {}): SubscriptionRow => ({ id: 1, user_id: "u", provider: "apple", provider_customer_id: null, provider_subscription_id: "apl:1", status: "active", price_id: null, plan: "entreno", billing: "mes", cancel_at_period_end: false, canceled_at: null, current_period_start: day(-1), current_period_end: day(29), created_at: day(-1), ...o });
const ent = (s: SubscriptionRow) => entitlementsFrom({ profilePlan: "free", role: "free", createdAt: day(-60), subs: [s], now: NOW, betaEndsAt: "2000-01-01T00:00:00Z" });

describe("plan de Apple", () => {
  it("da el mismo acceso que uno de la web, y se sabe que lo administra Apple", () => {
    expect(ent(row())).toMatchObject({ app: true, plan: "entreno", nutrition: false, status: "active", store: "apple" });
    expect(ent(row({ provider: "stripe", provider_subscription_id: "str:1" }))).toMatchObject({ app: true, plan: "entreno", nutrition: false, store: undefined });
    expect(ent(row({ status: "trialing", current_period_end: day(5) }))).toMatchObject({ app: true, nutrition: true, store: "apple" });
    expect(ent(row({ provider: null }))).toMatchObject({ store: "apple" }); // select viejo sin provider
  });
  it("Apple reintentando el cobro: sin acceso, pero no se trata como vencido (no se vende otro)", () => {
    expect(ent(row({ status: "past_due", current_period_end: day(-2) }))).toMatchObject({ app: false, status: "past_due", store: "apple" });
    expect(ent(row({ status: "canceled", current_period_end: day(-2) }))).toMatchObject({ app: false, status: "canceled", store: undefined });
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
    expect(isStorePlan({ provider: "stripe", provider_subscription_id: "str:1" })).toBe(false);
    expect(storeRenews(row({ cancel_at_period_end: true }))).toBe(false);
  });
});

it("plan de Google Play: mismo trato, y cada app nombra solo a su tienda", () => {
  const g = row({ provider: "google", provider_subscription_id: "gpl:1" });
  expect(ent(g)).toMatchObject({ app: true, store: "google", annualUpsell: false });
  expect(ent(row({ provider: null, provider_subscription_id: "gpl:1" }))).toMatchObject({ store: "google" });
  expect(() => providerOfRow({ provider: "google" })).toThrow();
  expect(storeRenews(g)).toBe(true);
  const html = (store: "apple" | "google", platform: "web" | "ios" | "android", locale?: "en-US") => (["active", "canceling", "past_due"] as const).map((status) => renderToStaticMarkup(StorePlanCard({ store, platform, status, locale })!)).join();
  expect(html("google", "ios")).not.toMatch(/google|android|play\./i);
  expect(html("apple", "android")).not.toMatch(/apple|iphone/i);
  expect(html("google", "android")).toContain("play.google.com/store/account/subscriptions?package=app.bananaburn");
  for (const s of ["apple", "google"] as const) expect(html(s, "web")).toContain(s === "apple" ? "Apple" : "Google Play");
  for (const x of [html("google", "web", "en-US"), html("google", "ios", "en-US")]) expect(x).not.toMatch(/ tu |Revisa|cobra/);
});
