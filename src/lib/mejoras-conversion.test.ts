// #363: curva de progreso, precio por día, prueba social real y peso de la página.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { perDayLine } from "./plans";
import { PROOF_MIN_WORKOUTS, proofCount } from "./prueba-social";
import { curveGeometry } from "@/app/bienvenida/progress-curve";

describe("precio por día", () => {
  it("redondea hacia arriba al centavo: nunca dice menos de lo que cuesta", () => {
    expect(perDayLine(4.99, "mes")).toBe("Menos de $0.17 al día");
    expect(perDayLine(14.99, "mes")).toBe("Menos de $0.50 al día");
    expect(perDayLine(59.99, "anual")).toBe("Menos de $0.17 al día");
    expect(perDayLine(3, "mes")).toBe("$0.10 al día");
  });
});

describe("prueba social", () => {
  it("solo con números reales suficientes, redondeados hacia abajo", () => {
    expect(proofCount(null)).toBeNull();
    expect(proofCount(PROOF_MIN_WORKOUTS - 1)).toBeNull();
    expect(proofCount(57)).toBe(50);
    expect(proofCount(128)).toBe(120);
    expect(proofCount(1288)).toBe(1200);
  });
});

describe("curva de progreso", () => {
  it("bajar: empieza arriba y termina abajo; subir: al revés; igual: plana", () => {
    const down = curveGeometry(74, 66);
    expect(down.y0).toBeLessThan(down.y1);
    const up = curveGeometry(70, 74);
    expect(up.y0).toBeGreaterThan(up.y1);
    const flat = curveGeometry(70, 70);
    expect(flat.y0).toBe(flat.y1);
    expect(down.path.startsWith(`M${down.x0},${down.y0}`)).toBe(true);
  });
  it("la pantalla del plan listo muestra la curva con la nota de que es una proyección", () => {
    expect(readFileSync("src/app/bienvenida/plan-listo.tsx", "utf8")).toContain("<ProgressCurve");
    expect(readFileSync("src/app/bienvenida/progress-curve.tsx", "utf8")).toContain("Proyección con tu plan. Cada cuerpo avanza a su ritmo.");
  });
});

describe("peso de la página", () => {
  it("los íconos se pueden recortar (solo viajan los que usa cada página)", () => {
    expect(JSON.parse(readFileSync("src/components/icons/package.json", "utf8")).sideEffects).toBe(false);
  });
  it("la imagen para compartir pide la escena reducida", () => {
    expect(readFileSync("src/app/og/route.tsx", "utf8")).toContain("/_next/image?url=");
  });
});
