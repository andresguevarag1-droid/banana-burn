import { describe, expect, it } from "vitest";
import { SOCIOS, socioLanding, socioOf, socioTrialEnd, trialBlockFor, whatsappMessage } from "./socios";

describe("socios (alianza H2U)", () => {
  it("reconoce el socio sin importar mayúsculas y rechaza lo desconocido", () => {
    expect(socioOf("h2u")?.name).toBe("H2U");
    expect(socioOf(" H2U ")?.id).toBe("h2u");
    expect(socioOf("otro")).toBeNull();
    expect(socioOf(undefined)).toBeNull();
  });

  it("un socio con fecha vencida ya no vale", () => {
    const s = SOCIOS.h2u;
    const old = s.until;
    s.until = "2026-01-01T00:00:00Z";
    try { expect(socioOf("h2u", new Date("2026-12-13T00:00:00Z"))).toBeNull(); } finally { s.until = old; }
  });

  it("el enlace manda al cuestionario con su utm", () => {
    expect(socioLanding(SOCIOS.h2u)).toBe("/empezar?utm_source=h2u&utm_medium=whatsapp&utm_campaign=h2u_7dias");
  });

  it("la prueba dura 7 días desde que guarda la tarjeta", () => {
    const from = new Date("2026-12-13T15:00:00Z");
    expect(socioTrialEnd(SOCIOS.h2u, from).toISOString()).toBe("2026-12-20T15:00:00.000Z");
  });

  it("solo cuentas nuevas, sin plan ni prueba de socio", () => {
    const socio = SOCIOS.h2u;
    expect(trialBlockFor({ socio, subs: [], hadSocioTrial: false })).toBeNull();
    // Un pago que se abrió y nunca se pagó no cuenta como plan.
    expect(trialBlockFor({ socio, subs: [{ status: "incomplete" }], hadSocioTrial: false })).toBeNull();
    expect(trialBlockFor({ socio, subs: [{ status: "active" }], hadSocioTrial: false })).toBe("ya_tuvo_plan");
    expect(trialBlockFor({ socio, subs: [{ status: "canceled" }], hadSocioTrial: false })).toBe("ya_tuvo_plan");
    expect(trialBlockFor({ socio, subs: [], hadSocioTrial: true })).toBe("ya_uso_prueba");
    expect(trialBlockFor({ socio: null, subs: [], hadSocioTrial: false })).toBe("sin_socio");
  });

  it("el mensaje de WhatsApp dice el enlace, que hoy no se cobra y cuánto se cobra después", () => {
    const m = whatsappMessage(SOCIOS.h2u);
    expect(m).toContain("https://bananaburn.app/h2u");
    expect(m).toContain("Hoy no se cobra nada");
    expect(m).toContain("$4.99");
    expect(m).toContain("$9.99");
    expect(m).toContain("día 8");
  });
});
