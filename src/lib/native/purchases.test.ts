// El plugin real de Capacitor es un proxy que responde a cualquier nombre, también a `then`: devolverlo directo de una función
// asíncrona deja la pantalla de compra cargando para siempre.
import { beforeEach, describe, expect, it, vi } from "vitest";

const st = { conf: false, uid: "", buy: null as unknown, log: [] as string[], opt: "", pkgs: [] as unknown[] };
const api: Record<string, (a?: never) => Promise<unknown>> = {
  isConfigured: async () => ({ isConfigured: st.conf }), getAppUserID: async () => ({ appUserID: st.uid }),
  configure: async (o?: { appUserID: string }) => { st.conf = true; st.uid = o!.appUserID; }, logIn: async (o?: { appUserID: string }) => { st.uid = o!.appUserID; },
  purchasePackage: async () => { if (st.buy) throw st.buy; }, purchaseSubscriptionOption: async (a?: { subscriptionOption: { id: string } }) => { st.opt = a!.subscriptionOption.id; },
  getOfferings: async () => ({ current: { availablePackages: st.pkgs } }), syncPurchases: async () => {},
};
vi.mock("@revenuecat/purchases-capacitor", () => ({ Purchases: new Proxy({}, { get: (_t, k: string) => (a: never) => { st.log.push(k); return api[k] ? api[k](a) : new Promise(() => {}); } }) }));
const { buy, catchUp, loadPlans, pickOption } = await import("./purchases");
const o = (userId: string) => ({ store: "apple" as const, half: false, key: "appl_x", userId, redeem: null }), plan = { pkg: {} } as never;
beforeEach(() => { st.buy = null; st.log = []; });

it("compra con la cuenta que está adentro, también si otra persona usó antes el mismo teléfono", async () => {
  expect(await buy(o("ana"), plan)).toBe("listo"); expect(st.uid).toBe("ana");
  expect(await catchUp(o("luis"))).toBe("listo"); expect(st.uid).toBe("luis");
  expect(st.log).not.toContain("then");
});
it("cada respuesta de Apple tiene su mensaje", async () => {
  const r = async (e: unknown) => { st.buy = e; return buy(o("ana"), plan); };
  expect([await r({ code: "1" }), await r({ userCancelled: true }), await r({ code: "20" }), await r({ code: "7" }), await r({ code: 13 }), await r({ code: "10" }), await r(new Error("x"))])
    .toEqual(["cancelado", "cancelado", "pendiente", "otra_cuenta", "otra_cuenta", "error", "error"]);
});

describe("Google Play: la oferta que se muestra es la que se compra", () => {
  const money = (n: number) => ({ formatted: `$${n}`, amountMicros: n * 1e6, currencyCode: "USD" });
  const phase = (n: number, unit: string, value = 1, billingCycleCount: number | null = 1) => ({ billingPeriod: { unit, value, iso8601: "" }, price: money(n), billingCycleCount, recurrenceMode: null, offerPaymentMode: null });
  const opt = (id: string, free: boolean, intro: ReturnType<typeof phase> | null, base = false) => ({ id, isBasePlan: base, isPrepaid: false, installmentsInfo: null, freePhase: free ? phase(0, "WEEK") : null, introPhase: intro, fullPricePhase: phase(9.99, "MONTH", 1, null) }) as never;
  const both = opt("mes:prueba-y-mitad", true, phase(4.99, "MONTH")), free = opt("mes:prueba", true, null), base = opt("mes", false, null, true);
  const google = (half: boolean) => ({ store: "google" as const, key: "goog_x", userId: "ana", half, redeem: null });
  const id = (x: unknown) => (x as { id: string } | null)?.id;

  it("el 50 % solo se ofrece a quien le toca, aunque Google Play lo devuelva", () => {
    expect(id(pickOption([base, free, both], true))).toBe("mes:prueba-y-mitad");
    expect(id(pickOption([base, both, free], false))).toBe("mes:prueba");
    expect(id(pickOption([base, both], false))).toBe("mes");
  });
  it("si ya usó sus ofertas, precio normal; un descuento que no es de un mes, prepago o sin opciones no se ofrece", () => {
    expect(id(pickOption([base], true))).toBe("mes");
    expect(id(pickOption([opt("raro", true, phase(1, "MONTH", 3)), base], true))).toBe("mes");
    expect(id(pickOption([opt("raro2", false, phase(1, "MONTH", 1, 6)), base], true))).toBe("mes");
    expect(pickOption([{ ...(base as object), isPrepaid: true } as never], true)).toBeNull();
    expect(pickOption(null, true)).toBeNull();
  });
  it("carga el precio real de cada fase y compra exactamente esa opción", async () => {
    st.pkgs = [{ product: { identifier: "app.bananaburn.entreno.mes:mes", subscriptionOptions: [base, free, both] } }, { product: { identifier: "otro:mes", subscriptionOptions: [base] } }];
    const plans = await loadPlans(google(true));
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ id: "app.bananaburn.entreno.mes", plan: "entreno", billing: "mes", price: "$9.99", amount: 9.99, freeDays: 7, intro: "$4.99" });
    expect(await buy(google(true), plans[0])).toBe("listo");
    expect(st.opt).toBe("mes:prueba-y-mitad"); expect(st.log).not.toContain("purchasePackage");
    const plain = (await loadPlans(google(false)))[0];
    expect(plain.intro).toBeUndefined(); await buy(google(false), plain); expect(st.opt).toBe("mes:prueba");
  });
});
