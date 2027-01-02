import { describe, expect, it } from "vitest";
import { offerTerms, STORE_COPY } from "@/app/(app)/app/suscripcion/native-offer";
import { translate } from "@/lib/i18n/t";
import { STORE_PRODUCTS, storeProductId, canBuyInApp, redeemUrl } from "./store-products";

const redeem = { entreno: "https://a", completo: "https://b" };
const p = { plan: "entreno", billing: "mes", price: "$9.99", currency: "USD", freeDays: 7, returning: false } as const;

describe("lo que se dice junto al botón (D1: la oferta de la web)", () => {
  it("mensual: 7 días, primer mes al 50 % y luego el precio de Apple", () => {
    expect(offerTerms(p, redeem)).toEqual({ half: true, line: "7 días gratis. Después, tu primer mes cuesta $4.99. Desde el segundo mes, $9.99 al mes.", cta: "Empezar 7 días gratis" });
    expect(offerTerms({ ...p, plan: "completo", price: "$14.99" }, redeem).line).toContain("$7.49");
  });
  it("Google Play: el primer mes con el monto que da la tienda, en cualquier moneda", () => {
    expect(offerTerms({ ...p, price: "₡5,200", currency: "CRC", intro: "₡2,600" }, null)).toEqual({ half: true, line: "7 días gratis. Después, tu primer mes cuesta ₡2,600. Desde el segundo mes, ₡5,200 al mes.", cta: "Empezar 7 días gratis" });
  });
  it("cada tienda habla de sí misma, y todo está en inglés", () => {
    for (const x of Object.values(STORE_COPY.google)) { expect(x).not.toMatch(/apple|iphone/i); expect(translate("en-US", x)).not.toBe(x); }
    for (const x of Object.values(STORE_COPY.apple)) { expect(x).not.toMatch(/google|android/i); expect(translate("en-US", x)).not.toBe(x); }
  });
  it("en otra moneda no se inventa el monto", () => {
    const { line } = offerTerms({ ...p, price: "MXN 199", currency: "MXN" }, redeem);
    expect(line).toBe("7 días gratis. Después, tu primer mes va al 50 %. Desde el segundo mes, MXN 199 al mes.");
    expect(line).not.toContain("$4.99");
  });
  it("sin derecho al 50 %, anual o quien ya tuvo un plan de Apple: compra normal, sin prometer nada", () => {
    expect(offerTerms(p, null)).toMatchObject({ half: false, line: "7 días gratis. Después, $9.99 al mes." });
    expect(offerTerms({ ...p, billing: "anual", price: "$59.99" }, redeem)).toMatchObject({ half: false, line: "7 días gratis. Después, $59.99 al año." });
    expect(offerTerms({ ...p, freeDays: 0, returning: true }, redeem)).toEqual({ half: false, line: "$9.99 al mes, desde hoy.", cta: "Suscribirme" });
  });
});

describe("a quién se le vende", () => {
  const e = (o: object) => canBuyInApp({ access: "none", status: "none", charge: null, fromSubscription: false, ...o } as never);
  it("sin plan o en sus días gratis: sí", () => { expect([e({}), e({ access: "trial" }), e({ status: "expired" }), e({ status: "canceled" })]).toEqual([true, true, true, true]); });
  it("ya paga, tiene un cobro en camino, un regalo o es del equipo: no", () => {
    for (const o of [{ access: "subscription", fromSubscription: true, status: "active" }, { status: "past_due" }, { access: "comp" }, { access: "staff" }, { access: "manual" }, { access: "demo" },
      ...["programado", "procesando", "reintento"].map((phase) => ({ access: "trial", charge: { phase } }))]) expect(e(o), JSON.stringify(o)).toBe(false);
  });
});

it("los cuatro productos y el enlace de canje", () => {
  for (const [id, x] of Object.entries(STORE_PRODUCTS)) expect(storeProductId(x.plan, x.billing)).toBe(id);
  expect(redeemUrl("123", "PRIMERMES")).toBe("https://apps.apple.com/redeem?ctx=offercodes&id=123&code=PRIMERMES");
});
