import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  __setTilopayFetch, amountText, apiToken, chargeSavedCard, consultOrder, isTilopayConfigured,
  readCharge, readConsult, renewalOrderNumber, tilopayMode, trialOrderNumber,
} from "./tilopay";
import { RENEWAL_MAX_ATTEMPTS, renewalNext } from "./tilopay-renewal";

const ENV = { TILOPAY_API_USER: "u", TILOPAY_API_PASSWORD: "p", TILOPAY_KEY: "k", TILOPAY_ENABLED: "1" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("configuración de Tilopay", () => {
  it("necesita las cuatro variables y TILOPAY_ENABLED=1", () => {
    expect(isTilopayConfigured(ENV as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(isTilopayConfigured({ ...ENV, TILOPAY_ENABLED: "0" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isTilopayConfigured({ ...ENV, TILOPAY_KEY: "" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isTilopayConfigured({} as unknown as NodeJS.ProcessEnv)).toBe(false);
  });
});

describe("modo staff (TILOPAY_ENABLED=staff)", () => {
  const env = (enabled: string) => ({ ...ENV, TILOPAY_ENABLED: enabled }) as unknown as NodeJS.ProcessEnv;
  it("lee el modo", () => {
    expect(tilopayMode(env("1"))).toBe("all");
    expect(tilopayMode(env("staff"))).toBe("staff");
    expect(tilopayMode(env("STAFF"))).toBe("staff");
    expect(tilopayMode(env("0"))).toBe("off");
    expect(tilopayMode({ TILOPAY_ENABLED: "staff" } as unknown as NodeJS.ProcessEnv)).toBe("off");
  });
});

describe("cliente REST (fetch simulado)", () => {
  const calls: { url: string; body: Record<string, unknown>; auth: string | null }[] = [];
  let replies: Response[] = [];
  beforeEach(() => {
    Object.assign(process.env, ENV);
    calls.length = 0;
    replies = [];
    __setTilopayFetch(async (input, init) => {
      calls.push({ url: String(input), body: JSON.parse(String(init?.body ?? "{}")), auth: new Headers(init?.headers).get("authorization") });
      const r = replies.shift();
      if (!r) throw new Error("sin respuesta simulada");
      return r;
    });
  });
  afterEach(() => __setTilopayFetch(null));

  it("pide el token una sola vez y lo reutiliza", async () => {
    replies.push(json(200, { access_token: "tok1", token_type: "bearer", expires_in: 86400 }));
    expect(await apiToken()).toBe("tok1");
    expect(await apiToken()).toBe("tok1");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://app.tilopay.com/api/v1/login");
    expect(calls[0].body).toEqual({ apiuser: "u", password: "p" });
  });

  it("renueva el token si vence", async () => {
    replies.push(json(200, { access_token: "a", expires_in: 700 }), json(200, { access_token: "b", expires_in: 700 }));
    const t0 = Date.now();
    expect(await apiToken(t0)).toBe("a");
    expect(await apiToken(t0 + 200_000)).toBe("b");
  });

  it("login fallido lanza error", async () => {
    replies.push(json(401, { message: "no" }));
    await expect(apiToken()).rejects.toThrow(/login/);
  });


  it("cobro aprobado", async () => {
    replies.push(json(200, { access_token: "t", expires_in: 86400 }), json(200, { type: "200", response: "1", description: "Transacción aprobada", auth: "123", tilopayTransaction: "999" }));
    const r = await chargeSavedCard({ token: "tok_tarjeta_1", email: "a@b.co", amountMinor: 999, orderNumber: "bbt-1-1" });
    expect(r).toEqual({ state: "approved", auth: "123", transactionId: "999", description: "Transacción aprobada" });
    expect(calls[1].url).toBe("https://app.tilopay.com/api/v1/processRecurrentPayment");
    expect(calls[1].body).toEqual({ key: "k", amount: "9.99", currency: "USD", orderNumber: "bbt-1-1", capture: "1", email: "a@b.co", card: "tok_tarjeta_1" });
  });

  it("cobro rechazado (respuesta 200 con otro código o un 4xx)", async () => {
    replies.push(json(200, { access_token: "t", expires_in: 86400 }), json(200, { response: "0", description: "Fondos insuficientes" }));
    expect((await chargeSavedCard({ token: "tok_tarjeta_1", email: "a@b.co", amountMinor: 999, orderNumber: "o1" })).state).toBe("declined");
    replies.push(json(400, { type: "400", message: "Tarjeta inválida" }));
    const r = await chargeSavedCard({ token: "tok_tarjeta_1", email: "a@b.co", amountMinor: 999, orderNumber: "o2" });
    expect(r.state).toBe("declined");
  });

  it("tiempo agotado, 5xx o llave mala = por confirmar (nunca rechazo ni aprobado)", async () => {
    replies.push(json(200, { access_token: "t", expires_in: 86400 }), json(502, { message: "gateway" }));
    expect((await chargeSavedCard({ token: "tok_tarjeta_1", email: "a@b.co", amountMinor: 999, orderNumber: "o1" })).state).toBe("unknown");
    replies.push(json(403, { message: "key" }));
    expect((await chargeSavedCard({ token: "tok_tarjeta_1", email: "a@b.co", amountMinor: 999, orderNumber: "o2" })).state).toBe("unknown");
    // Red caída (sin respuesta simulada = el fetch lanza).
    expect((await chargeSavedCard({ token: "tok_tarjeta_1", email: "a@b.co", amountMinor: 999, orderNumber: "o3" })).state).toBe("unknown");
  });

  it("token vencido (401): pide uno nuevo y reintenta una vez", async () => {
    replies.push(json(200, { access_token: "viejo", expires_in: 86400 }), json(401, {}), json(200, { access_token: "nuevo", expires_in: 86400 }), json(200, { response: "1" }));
    expect((await chargeSavedCard({ token: "tok_tarjeta_1", email: "a@b.co", amountMinor: 999, orderNumber: "o1" })).state).toBe("approved");
    expect(calls[3].auth).toBe("bearer nuevo");
  });

  it("consulta que no se entiende = unknown", async () => {
    replies.push(json(200, { access_token: "t", expires_in: 86400 }), json(200, { algo: "raro" }));
    expect(await consultOrder("o1")).toMatchObject({ state: "unknown", why: "sin_orden" });
    replies.push(json(500, {}));
    expect(await consultOrder("o1")).toEqual({ state: "unknown", why: "tilopay_500" });
  });

  it("consulta: manda merchantId como en la documentación de Tilopay (#296)", async () => {
    replies.push(json(200, { access_token: "t", expires_in: 86400 }), json(200, { type: "200", response: [{ orderNumber: "o1", code: "1", response: "Transacción aprobada", amount: "89.99", currency: "USD", card: "411111XXXXXX1111" }] }));
    const r = await consultOrder("o1");
    expect(r).toEqual({ state: "approved", amountMinor: 8999, currency: "USD", token: null });
    expect(calls.at(-1)?.body).toMatchObject({ orderNumber: "o1", merchantId: "" });
  });
});

describe("lecturas puras", () => {
  it("readCharge", () => {
    expect(readCharge({ response: 1 }).state).toBe("approved");
    expect(readCharge({ response: "2", description: "x" })).toEqual({ state: "declined", description: "x" });
    expect(readCharge({}).state).toBe("unknown");
    expect(readCharge(null).state).toBe("unknown");
  });

  it("readConsult acepta formas razonables y exige la misma orden", () => {
    expect(readConsult({ response: [{ orderNumber: "o1", code: "1", amount: "9.99", currency: "usd", crd: "tok_abcdefgh" }] }, "o1")).toEqual({ state: "approved", amountMinor: 999, currency: "USD", token: "tok_abcdefgh" });
    expect(readConsult({ response: { order: "o1", estado: "rechazada" } }, "o1")).toEqual({ state: "declined", code: "rechazada" });
    expect(readConsult({ response: [{ orderNumber: "otra", code: "1" }] }, "o1")).toMatchObject({ state: "unknown" });
    expect(readConsult({ orderNumber: "o1", code: "pendiente" }, "o1")).toMatchObject({ state: "unknown" });
    // Cualquier código numérico distinto de "1" es un rechazo del banco, con su código para el motivo.
    expect(readConsult({ response: [{ orderNumber: "o1", code: "51" }] }, "o1")).toEqual({ state: "declined", code: "51" });
    // `card` en la consulta son dígitos de la tarjeta: nunca se toman como token.
    expect(readConsult({ response: [{ orderNumber: "o1", code: "1", card: "411111XXXXXX1111" }] }, "o1")).toMatchObject({ token: null });
  });




  it("montos y números de orden", () => {
    expect(amountText(999)).toBe("9.99");
    expect(amountText(8999)).toBe("89.99");
    const t = trialOrderNumber("trial:3f2b1c4d-1111-4222-8333-444455556666", 2);
    expect(t).toBe("bbt-3f2b1c4d111142228333444455556666-2");
    expect(t.length).toBeLessThan(50);
    expect(trialOrderNumber("trial:3f2b1c4d-1111-4222-8333-444455556666", 2)).toBe(t);
    expect(renewalOrderNumber(42, "2026-12-01T10:00:00.000Z", 1)).toBe("bbr-42-20261201-1");
  });
});

describe("renovaciones", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  it("aprobada renueva", () => expect(renewalNext(1, "approved", now)).toEqual({ do: "renewed" }));
  it("rechazada: past_due y reintento mañana, hasta 3 intentos; después se cancela", () => {
    expect(renewalNext(1, "declined", now)).toEqual({ do: "retry", status: "past_due", nextAt: "2026-12-02T12:00:00.000Z" });
    expect(renewalNext(2, "sin_tarjeta", now).do).toBe("retry");
    expect(renewalNext(RENEWAL_MAX_ATTEMPTS, "declined", now)).toEqual({ do: "cancel" });
  });
  it("sin respuesta: espera una hora y consulta (no se reintenta a ciegas)", () => {
    expect(renewalNext(3, "unknown", now)).toEqual({ do: "wait", nextAt: "2026-12-01T13:00:00.000Z" });
  });
});
