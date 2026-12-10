import { describe, expect, it } from "vitest";
import { normCountry, providerFor } from "./pay-provider";

describe("procesador según el país", () => {
  it("sin Tilopay encendido, siempre ONVO (como hoy)", () => {
    expect(providerFor({ country: "CO", tilopayReady: false })).toBe("onvo");
    expect(providerFor({ country: "GT", override: "tilopay", tilopayReady: false })).toBe("onvo");
  });
  it("Costa Rica va con ONVO; Colombia y Guatemala con Tilopay", () => {
    expect(providerFor({ country: "CR", tilopayReady: true })).toBe("onvo");
    expect(providerFor({ country: "co", tilopayReady: true })).toBe("tilopay");
    expect(providerFor({ country: "GT", tilopayReady: true })).toBe("tilopay");
  });
  it("sin país por IP usa el de la bienvenida; sin ninguno, ONVO", () => {
    expect(providerFor({ country: null, profileCountry: "CO", tilopayReady: true })).toBe("tilopay");
    expect(providerFor({ country: "XX", profileCountry: "CR", tilopayReady: true })).toBe("onvo");
    expect(providerFor({ country: undefined, profileCountry: null, tilopayReady: true })).toBe("onvo");
  });
  it("la elección de la persona manda, y lo que no es un procesador se ignora", () => {
    expect(providerFor({ country: "CR", override: "tilopay", tilopayReady: true })).toBe("tilopay");
    expect(providerFor({ country: "CO", override: "onvo", tilopayReady: true })).toBe("onvo");
    expect(providerFor({ country: "CO", override: "stripe", tilopayReady: true })).toBe("tilopay");
  });
  it("staff en Costa Rica puede forzar Tilopay para probarlo", () => {
    expect(providerFor({ country: "CR", profileCountry: "CR", override: "tilopay", tilopayReady: true })).toBe("tilopay");
  });
  it("normaliza el país", () => {
    expect(normCountry(" cr ")).toBe("CR");
    expect(normCountry("T1")).toBeNull();
    expect(normCountry("COL")).toBeNull();
    expect(normCountry(5)).toBeNull();
  });
});

describe("Stripe (0081)", () => {
  it("con Stripe encendido va a Stripe en todos los países, Costa Rica y país desconocido incluidos", () => {
    expect(providerFor({ country: "CO", tilopayReady: true, stripeReady: true })).toBe("stripe");
    expect(providerFor({ country: "US", tilopayReady: false, stripeReady: true })).toBe("stripe");
    expect(providerFor({ country: "CR", tilopayReady: true, stripeReady: true })).toBe("stripe");
    expect(providerFor({ country: null, tilopayReady: true, stripeReady: true })).toBe("stripe");
    expect(providerFor({ country: "CR", tilopayReady: false, stripeReady: true })).toBe("stripe");
  });
  it("con Stripe encendido, quien elige ONVO (tarjeta de Costa Rica) sigue pudiendo pagar con ONVO", () => {
    expect(providerFor({ country: "CR", override: "onvo", tilopayReady: false, stripeReady: true })).toBe("onvo");
  });
  it("sin Stripe, Costa Rica y país desconocido siguen con ONVO", () => {
    expect(providerFor({ country: "CR", tilopayReady: true, stripeReady: false })).toBe("onvo");
    expect(providerFor({ country: null, tilopayReady: true, stripeReady: false })).toBe("onvo");
  });
  it("sin Stripe, todo como antes; la elección de la persona manda solo si ese procesador está encendido", () => {
    expect(providerFor({ country: "CO", tilopayReady: true, stripeReady: false })).toBe("tilopay");
    expect(providerFor({ country: "CO", override: "stripe", tilopayReady: true, stripeReady: false })).toBe("tilopay");
    expect(providerFor({ country: "CR", override: "stripe", tilopayReady: false, stripeReady: true })).toBe("stripe");
    expect(providerFor({ country: "CO", override: "onvo", tilopayReady: false, stripeReady: true })).toBe("onvo");
  });
});

