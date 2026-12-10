import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  cardOf, chargeSavedCard, formEncode, intentOutcome, isPromoOrder, isStripeConfigured, isStripeTestMode, orderFromSubId, parseEvent, payTodayOrder, renewalOrder,
  stripeMode, stripeOfferedTo, stripeSubId, verifyWebhook, type StripePaymentIntent,
} from "./stripe";

const ENV = { STRIPE_SECRET_KEY: "sk_test_x", NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_ENABLED: "1" };
const env = (p: Record<string, string> = {}) => ({ ...ENV, ...p }) as unknown as NodeJS.ProcessEnv;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const pi = (p: Partial<StripePaymentIntent>): StripePaymentIntent => ({ id: "pi_123456789", status: "succeeded", amount: 499, currency: "usd", ...p });

describe("configuración de Stripe", () => {
  it("necesita las tres llaves y STRIPE_ENABLED", () => {
    expect(stripeMode(env())).toBe("all");
    expect(stripeMode(env({ STRIPE_ENABLED: "staff" }))).toBe("staff");
    expect(stripeMode(env({ STRIPE_ENABLED: "0" }))).toBe("off");
    expect(stripeMode(env({ STRIPE_WEBHOOK_SECRET: "" }))).toBe("off");
    expect(isStripeConfigured({} as NodeJS.ProcessEnv)).toBe(false);
  });
  it("en modo staff solo se ofrece al equipo", () => {
    expect(stripeOfferedTo("admin", env({ STRIPE_ENABLED: "staff" }))).toBe(true);
    expect(stripeOfferedTo("free", env({ STRIPE_ENABLED: "staff" }))).toBe(false);
    expect(stripeOfferedTo("free", env())).toBe(true);
  });
  it("reconoce las llaves de prueba", () => {
    expect(isStripeTestMode(env())).toBe(true);
    expect(isStripeTestMode(env({ STRIPE_SECRET_KEY: "sk_live_x" }))).toBe(false);
  });
});

describe("firma del webhook", () => {
  const body = JSON.stringify({ id: "evt_1", type: "payment_intent.succeeded", data: { object: { id: "pi_123456789" } } });
  const sign = (t: number, secret = "whsec_x", raw = body) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;
  it("acepta la firma correcta dentro de 5 minutos", () => {
    expect(verifyWebhook(body, sign(1000), "whsec_x", 1000)).toBe(true);
    expect(verifyWebhook(body, sign(1000), "whsec_x", 1290)).toBe(true);
  });
  it("rechaza firma vieja, otro secreto, cuerpo cambiado o cabecera vacía", () => {
    expect(verifyWebhook(body, sign(1000), "whsec_x", 1400)).toBe(false);
    expect(verifyWebhook(body, sign(1000, "otro"), "whsec_x", 1000)).toBe(false);
    expect(verifyWebhook(`${body} `, sign(1000), "whsec_x", 1000)).toBe(false);
    expect(verifyWebhook(body, null, "whsec_x", 1000)).toBe(false);
    expect(verifyWebhook(body, sign(1000), "", 1000)).toBe(false);
  });
  it("lee el evento", () => {
    expect(parseEvent(body)?.data.object.id).toBe("pi_123456789");
    expect(parseEvent("{}")).toBeNull();
    expect(parseEvent("no")).toBeNull();
  });
});

describe("resultado de un pago", () => {
  it("aprobado con la tarjeta para renovar", () => {
    const r = intentOutcome(pi({ amount_received: 499, payment_method: { id: "pm_1", card: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030, fingerprint: "fp" } } }));
    expect(r).toMatchObject({ state: "approved", amountMinor: 499, currency: "USD", card: { paymentMethodId: "pm_1", brand: "visa", last4: "4242" } });
  });
  it("rechazado con el motivo del banco; en proceso no es aprobación", () => {
    expect(intentOutcome(pi({ status: "requires_payment_method", last_payment_error: { code: "card_declined", decline_code: "insufficient_funds", message: "x" } }))).toMatchObject({ state: "declined", code: "insufficient_funds" });
    expect(intentOutcome(pi({ status: "processing" })).state).toBe("unknown");
    expect(intentOutcome(pi({ status: "requires_action" })).state).toBe("unknown");
    expect(intentOutcome(pi({ status: "requires_payment_method" })).state).toBe("unknown");
  });
  it("tarjeta como id sin expandir", () => {
    expect(cardOf(pi({ payment_method: "pm_9" }))?.paymentMethodId).toBe("pm_9");
    expect(cardOf(pi({ payment_method: null }))).toBeNull();
  });
});

describe("renovación con la tarjeta guardada", () => {
  const args = { customerId: "cus_1", paymentMethodId: "pm_1", amountMinor: 999, order: "bbr-1-20270104-1", userId: "u1" };
  it("manda la orden como Idempotency-Key (repetirla no cobra dos veces) y lee el aprobado", async () => {
    let seen: RequestInit | null = null;
    const r = await chargeSavedCard(args, { env: env(), fetcher: async (_u, init) => { seen = init; return json(200, pi({ amount: 999, amount_received: 999 })); } });
    expect(r.state).toBe("approved");
    expect((seen!.headers as Record<string, string>)["Idempotency-Key"]).toBe("renew-bbr-1-20270104-1");
    expect(String(seen!.body)).toContain("off_session=true");
  });
  it("402 es rechazo con su código; sin respuesta es desconocido (se consulta, no se reintenta)", async () => {
    const d = await chargeSavedCard(args, { env: env(), fetcher: async () => json(402, { error: { message: "Your card was declined.", code: "card_declined", decline_code: "do_not_honor", payment_intent: { id: "pi_x" } } }) });
    expect(d).toMatchObject({ state: "declined", code: "do_not_honor", paymentIntentId: "pi_x" });
    const u = await chargeSavedCard(args, { env: env(), fetcher: async () => { throw new Error("red"); } });
    expect(u.state).toBe("unknown");
  });
});

describe("identificadores", () => {
  it("órdenes y suscripciones", () => {
    expect(payTodayOrder("ab", true)).toBe("bbsp-ab");
    expect(isPromoOrder("bbsp-ab")).toBe(true);
    expect(isPromoOrder("bbs-ab")).toBe(false);
    expect(orderFromSubId(stripeSubId("bbs-ab"))).toBe("bbs-ab");
    expect(orderFromSubId("tlp:x")).toBeNull();
    expect(renewalOrder(7, "2027-01-04T15:00:00.000Z", 2)).toBe("bbr-7-20270104-2");
  });
  it("codifica con la notación de Stripe", () => {
    expect(formEncode({ amount: 499, metadata: { user_id: "u", nada: null }, x: undefined })).toBe("amount=499&metadata%5Buser_id%5D=u");
  });
});
