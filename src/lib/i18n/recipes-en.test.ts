import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RECIPES, ingText } from "@/lib/recipes";
import { EN_PARTS } from "./en";
import { hasTranslation, tr } from "./t";

// Recetas en inglés (#295): ni las pantallas ni las recetas pueden quedar a medias entre dos idiomas.
const DIR = "src/app/(app)/app/nutricion/recetas/";
const FILES = readdirSync(DIR).filter((f) => f.endsWith(".tsx") && f !== "loading.tsx").map((f) => DIR + f);
const en = tr("en-US");

describe("recetas en inglés", () => {
  it.each(FILES)("%s: cada frase tiene traducción", (f) => {
    const src = readFileSync(f, "utf8");
    const inT = [...src.matchAll(/\bt\(((?:[^()"]|"(?:[^"\\]|\\.)*")*)/g)].flatMap((m) => [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]));
    expect(inT.length).toBeGreaterThan(3);
    expect(inT.filter((s) => !hasTranslation("en-US", s))).toEqual([]);
  });

  it("nombres, etiquetas, ingredientes y pasos de las 20 recetas", () => {
    const all = RECIPES.flatMap((r) => [r.t, ...r.tags, ...r.steps, ...r.ix.flatMap((i) => [i.n, ...(i.n1 ? [i.n1] : [])])]);
    expect(RECIPES.length).toBe(20);
    expect([...new Set(all)].filter((s) => !hasTranslation("en-US", s))).toEqual([]);
  });

  it("las medidas se leen bien en cada idioma", () => {
    const rice = { q: 0.75, u: "taza" as const, n: "arroz cocido" };
    expect(ingText(rice, 2)).toBe("1½ tazas de arroz cocido");
    expect(ingText(rice, 2, 1, en, "en-US")).toBe("1½ cups cooked rice");
    expect(ingText({ q: 2, u: "unid", n: "huevos", n1: "huevo", whole: true }, 0.5, 1, en, "en-US")).toBe("1 egg");
    expect(ingText({ q: 1200, u: "g", n: "pechuga" }, 1, 1, en, "en-US")).toBe("1,200 g chicken breast");
    expect(ingText({ n: "Cilantro al gusto" }, 1, 1, en, "en-US")).toBe("Cilantro to taste");
  });

  it("no cambia la traducción de frases que ya usan otras pantallas", () => {
    const { RECIPES_EN, ...rest } = EN_PARTS;
    const clash = Object.entries(rest).flatMap(([part, d]) => Object.entries(d as Record<string, string>).filter(([k, v]) => k in RECIPES_EN && RECIPES_EN[k] !== v).map(([k, v]) => `${part}: ${k} = ${v} / ${RECIPES_EN[k]}`));
    expect(clash).toEqual([]);
  });
});
