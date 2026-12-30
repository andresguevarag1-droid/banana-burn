import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ArmaPlato } from "@/components/arma-plato";
import { PLATO_ITEMS, guardarPlato, leerPlato, platoTotal } from "./arma-plato";
import { FOODS } from "./foods";
import { tr } from "./i18n/t";

describe("Arma tu plato", () => {
  beforeEach(() => { const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }); });
  it("usa los mismos valores que la base de alimentos", () => {
    for (const x of PLATO_ITEMS) { const f = FOODS.find((y) => y.id === x.id)!; expect({ p: f.p, k: f.k, pr: f.pr, c: f.c, f: f.f }, x.id).toEqual({ p: x.p, k: x.k, pr: x.pr, c: x.c, f: x.f }); }
  });
  it("suma lo elegido e ignora lo desconocido", () => {
    expect(platoTotal([])).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
    expect(platoTotal(["pinto", "huevos", "x"])).toEqual({ kcal: 444, protein: 23, carbs: 49, fat: 17 });
  });
  it("se recuerda un día y nada más", () => {
    guardarPlato(["pinto", "x"], 1000); expect(leerPlato(2000)).toEqual(["pinto"]); expect(leerPlato(1000 + 864e5 + 1)).toEqual([]);
    localStorage.setItem("bb_plato", "{mal"); expect(leerPlato()).toEqual([]);
  });
  it("dice que es aproximado o qué hacer, y en qué plan sigue la foto", () => {
    const h = renderToStaticMarkup(createElement(ArmaPlato, { t: tr("es-419") }));
    expect(h).toContain("Toca lo que comiste"); expect(h).toContain("después sigue con Entreno + Nutrición");
  });
});
