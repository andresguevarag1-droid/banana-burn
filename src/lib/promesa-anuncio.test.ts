import { describe, expect, it } from "vitest";
import { adPromise } from "./promesa-anuncio";

describe("adPromise (#374)", () => {
  it("sin anuncio no cambia nada", () => {
    expect(adPromise(null, "reto_levantarse")).toBeNull();
    expect(adPromise("google", "reto_levantarse")).toBeNull();
  });
  it("cada anuncio actual cae en su promesa", () => {
    expect(adPromise("meta", "reto_levantarse")).toBe("reto");
    expect(adPromise("meta", "us_reto_levantarse")).toBe("reto");
    expect(adPromise("meta", "reto_calorias_foto")).toBe("comida");
    expect(adPromise("meta", "test_60s_int")).toBe("reto");
    expect(adPromise("meta", "reto_un_pie")).toBe("reto");
    expect(adPromise("meta", "condo_coach_banana")).toBe("condominio");
    expect(adPromise("meta", "entrena_desde_499")).toBe("garantia");
    expect(adPromise("meta", "cuesta_enero")).toBe("garantia");
    expect(adPromise("meta", "no_esperes_enero")).toBe("enero");
    expect(adPromise("meta", "y_si_7_dias")).toBe("perdido");
  });
  it("un anuncio que no se reconoce recibe la promesa neutra", () => {
    expect(adPromise("meta", "algo_nuevo")).toBe("neutra");
    expect(adPromise("Instagram", "")).toBe("neutra");
  });
});

describe("promesa del enlace de H2U (0082)", () => {
  it("el enlace de WhatsApp de H2U muestra su regalo", () => {
    expect(adPromise("h2u", "h2u_7dias")).toBe("h2u");
    expect(adPromise("H2U", null)).toBe("h2u");
  });
});
