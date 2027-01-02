// 30 dic 2026: 5 personas llegaron a "7 días gratis" y ninguna guardó la tarjeta. La pantalla no tenía las ayudas del pago de hoy.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PhotoUpsell, PlanPicker } from "@/components/pagos/plan-picker";

const pay = readFileSync("src/components/pagos/stripe-pay.tsx", "utf8");
const save = pay.slice(pay.indexOf("function SaveInner("), pay.indexOf("export function StripeOncePay"));
const wizard = readFileSync("src/app/bienvenida/wizard.tsx", "utf8");
const noop = () => {};

describe("guardar la tarjeta para los 7 días gratis", () => {
  it("dice qué falta, lleva al campo y ofrece Apple Pay, Google Pay y Link con las condiciones antes", () => {
    expect(save).toContain("Completa los datos de tu tarjeta");
    expect(save).toContain("scrollIntoView");
    expect(save.indexOf("{express && consentText}")).toBeLessThan(save.indexOf("<ExpressCheckoutElement"));
    expect(save).toContain("{!express && consentText}");
    expect(save).toContain("options={expressOpts}");
  });
  it("antes de la tarjeta solo va el plan con $0; sumar nutrición y el entreno van debajo del botón", () => {
    const h = renderToStaticMarkup(createElement(PlanPicker, { value: { plan: "entreno", billing: "mes" }, onChange: noop, promo: true, compact: true, trialDay: "6 de enero" }));
    expect(h).toContain("$0"); expect(h).toContain("6 de enero"); expect(h).toContain("$4.99"); expect(h).toContain("$9.99");
    expect(h).not.toContain("pago-sumar-foto");
    expect(wizard.indexOf("stripeTrial={!!socio}")).toBeLessThan(wizard.indexOf("<PhotoUpsell"));
  });
  it("sumar nutrición muestra los dos precios", () => {
    const h = renderToStaticMarkup(createElement(PhotoUpsell, { value: { plan: "entreno", billing: "mes" }, onChange: noop, trialDay: "6 de enero" }));
    expect(h).toContain("$7.49"); expect(h).toContain("$14.99");
  });
});
