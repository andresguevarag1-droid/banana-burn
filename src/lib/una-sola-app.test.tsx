import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { INCLUYE, Incluye } from "@/app/(marketing)/incluye";
import { LUGARES, MINUTOS, muestras } from "@/app/(marketing)/muestra-planes";

it("el bloque de la oferta separa lo de comida y dice cuánto se paga y cuándo", () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-01-05T12:00:00Z"));
  const text = renderToStaticMarkup(<Incluye />).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  vi.useRealTimers();
  expect(INCLUYE.filter((d) => d.food)).toHaveLength(2);
  expect(text.match(/después, en Entreno \+ Nutrición/g)).toHaveLength(2);
  for (const x of ["$0", "Día 6", "Día 8", "$4.99", "$9.99", "$7.49", "$14.99", "no aplica al plan anual", "no pagas nada"]) expect(text).toContain(x);
  expect(text).not.toMatch(/\bIA\b|inteligencia artificial|la única|nunca más|banano|garantía|·/i);
});

it("la muestra de la portada sale del motor: 9 entrenos completos, que caben en su tiempo y con lo que la persona tiene", () => {
  const m = muestras();
  expect(Object.keys(m)).toHaveLength(LUGARES.length * MINUTOS.length);
  for (const { id } of LUGARES) for (const min of MINUTOS) {
    const d = m[`${id}-${min}`];
    expect(d.ejercicios.length, `${id} ${min}`).toBeGreaterThanOrEqual(2);
    expect(d.mins).toBeLessThanOrEqual(min + 1);
    for (const e of d.ejercicios) expect(e.anim, e.id).toBeTruthy();
  }
  expect(m["ninguno-30"].ejercicios.map((e) => e.id)).not.toContain("bench");
  expect(m["gym-30"].ejercicios.length).toBeGreaterThan(m["gym-15"].ejercicios.length);
});

it("el registro ofrece los frenos de comida y cada uno tiene su respuesta", () => {
  const w = readFileSync("src/app/bienvenida/wizard.tsx", "utf8");
  for (const k of ["calorias", "apps"]) { expect(w).toContain(`["${k}", "`); expect(w).toMatch(new RegExp(`${k}: \\[t\\(`)); }
});
