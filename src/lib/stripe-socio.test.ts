// 0082 (prueba de un socio, H2U): guardar la tarjeta sin cobrar con un SetupIntent de Stripe.
import { describe, expect, it } from "vitest";
import { createTrialSetupIntent, getSetupIntent, isTrialOrder, orderFromSubId, setupCardOf, stripeSubId, trialOrder } from "./stripe";

const env = { STRIPE_SECRET_KEY: "sk_test_x", NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_ENABLED: "1" } as unknown as NodeJS.ProcessEnv;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("SetupIntent de la prueba de socio", () => {
  it("guarda la tarjeta para cobrar después (off_session), sin monto, con la orden como Idempotency-Key", async () => {
    let url = "", seen: RequestInit | null = null;
    const si = await createTrialSetupIntent({ customerId: "cus_1", order: "bbt-ab", userId: "u1", plan: "entreno", billing: "mes", socio: "h2u" }, {
      env, fetcher: async (u, init) => { url = u; seen = init; return json(200, { id: "seti_123456789", status: "requires_payment_method", client_secret: "seti_123456789_secret_x" }); },
    });
    expect(url).toBe("https://api.stripe.com/v1/setup_intents");
    const body = String(seen!.body);
    expect(body).toContain("usage=off_session");
    expect(body).toContain("metadata%5Bkind%5D=prueba_socio");
    expect(body).toContain("metadata%5Bsocio%5D=h2u");
    expect(body).not.toContain("amount=");
    expect((seen!.headers as Record<string, string>)["Idempotency-Key"]).toBe("si-bbt-ab");
    expect(si.client_secret).toContain("secret");
  });

  it("consulta con la tarjeta expandida y saca su huella (una prueba por tarjeta)", async () => {
    let url = "";
    const si = await getSetupIntent("seti_123456789", { env, fetcher: async (u) => { url = u; return json(200, { id: "seti_123456789", status: "succeeded", payment_method: { id: "pm_1", card: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030, fingerprint: "fp_abc" } } }); } });
    expect(url).toContain("expand[]=payment_method");
    expect(setupCardOf(si)).toMatchObject({ paymentMethodId: "pm_1", last4: "4242", fingerprint: "fp_abc" });
    expect(setupCardOf({ id: "seti_x", status: "succeeded", payment_method: null })).toBeNull();
  });

  it("la orden de la prueba se reconoce en la suscripción", () => {
    expect(trialOrder("ab")).toBe("bbt-ab");
    expect(isTrialOrder(orderFromSubId(stripeSubId("bbt-ab")))).toBe(true);
    expect(isTrialOrder(orderFromSubId(stripeSubId("bbs-ab")))).toBe(false);
    expect(isTrialOrder(null)).toBe(false);
  });
});
