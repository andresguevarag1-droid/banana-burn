import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EJEMPLO_FILAS, EJEMPLO_FOTO, ejemploTotal } from "./foto-ejemplo";
import { FotoEjemplo } from "@/components/foto-ejemplo";
import { PlanPicker } from "@/components/pagos/plan-picker";
import { PLANS } from "./plans";
import { dejarFoto, recogerFoto } from "./foto-pendiente";

describe("ejemplo de Foto de tu comida (29 dic 2026)", () => {
  it("el total es la suma de las filas y el aceite solo suma calorías y grasa", () => {
    expect(ejemploTotal(0).kcal).toBe(EJEMPLO_FILAS.reduce((a, f) => a + f.kcal, 0));
    expect(ejemploTotal(0)).toEqual({ kcal: 687, protein: 18, carbs: 87, fat: 29 });
    expect(ejemploTotal(2)).toEqual({ kcal: 827, protein: 18, carbs: 87, fat: 45 });
    expect(existsSync(`public${EJEMPLO_FOTO}`)).toBe(true);
  });
  it("se marca como ejemplo", () => {
    expect(renderToStaticMarkup(createElement(FotoEjemplo, { where: "portada" }))).toContain("Ejemplo real de la app");
  });
  it("la foto solo se promete en Entreno + Nutrición, y en el pago se suma con su precio y su renovación", () => {
    expect(PLANS[0].feats.join()).not.toMatch(/foto de tu comida/i);
    expect(PLANS[0].excluded.join()).toMatch(/foto de tu comida/i);
    expect(PLANS[1].feats.join()).toMatch(/foto de tu comida/i);
    const pick = (plan: "entreno" | "completo") => renderToStaticMarkup(createElement(PlanPicker, { value: { plan, billing: "mes" }, onChange: () => {}, promo: true, compact: true }));
    expect(pick("entreno")).toContain("$7.49 USD tu primer mes, luego $14.99 al mes");
    expect(pick("completo")).not.toContain("Suma la foto");
  });
  it("la foto tomada en Hoy se recoge una sola vez", () => {
    const f = new File(["x"], "a.jpg"); dejarFoto(f);
    expect(recogerFoto()).toBe(f); expect(recogerFoto()).toBeNull();
  });
});
