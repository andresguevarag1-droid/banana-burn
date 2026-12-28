import { describe, expect, it } from "vitest";
import { FOTO_MAX_ITEMS, FOTO_PER_DAY } from "./foto-comida-reglas";
import { FOTO_DEMO, matchFood, photoItems } from "./foto-comida";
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
    for (const x of [null, "x", {}, { alimentos: "x" }, { plato: "Nada", alimentos: [] }]) expect(photoItems(x)).toEqual({ name: "", items: [] });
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
