import { describe, expect, it } from "vitest";
import { FOTO_MAX_ITEMS, FOTO_PER_DAY } from "./foto-comida-reglas";
import { applyAnswers, FOTO_DEMO, FOTO_EATEN, matchFood, photoItems } from "./foto-comida";
import { RULES } from "./security/limits";
import { CATALOG_BY_ID } from "./foods-catalog";
import { sumIngs } from "./user-recipes";

const a = (nombre: string, gramos: number, kcal: number, proteina = 0, carbos = 0, grasa = 0) => ({ nombre, gramos, kcal, proteina, carbos, grasa });

describe("foto de tu comida", () => {
  it("si el alimento está en la base, los números salen de la base", () => {
    const { items } = photoItems({ plato: "Pollo", alimentos: [a("Pechuga de pollo", 150, 230, 40, 0, 6)] });
    expect(items[0]).toMatchObject({ ref: "pollo", grams: 150, kcal: CATALOG_BY_ID.pollo.k, protein: CATALOG_BY_ID.pollo.pr });
  });
  it("no confunde un alimento con otro parecido de calorías muy distintas", () => {
    const f = matchFood("arroz blanco", 1.3);
    if (f) { expect(f.n).not.toMatch(/crudo|leche/i); expect(f.k / f.gr!).toBeLessThan(1.9); }
    expect(matchFood("pechuga de pollo", 6)).toBeNull();
  });
  it("lo que no está en la base usa el estimado, con gramos para corregir", () => {
    const { items } = photoItems({ plato: "x", alimentos: [a("guiso secreto de la abuela zuleima", 200, 300, 20, 20, 15)] });
    expect(items[0]).toMatchObject({ name: "Guiso secreto de la abuela zuleima", grams: 200, kcal: 300, protein: 20 });
    expect(items[0].ref).toBeUndefined();
  });
  it("acota números imposibles y descarta basura", () => {
    const { items } = photoItems({ plato: "x", alimentos: [a("zzqx uno", 100, 99999, 500, -4, Number.NaN), a("", 100, 10), a("zzqx dos", 0, 10), null, "x"] });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kcal: 900, protein: 100, carbs: 0, fat: 0 });
  });
  it("sin comida o con una respuesta rara queda vacío, y nunca pasa del máximo", () => {
    for (const x of [null, "x", {}, { alimentos: "x" }, { plato: "Nada", alimentos: [] }]) expect(photoItems(x)).toEqual({ name: "", items: [], questions: [] });
    expect(photoItems({ alimentos: Array.from({ length: 40 }, (_, i) => a(`zzqx ${i}`, 10, 10)) }).items).toHaveLength(FOTO_MAX_ITEMS);
  });
  it("el ejemplo de la demo da un plato creíble", () => {
    const { items } = photoItems(FOTO_DEMO, "CR");
    expect(items).toHaveLength(4);
    const t = sumIngs(items);
    expect(t.kcal).toBeGreaterThan(500); expect(t.kcal).toBeLessThan(750);
  });
  it("5 fotos al día por persona, contadas en la base", () => {
    expect(FOTO_PER_DAY).toBe(5);
    expect(RULES["comida:foto"].db).toBe(true);
    expect(RULES["comida:foto"].windows).toContainEqual({ sec: 86400, max: 5 });
  });
});

describe("preguntas después de la foto", () => {
  const o = (texto: string, alimento: number, factor = 1, otro: unknown[] = [], efecto = factor === 1 ? "igual" : "cantidad") => ({ texto, efecto, alimento, factor, otro });
  const demo = photoItems(FOTO_DEMO, "CR");
  const kcal = (ans: (number | null)[]) => sumIngs(applyAnswers(demo.items, [...demo.questions, FOTO_EATEN], ans)).kcal;

  it("sin responder, la tabla queda igual al estimado de la foto", () => {
    expect(applyAnswers(demo.items, demo.questions, [null, null])).toEqual(demo.items);
    expect(kcal([0, 0, 0])).toBe(kcal([null, null, null]));
  });
  it("el aceite suma, cambiar el alimento lo reemplaza y la mitad divide", () => {
    const base = kcal([null, null, null]);
    expect(kcal([1, null, null])).toBeGreaterThan(base + 100);
    const fried = applyAnswers(demo.items, demo.questions, [2, null]);
    expect(fried).toHaveLength(4);
    expect(fried.some((i) => i.ref === "pollo")).toBe(false);
    expect(Math.abs(kcal([null, null, 2]) - base / 2)).toBeLessThan(5);
    // Lo agregado también se parte a la mitad.
    expect(Math.abs(kcal([1, 1, 2]) - kcal([1, 1, 0]) / 2)).toBeLessThan(5);
  });
  it("si se descarta un alimento, la pregunta sigue apuntando al correcto", () => {
    const r = photoItems({ plato: "x", alimentos: [a("", 10, 10), a("zzqx uno", 100, 100), a("zzqx dos", 100, 200)], preguntas: [{ texto: "¿Cuánto?", opciones: [o("Normal", 2), o("Doble", 2, 2)] }] });
    expect(applyAnswers(r.items, r.questions, [1]).map((i) => i.kcal)).toEqual([100, 400]);
  });
  it("descarta preguntas inútiles o rotas y nunca pasa de 3", () => {
    const base = { plato: "x", alimentos: [a("zzqx uno", 100, 100)] };
    const q = (preguntas: unknown) => photoItems({ ...base, preguntas }).questions;
    expect(q("x")).toEqual([]);
    expect(q([null, { texto: "¿?", opciones: "x" }, { texto: "¿Una?", opciones: [o("Sola", 0, 2)] }, { texto: "¿Igual?", opciones: [o("A", 0), o("B", 0)] }, { texto: "¿Fuera?", opciones: [o("A", 7), o("B", 7, 2)] }])).toEqual([]);
    expect(q(Array.from({ length: 6 }, (_, i) => ({ texto: `¿${i}?`, opciones: [o("A", 0), o("B", 0, 2)] })))).toHaveLength(3);
    const wild = q([{ texto: "¿?", opciones: [o("A", -1, 0), o("B", 0, 9999)] }])[0].options;
    expect(wild.map((x) => x.factor)).toEqual([0.25, 3]);
  });
  it("un corte más graso cambia la grasa, no los gramos ni la proteína (caso real del 29 dic)", () => {
    const steak = a("zzqx bistec", 160, 330, 42, 0, 18);
    const r = photoItems({ plato: "x", alimentos: [steak], preguntas: [{ texto: "¿Cómo era el bistec?", opciones: [
      o("Con algo de grasa", 0), o("Muy graso", 0, 1.25, [a("zzqx bistec graso", 200, 575, 50, 0, 41.3)], "cambia"),
    ] }] });
    const [i, ...rest] = applyAnswers(r.items, r.questions, [1]);
    expect(rest).toHaveLength(0);
    // Los macros del cambio llegaron para 200 g: se llevan a los 160 g de la foto.
    expect(i).toMatchObject({ grams: 160, kcal: 460, protein: 40, fat: 33 });
  });
  it("cambiar el tipo no se pierde aunque la base solo tenga la versión original", () => {
    const r = photoItems({ plato: "x", alimentos: [a("Pechuga de pollo", 150, 248, 46, 0, 5)], preguntas: [{ texto: "¿Tenía piel?", opciones: [o("No", 0), o("Sí", 0, 1, [a("Pechuga de pollo", 150, 300, 44, 0, 12)], "cambia")] }] });
    expect(r.items[0].ref).toBe("pollo");
    expect(applyAnswers(r.items, r.questions, [1])[0]).toMatchObject({ grams: 150, kcal: 300, fat: 12 });
  });
  it("cada efecto hace solo lo suyo", () => {
    const oil = a("zzqx aceite", 10, 90, 0, 0, 10);
    const [q] = photoItems({ plato: "x", alimentos: [a("zzqx uno", 100, 100)], preguntas: [{ texto: "¿?", opciones: [o("A", 0, 2, [oil], "cantidad"), o("B", 0, 2, [oil], "suma"), o("C", 0, 2, [], "cambia"), o("D", 0, 2, [oil], "raro")] }] }).questions;
    expect(q.options.map((x) => [x.factor, !!x.add])).toEqual([[2, false], [1, true], [1, false], [1, false]]);
  });
  it("si las respuestas dejan el plato vacío, se conserva lo que se vio", () => {
    const r = photoItems({ plato: "x", alimentos: [a("zzqx uno", 100, 100)], preguntas: [{ texto: "¿?", opciones: [o("Sí", 0), o("No", 0, 0)] }] });
    expect(applyAnswers(r.items, r.questions, [1])).toEqual(r.items);
  });
});
