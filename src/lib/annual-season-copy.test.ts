import { describe, expect, it } from "vitest";
import { offer } from "@/lib/offer";
import { ANNUAL_SEASON_NOTE } from "@/lib/plans";
import { faq } from "@/app/(marketing)/content";

// Desde la Temporada 2 (4 de enero de 2027, 0080) las temporadas vienen en todos los planes pagos: lo dicen precios, la
// oferta y las preguntas frecuentes, y ya nadie dice que solo el anual la incluye.
describe("copy de las temporadas incluidas en el plan", () => {
  it("la oferta lo dice antes y después del lanzamiento", () => {
    for (const d of ["2026-10-24T12:00:00Z", "2027-02-01T12:00:00Z"]) {
      const intro = offer(new Date(d)).pricingIntro(17);
      expect(intro).toMatch(/Todos los planes incluyen la Temporada 2/);
      expect(intro).not.toMatch(/1 temporada deportiva gratis/);
    }
  });
  it("las preguntas frecuentes lo explican sin marcas registradas", () => {
    const all = JSON.stringify(faq(new Date("2026-10-24T12:00:00Z")));
    expect(all).toMatch(/vienen incluidas en todos los planes/);
    expect(all).not.toMatch(/1 temporada deportiva gratis|incluye 1 gratis/);
    expect(all).not.toMatch(/crossfit|—/i);
    expect(ANNUAL_SEASON_NOTE).toBe("Incluye la Temporada 2");
  });
});
