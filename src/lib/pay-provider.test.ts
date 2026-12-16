import { describe, expect, it } from "vitest";
import { providerOfRow } from "./pay-provider";

describe("procesador de una fila guardada", () => {
  it("lee el de la fila; sin dato, ONVO (el valor por defecto de la base)", () => {
    expect(providerOfRow({ provider: "stripe" })).toBe("stripe");
    expect(providerOfRow({ provider: "tilopay" })).toBe("tilopay");
    expect(providerOfRow({ provider: "onvo" })).toBe("onvo");
    expect(providerOfRow({})).toBe("onvo");
    expect(providerOfRow(null)).toBe("onvo");
  });
});
