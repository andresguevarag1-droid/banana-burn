import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FOOD_CATS } from "@/lib/foods";
import { LIBRE } from "@/lib/foods-antojos";
import { CATALOG, searchFoods } from "@/lib/foods-catalog";
import { CHAINS } from "@/lib/foods-chains";
import { nutritionBadges, overMessage } from "@/lib/foods-gamify";
import { FOTO_DEMO, FOTO_EATEN, FOTO_SYSTEM, fotoBase, fotoSystem, matchFood, photoItems } from "@/lib/foto-comida";
import { FOTO_FAILED, FOTO_LIMIT, FOTO_NO_FOOD } from "@/lib/foto-comida-reglas";
import { SLOTS_MEAL } from "@/lib/meals-shared";
import { AI_COPY, AI_CONSENT_ERROR, AI_WHO } from "@/lib/permiso-ia";
import { APP_LOCKED_MSG, NUTRITION_LOCKED_MSG } from "@/lib/plan-access";
import * as PROGRAMS from "@/lib/program-seed";
import * as SEASONS from "@/lib/season-content";
import { plateName } from "@/lib/user-recipes";
import { EN_PARTS } from "./en";
import { FOOD_NAMES_EN, PORTIONS_EN } from "./en/food-names";
import { foodLabel, localFood } from "./food-names";
import { hasTranslation, tr } from "./t";

// Registro de comidas y foto en inglés (#295): ni las pantallas ni el catálogo pueden quedar a medias entre dos idiomas.
const DIR = "src/app/(app)/app/nutricion/";
const FILES = [...["page", "food-log", "food-parts", "foto", "nutri-progress"].map((f) => `${DIR}${f}.tsx`),
  "src/components/nutrition-upsell.tsx", "src/components/permiso-ia.tsx", "src/components/guide/first-tip.tsx", "src/lib/foods-gamify.ts", "src/lib/user-recipes.ts"];
const en = tr("en-US");
const dict = { names: FOOD_NAMES_EN, portions: PORTIONS_EN };
const ALL = [...CATALOG, ...LIBRE];
const EN = CATALOG.map((f) => localFood(f, dict));
const missing = (xs: string[]) => [...new Set(xs)].filter((s) => !hasTranslation("en-US", s));
/** Todo lo que va entre comillas dentro de t(…), con paréntesis anidados. */
function inT(src: string) {
  const out: string[] = [];
  for (const m of src.matchAll(/\bt\(/g)) {
    let i = m.index + 2, depth = 1;
    while (depth && i < src.length) {
      if (src[i] === '"') { const e = /"(?:[^"\\]|\\.)*"/y; e.lastIndex = i; const q = e.exec(src)![0]; if (depth === 1 && !/[!=]== $/.test(src.slice(i - 4, i))) out.push(q.slice(1, -1)); i += q.length; continue; }
      if ("({[".includes(src[i])) depth++; else if (")}]".includes(src[i])) depth--;
      i++;
    }
  }
  return out.filter((s) => /[a-záéíóú]{2}/i.test(s));
}

describe("registro de comidas en inglés", () => {
  it.each(FILES)("%s: cada frase tiene traducción", (f) => {
    const found = inT(readFileSync(f, "utf8"));
    expect(found.length).toBeGreaterThan(0);
    expect(missing(found)).toEqual([]);
  });

  it("listas y avisos que se traducen al mostrarse", () => {
    expect(missing([
      ...FOOD_CATS.map(([, l]) => l), ...SLOTS_MEAL.map((s) => s.n), ...CHAINS.map((c) => c.fuente), ...LIBRE.map((f) => f.size),
      "Mejores resultados", "Otros", "Porciones", "Gramos", "Mililitros", "Por porción", "Por 100 g", "porción",
      ...Object.values(AI_COPY).flatMap((c) => Object.values(c)), ...Object.values(AI_CONSENT_ERROR), AI_WHO, "Datos que compartimos", "Datos que no compartimos", "Quién los procesa", "Compartimos {what}", "Autorizar y continuar", "Ahora no",
      FOTO_FAILED, FOTO_NO_FOOD, FOTO_LIMIT, NUTRITION_LOCKED_MSG, APP_LOCKED_MSG, FOTO_EATEN.text, ...FOTO_EATEN.options.map((o) => o.label),
      ...[...readFileSync("src/app/api/comida/foto/route.ts", "utf8").matchAll(/bad\("([^"]+)"/g)].map((m) => m[1]),
      ...[...readFileSync(`${DIR}page.tsx`, "utf8").matchAll(/\{ t: "([^"]+)", icon: "[^"]+", m: "([^"]+)"/g)].flatMap((m) => [m[1], m[2]]),
    ])).toEqual([]);
    expect(nutritionBadges({ streak: 0, daysLogged: 0 }).length).toBe(3);
  });

  it("pautas de comida de cada programa", () => {
    const found: string[] = [];
    const walk = (o: unknown): void => {
      if (!o || typeof o !== "object") return;
      const x = o as { food?: unknown; mode?: unknown; nutrition?: { note?: string } };
      if (x.mode && Array.isArray(x.food)) found.push(String(x.mode), ...(x.food as string[]));
      if (x.nutrition?.note) found.push(x.nutrition.note);
      Object.values(o).forEach(walk);
    };
    walk({ ...PROGRAMS }); walk({ ...SEASONS });
    expect(found.length).toBeGreaterThan(50);
    expect(missing(found)).toEqual([]);
  });

  it("todo el catálogo tiene nombre y porción en inglés", () => {
    expect(ALL.filter((f) => !(f.n in FOOD_NAMES_EN)).map((f) => f.n)).toEqual([]);
    const words = new Set(Object.values(PORTIONS_EN).join(" ").toLowerCase().match(/[a-zñáéíóú]+/g));
    // Una porción sin traducir solo puede ser un peso o una palabra que se escribe igual.
    expect([...new Set(ALL.map((f) => f.p).filter((p) => !(p in PORTIONS_EN) && !/^\d+ (g|ml)$/.test(p)))].filter((p) => !(p.toLowerCase().match(/[a-zñáéíóú]+/g) ?? []).every((w) => words.has(w) || ["bowl", "scoop", "regular", "individual", "ml", "grande"].includes(w)))).toEqual([]);
  });

  it("no cambia la traducción de frases que ya usan otras pantallas", () => {
    const { FOOD_LOG, ...rest } = EN_PARTS;
    const own = { ...FOOD_NAMES_EN, ...FOOD_LOG } as Record<string, string>;
    const clash = Object.entries(rest).flatMap(([part, d]) => Object.entries(d as Record<string, string>).filter(([k, v]) => k in own && own[k] !== v).map(([k, v]) => `${part}: ${k} = ${v} / ${own[k]}`));
    expect(clash).toEqual([]);
  });

  it("lo guardado en español se lee en inglés, con cadena y gramos; lo propio no se toca", () => {
    expect(foodLabel("Pechuga de pollo, 1,200 g", dict)).toBe("Chicken breast, 1,200 g");
    expect(foodLabel("Papas medianas (McDonald's)", dict)).toBe("Medium fries (McDonald's)");
    expect(foodLabel("Doble hamburguesa con queso (McDouble) (McDonald's)", dict)).toBe("McDouble (McDonald's)");
    expect(foodLabel("Arroz con pollo fit", dict, en)).toBe("Light chicken and rice");
    expect(foodLabel("Sopa de mi abuela (domingo)", dict, en)).toBe("Sopa de mi abuela (domingo)");
    expect(foodLabel("Pechuga de pollo, 150 g", undefined)).toBe("Pechuga de pollo, 150 g");
    expect(plateName([{ name: "Egg bagel" }, { name: "Cream cheese" }], en)).toBe("Egg bagel and cream cheese");
  });

  it("buscar en inglés encuentra lo mismo que en español", () => {
    const ids = (q: string, list = EN) => searchFoods(q, null, list, 300).map((f) => f.id);
    for (const [e, s] of [["chicken breast", "pechuga de pollo"], ["black beans", "frijoles negros"], ["rice", "arroz"], ["cream cheese", "queso crema"]]) {
      const top = ids(s, CATALOG)[0];
      expect(ids(e).slice(0, 5), `${e} / ${s}`).toContain(top);
    }
    const pollo = ids("pollo", CATALOG), chicken = new Set(ids("chicken"));
    expect(pollo.filter((id) => !chicken.has(id)).length / pollo.length).toBeLessThan(0.1);
    // En español también sirve con la app en inglés.
    expect(ids("pechuga de pollo")).toContain("pollo");
    for (const q of ["eggs", "tomatoes", "potatoes", "strawberries", "peaches", "sandwiches", "cookies", "fries", "mac and cheese", "peanut butter", "garbanzo", "shrimps", "oatmeal", "coke", "big mac", "steak"]) expect(ids(q).length, q).toBeGreaterThan(0);
  });

  it("la foto se lee en inglés y los números salen de la misma base", () => {
    expect(fotoSystem("es-419")).toBe(FOTO_SYSTEM);
    expect(fotoSystem("en-US")).toContain("inglés de Estados Unidos");
    const base = fotoBase(dict);
    expect(matchFood("chicken breast", 1.65, null, base)?.id).toBe(matchFood("pechuga de pollo", 1.65)?.id);
    const strings: string[] = [];
    const demo = JSON.parse(JSON.stringify(FOTO_DEMO), (k, x) => { if (typeof x !== "string") return x; if (k !== "efecto") strings.push(x); return en(x); });
    expect(missing(strings)).toEqual([]);
    const a = photoItems(FOTO_DEMO), b = photoItems(demo, null, base);
    expect(b.items.map((i) => [i.ref, i.grams, i.kcal])).toEqual(a.items.map((i) => [i.ref, i.grams, i.kcal]));
    expect(b.questions.length).toBe(a.questions.length);
    expect(b.items[0].name).toBe("Chicken breast");
  });

  it("el permiso de datos vive dentro del idioma: si no, la hoja sale en español", () => {
    const l = readFileSync("src/app/(app)/app/layout.tsx", "utf8");
    expect(l.indexOf("<LocaleProvider")).toBeGreaterThan(0);
    expect(l.indexOf("<LocaleProvider")).toBeLessThan(l.indexOf("<AiConsentProvider"));
  });

  it("el aviso de un día alto", () => {
    expect(overMessage(100)).toMatch(/^Mañana compensas con \+\d,\d{3} pasos/);
    expect(overMessage(100, undefined, en)).toMatch(/^Tomorrow/);
  });
});
