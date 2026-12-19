import { describe, expect, it } from "vitest";
import { offer } from "@/lib/offer";
import { ANNUAL_SEASON_NOTE } from "@/lib/plans";
import { faq } from "@/app/(marketing)/content";

// 19 dic 2026: las temporadas dejan de venir en el plan. El Modo deporte (contenido de la Temporada 2) es un extra
// mensual de US$2.99 sin fechas. Oferta, precios y preguntas frecuentes lo dicen así y ya nadie promete temporadas incluidas.
describe("copy del Modo deporte (extra mensual)", () => {
  it("la oferta lo ofrece como extra, antes y después del lanzamiento", () => {
    for (const d of ["2026-10-24T12:00:00Z", "2027-02-01T12:00:00Z"]) {
      const intro = offer(new Date(d)).pricingIntro(17);
      expect(intro).toMatch(/Modo deporte por US\$2\.99 al mes/);
      expect(intro).not.toMatch(/incluyen la Temporada 2|1 temporada deportiva gratis/);
    }
  });
  it("las preguntas frecuentes lo explican sin marcas registradas", () => {
    const all = JSON.stringify(faq(new Date("2026-10-24T12:00:00Z")));
    expect(all).toMatch(/Modo deporte se suma a cualquier plan por US\$2\.99 al mes/);
    expect(all).not.toMatch(/vienen incluidas en todos los planes|1 temporada deportiva gratis|incluye 1 gratis/);
    expect(all).not.toMatch(/crossfit|—/i);
    expect(ANNUAL_SEASON_NOTE).toBe("Suma el Modo deporte cuando quieras");
  });
});
