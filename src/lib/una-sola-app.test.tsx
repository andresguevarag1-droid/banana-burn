import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { DOLORES, Dolores } from "@/app/(marketing)/dolores";

it("los dolores de comida dicen que vienen en Entreno + Nutrición y no se promete de más", () => {
  const html = renderToStaticMarkup(<Dolores />), text = html.replace(/<[^>]+>/g, " ");
  expect(DOLORES.filter((d) => d.food)).toHaveLength(3);
  expect(html.match(/En Entreno \+ Nutrición/g)).toHaveLength(3);
  expect(text).toContain("cálculo aproximado");
  expect(text).not.toMatch(/\bIA\b|inteligencia artificial|la única|la primera|nunca más|banano|garantía|·/i);
});

it("el registro ofrece los frenos de comida y cada uno tiene su respuesta", () => {
  const w = readFileSync("src/app/bienvenida/wizard.tsx", "utf8");
  for (const k of ["calorias", "apps"]) { expect(w).toContain(`["${k}", "`); expect(w).toMatch(new RegExp(`${k}: \\[t\\(`)); }
});
