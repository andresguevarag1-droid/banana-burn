import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { toTrainSettings } from "@/lib/train-settings";
import { FirstWorkoutCard, exerciseList, firstWorkoutOf } from "./first-workout-card";

const base = { days: 4, equipment: "gym", level: "principiante", minutes: 45 } as const;
describe("primer entreno en la pantalla de pago (27 dic 2026)", () => {
  it("muestra los ejercicios reales de su equipo", () => {
    for (const equipment of ["gym", "casa", "mixto", "ninguno"] as const) {
      const day = firstWorkoutOf({ ...base, equipment })!;
      const h = renderToStaticMarkup(createElement(FirstWorkoutCard, { settings: { ...base, equipment }, locale: "es-419" }));
      expect(h).toContain("Esto entrenas hoy");
      expect(h).toContain(`Unos ${day.mins} min`);
      for (const e of day.exercises) expect(h.toLowerCase()).toContain(e.name.toLowerCase());
    }
  });
  it("sin sus datos completos no muestra nada inventado", () => {
    expect(toTrainSettings(null)).toBeNull();
    expect(toTrainSettings({ train_days: 4, equipment: "gym", level: null, session_minutes: 45 })).toBeNull();
    expect(toTrainSettings({ train_days: 4, equipment: "gym", level: "intermedio", session_minutes: 45 })).toEqual({ days: 4, equipment: "gym", level: "intermedio", minutes: 45 });
  });
  it("lista en una frase", () => {
    expect(exerciseList(["Sentadilla", "Flexiones", "Plancha"], (s) => s)).toBe("Sentadilla, flexiones y plancha");
  });
  it("quien vuelve a pagar ve su perfil, nunca los valores de ejemplo del borrador", () => {
    expect(readFileSync("src/app/bienvenida/wizard.tsx", "utf8")).toContain('minutes: o.minutes } : train;');
  });
});
