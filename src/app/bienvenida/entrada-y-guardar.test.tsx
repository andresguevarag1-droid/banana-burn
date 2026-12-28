import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExerciseExample } from "./ejemplo-ejercicio";

const src = (f: string) => readFileSync(`src/app/bienvenida/${f}`, "utf8");
describe("entrada de /empezar y guardar el plan (28 dic 2026)", () => {
  it("la primera pantalla enseña un ejercicio marcado como ejemplo antes de la edad", () => {
    const h = renderToStaticMarkup(createElement(ExerciseExample, { t: (s: string) => s }));
    expect(h).toContain("por ejemplo");
    expect(h).toContain("10 a 12 repeticiones");
    // Visto en la vista previa el 28 dic: en diferido, el cuadro quedaba vacío varios segundos.
    expect(h).toContain("<img");
    expect(h).not.toContain('loading="lazy"');
    const w = src("wizard.tsx");
    expect(w.indexOf("<ExerciseExample")).toBeLessThan(w.indexOf("AGE_BANDS.map"));
  });
  it("guardar el plan abre la hoja y conserva el enlace de siempre como respaldo", () => {
    const p = src("plan-listo.tsx");
    expect(p).toContain('<Link href={SIGNUP} onClick={openSave} data-cta="plan-listo-guardar"');
    expect(p).toContain("saveHere ?");
  });
  it("la hoja mide lo mismo que la página de registro y lleva los términos", () => {
    const g = src("guardar-plan.tsx");
    for (const x of ['track("signup_view", { inapp })', 'track("signup_submit", { method: "sin_clave" })', 'track("signup_error"', "/terminos", "/privacidad", "r.fallback"]) expect(g).toContain(x);
  });
});
