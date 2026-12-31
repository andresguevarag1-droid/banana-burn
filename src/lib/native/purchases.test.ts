// El plugin real de Capacitor es un proxy que responde a cualquier nombre, también a `then`: devolverlo directo de una función
// asíncrona deja la pantalla de compra cargando para siempre.
import { beforeEach, expect, it, vi } from "vitest";

const st = { conf: false, uid: "", buy: null as unknown, log: [] as string[] };
const api: Record<string, (a?: never) => Promise<unknown>> = {
  isConfigured: async () => ({ isConfigured: st.conf }), getAppUserID: async () => ({ appUserID: st.uid }),
  configure: async (o?: { appUserID: string }) => { st.conf = true; st.uid = o!.appUserID; }, logIn: async (o?: { appUserID: string }) => { st.uid = o!.appUserID; },
  purchasePackage: async () => { if (st.buy) throw st.buy; }, syncPurchases: async () => {},
};
vi.mock("@revenuecat/purchases-capacitor", () => ({ Purchases: new Proxy({}, { get: (_t, k: string) => (a: never) => { st.log.push(k); return api[k] ? api[k](a) : new Promise(() => {}); } }) }));
const { buy, catchUp } = await import("./purchases");
const o = (userId: string) => ({ key: "appl_x", userId, redeem: null }), plan = { pkg: {} } as never;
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
