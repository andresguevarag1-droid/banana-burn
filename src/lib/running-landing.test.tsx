import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi, afterAll } from "vitest";
import RunningLanding, { metadata } from "@/app/(marketing)/running/page";
import { PLANS } from "@/lib/plans";
import { SEASONS_T2 } from "@/lib/seasons";
import { usd2 } from "@/lib/num";
import { SIGNUP } from "@/app/(marketing)/content";

// Estas pruebas revisan los textos de antes de la tarjeta obligatoria (23 nov, CARD_REQUIRED_FROM): reloj fijo en el 20 nov
// para que no cambien de resultado según la fecha del día.
// La página se arma al cargar el archivo (const html), así que el reloj se fija aquí mismo y no en beforeAll.
vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-20T18:00:00.000Z") });
afterAll(() => { vi.useRealTimers(); });

const html = renderToStaticMarkup(<RunningLanding />);
const doc = readFileSync("docs/running-conversion-131.md", "utf8");
const running = SEASONS_T2.find((s) => s.sport === "running")!;

describe("/running: oferta y conversión (#131)", () => {
  it("ofrece GPS y fuerza antes del registro gratuito, con los tres CTA principales al registro", () => {
    const hero = html.slice(0, html.indexOf('id="como"'));
    expect(hero).toContain("GPS del celular");
    expect(hero).toContain("trabaja fuerza");
    expect(hero).toContain("Sin tarjeta");
    for (const cta of ["running-hero", "running-final", "running-sticky"]) {
      const tag = html.match(new RegExp(`<a[^>]*data-cta="${cta}"[^>]*>`))?.[0];
      expect(tag).toContain(`href="${SIGNUP.replaceAll("&", "&amp;")}"`);
    }
    expect(hero).toContain("Empieza 7 días gratis");
    expect(html).toContain("data-sticky-anchor");
    expect(html).toContain("data-sticky-hide");
  });

  it("ofrece el Modo Running sin fechas, como extra mensual, y los precios reales de los planes", () => {
    expect(html).not.toContain(`dateTime="${running.startsOn}"`);
    expect(html).toContain("Modo Running");
    expect(html).toContain("US$2.99 al mes");
    expect(html).not.toContain("Incluida en tu plan");
    expect(html).not.toContain("pago único");
    for (const plan of PLANS) { expect(html).toContain(`US${usd2(plan.price.anual)}`); expect(html).toContain(`US${usd2(plan.price.mes)}`); }
    expect(html).not.toMatch(/1 temporada deportiva gratis/);
  });

  it("conserva capturas existentes y FAQ estructuradas con los límites del GPS", () => {
    const images = [...html.matchAll(/<img[^>]*src="([^"]+)"/g)]
      .map(([, src]) => new URL(src.replaceAll("&amp;", "&"), "http://localhost").searchParams.get("url"))
      .filter((path): path is string => Boolean(path?.startsWith("/landing/running-")));
    expect(images.length).toBeGreaterThanOrEqual(6);
    for (const path of images) expect(existsSync(`public${path}`), path).toBe(true);
    expect(html).toContain("ejemplo de 21K y meta de 1:55:00");
    const faq = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]);
    expect(faq.mainEntity.find((q: { name: string }) => q.name === "¿Necesito un reloj?").acceptedAnswer.text).toContain("pantalla encendida");
    expect(metadata.description).toContain("Plan de carrera");
  });

  it("documenta precios verificables, cobros reales y límites de atribución sin prever conversiones", () => {
    for (const plan of PLANS) {
      for (const price of Object.values(plan.price)) expect(doc).toContain(`US${usd2(price)}`);
    }
    for (const source of ["trial_charges.status = 'succeeded'", "challenge_purchases", "amount_minor / 100", "billing = 'anual'"]) expect(doc).toContain(source);
    for (const limit of ["no permiten reconstruir", "no conserva UTM", "?ref=", "no una previsión", "no es una venta adicional"]) expect(doc).toContain(limit);
  });
});
