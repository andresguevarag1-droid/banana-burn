// 30 dic 2026: la portada de H2U enseña lo nuevo y dice el cobro completo antes del botón; los 7 días abren todo, también con Entreno.
import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ usePathname: () => "/h2u", useRouter: () => ({}) }));
import H2uHome from "@/app/h2u/page";

const html = renderToStaticMarkup(<H2uHome />), text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
describe("portada de H2U", () => {
  it("dice qué se paga hoy, el día 8 y después", () => { for (const t of ["Hoy pagas $0", "$4.99", "$9.99 al mes", "Te avisamos", "Cancelas antes y no pagas"]) expect(text).toContain(t); });
  it("la foto se dice incluida en los 7 días y en qué plan sigue", () => { expect(html).toContain("data-ejemplo-foto"); expect(text).toContain("Incluido en tus 7 días gratis. Después sigue con el plan Entreno + Nutrición."); });
  it("sin IA, urgencia ni cadenas de puntos", () => expect(text).not.toMatch(/\bIA\b|inteligencia artificial|últim[oa]s? (oportunidad|cupos)|solo hoy|·/i));
  it("todas sus imágenes existen", () => { for (const m of html.matchAll(/url=(%2F[^&]+)&/g)) expect(existsSync("public" + decodeURIComponent(m[1])), m[1]).toBe(true); });
});
