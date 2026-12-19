import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TemporadasLanding from "@/app/(marketing)/temporadas/page";
import { SEASONS_T2, SPORTS } from "@/lib/seasons";

// 19 dic 2026: /temporadas vende el Modo deporte, un extra mensual sin fechas, con Quema primero.
describe("oferta pública del Modo deporte", () => {
  it("cada deporte con su enlace para activarlo, el precio mensual y sin fechas oficiales", () => {
    const html = renderToStaticMarkup(<TemporadasLanding />);
    for (const s of SEASONS_T2) {
      expect(html).toContain(`href="/app/temporadas/${s.slug}"`);
      expect(html).toContain(`Activar ${SPORTS[s.sport].mode}`);
    }
    expect(html.indexOf("Activar Modo Quema")).toBeLessThan(html.indexOf("Activar Modo Running"));
    expect(html).toContain("US$2.99");
    expect(html).not.toMatch(/Incluida en tu plan|pago único|1 temporada deportiva gratis|Va en la semana/);
  });
  it("es igual en cualquier fecha: no cierra inscripciones", () => {
    const a = renderToStaticMarkup(<TemporadasLanding />);
    expect(a).not.toContain("Esta temporada terminó");
    expect(a).toContain('data-cta="temporadas-unirme-quema"');
  });
});
