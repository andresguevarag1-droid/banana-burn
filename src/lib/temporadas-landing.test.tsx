import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TemporadasLanding from "@/app/(marketing)/temporadas/page";
import { SEASONS_T2, SPORTS, longDate } from "@/lib/seasons";

// Temporada 2 (0080): incluida en todos los planes, con Quema primero. Comprueba la oferta con el calendario del código.
afterEach(() => vi.useRealTimers());
describe("oferta pública de la Temporada 2", () => {
  it("cada temporada incluida en el plan, sin precio aparte, con su enlace para unirse", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T18:00:00Z"));
    const html = renderToStaticMarkup(<TemporadasLanding />);
    for (const s of SEASONS_T2) {
      expect(html).toContain(`href="/app/temporadas/${s.slug}"`);
      expect(html).toContain(`Unirme a ${SPORTS[s.sport].name}`);
    }
    expect(html.indexOf("Unirme a Quema")).toBeLessThan(html.indexOf("Unirme a Running"));
    expect(html).toContain(longDate(SEASONS_T2[0].startsOn));
    expect(html).toContain(longDate(SEASONS_T2[0].endsOn));
    expect(html).toContain("Incluida en tu plan");
    expect(html).not.toMatch(/pago único|US?\$1[468]\.99|1 temporada deportiva gratis/);
    expect(html).toContain("Te puedes unir desde hoy y durante toda la temporada.");
  });
  it("a mitad de temporada dice en qué semana entras; al terminar retira los enlaces", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-02-01T18:00:00Z"));
    expect(renderToStaticMarkup(<TemporadasLanding />)).toContain("Va en la semana 5 de 8");
    vi.setSystemTime(new Date("2027-03-01T18:00:00Z"));
    const html = renderToStaticMarkup(<TemporadasLanding />);
    expect(html).toContain("Esta temporada terminó");
    expect(html).not.toContain('data-cta="temporadas-unirme-');
  });
});
