import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { engineDetail } from "@/lib/monitor/report";

describe("formulario de la tarjeta: carga antes y no tumba la pantalla (27 dic 2026)", () => {
  const w = readFileSync("src/app/bienvenida/wizard.tsx", "utf8");
  it("la pantalla de pago se monta escondida durante el primer minuto y se cuenta como vista solo al mostrarla", () => {
    expect(w).toContain("{step === STEPS && cardRequired && (<div data-pay-step inert={payHidden}");
    expect(w).toContain("<CardForm shown={!payHidden}");
    expect(w).toContain("!(cardRequired && payHidden) && (payments || demo)) track(\"card_form_view\"");
  });
  it("el formulario va dentro de su propio límite de errores", () => {
    expect(readFileSync("src/components/pagos/card-form.tsx", "utf8")).toContain("<CardBoundary paying={() => paying.current} onFail");
  });
  it("si stripe.js no baja, la promesa fallida no se queda guardada", () => {
    expect(readFileSync("src/components/pagos/stripe-pay.tsx", "utf8")).toContain("stripePromise = null; throw e;");
  });
  it("el log lleva el detalle solo si es un mensaje del motor de JavaScript", () => {
    expect(engineDetail("Cannot read properties of null (reading 'parentNode')")).toBe("Cannot read properties of null (reading 'parentNode')");
    expect(engineDetail("e.resolve is not a function")).toBe("e.resolve is not a function");
    expect(engineDetail("Ana Pérez no se pudo guardar")).toBeNull();
    expect(engineDetail("Failed to fetch perfil de Ana")).toBeNull();
  });
});
