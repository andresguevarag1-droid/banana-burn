import { describe, expect, it } from "vitest";
import { processorLabel } from "./pay-provider";

describe("procesador de una fila guardada", () => {
  it("Stripe por su nombre; las filas de antes quedan como historial", () => {
    expect(processorLabel("stripe")).toBe("Stripe");
    for (const p of ["otro", null, undefined]) expect(processorLabel(p)).toBe("Procesador anterior");
  });
});
