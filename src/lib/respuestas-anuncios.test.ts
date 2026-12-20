import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GUARANTEE_DAYS } from "./garantia";
import { MODE_PRICE_MINOR } from "./modo-deporte";
import { PLANS } from "./plans";
import { promoPrice } from "./trial";
import { usd2 } from "./num";

const doc = readFileSync("marketing/comunidad/respuestas-anuncios.md", "utf8");
const general = readFileSync("marketing/comunidad/respuestas.md", "utf8");
const bank = doc.split("## Banco listo para revisión")[1].split("La fila de spam")[0];
const rows = bank.split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| Caso") && !line.startsWith("| ---")).map((line) => line.split("|").map((c) => c.trim()));
const replies = rows.map((r) => r[2]);
const reply = (caso: string) => rows.find((r) => r[1].startsWith(caso))![2];

describe("banco de respuestas a anuncios", () => {
  it("mantiene las nueve variantes por debajo de 40 palabras y CTA para las consultas comerciales", () => {
    expect(replies).toHaveLength(9);
    for (const r of replies) expect(r.split(/\s+/).length).toBeLessThan(40);
    for (const caso of ["¿Cuánto cuesta?", "¿Es gratis?", "¿Sirve si nunca", "¿Funciona en mi país?", "¿Es una app", "Comentario negativo"]) {
      expect(reply(caso)).toMatch(new RegExp(`garantía de ${GUARANTEE_DAYS} días`, "i"));
      expect(reply(caso)).toContain("https://bananaburn.app/empezar");
    }
  });

  it("los dos bancos dicen los precios de los planes, del primer mes y del Modo deporte", () => {
    for (const plan of PLANS) {
      for (const amount of [promoPrice(plan.id), plan.price.mes, plan.price.anual]) {
        expect(reply("¿Cuánto cuesta?")).toContain(usd2(amount));
        expect(general).toContain(usd2(amount));
      }
    }
    expect(reply("¿Sirve para correr")).toContain(usd2(MODE_PRICE_MINOR / 100));
    expect(general).toContain(usd2(MODE_PRICE_MINOR / 100));
  });

  it("ningún banco ofrece la prueba gratis ni nombra un procesador de pagos", () => {
    for (const d of [doc, general]) expect(d).not.toMatch(/d[ií]as gratis|sin tarjeta|hoy no se cobra|onvo|tilopay|stripe/i);
  });

  it("mantiene límites de seguridad y aprobación", () => {
    expect(doc).toContain("Nunca pedir datos de tarjeta, salud ni documentos");
    expect(doc).toContain("sin aprobación de Andrés");
    expect(bank).not.toMatch(/\p{Extended_Pictographic}|\bIA\b|—/u);
    expect(doc).toContain("no prometer que todo banco acepte el cobro");
  });
});
