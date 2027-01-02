import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SEED } from "@/lib/challenge-seed";
import { durationLabel, weekDaysLabel } from "@/lib/programs";
import { FUN_LABELS } from "@/components/workout/logic";
import { hasContentTranslation } from "./content";
import { fmtMass, lengthCm, lengthIn } from "./format";
import { workoutLabel } from "./names";
import { hasTranslation, tr } from "./t";

// Progreso y retos en inglés (los programas van aparte): ninguna frase de estas pantallas puede quedar en español.
const tsx = (d: string) => readdirSync(d).filter((f) => f.endsWith(".tsx")).map((f) => `${d}/${f}`);
const FILES = [...tsx("src/app/(app)/app/progreso"), "src/app/(app)/app/retos/page.tsx", "src/app/(app)/app/retos/[slug]/page.tsx", ...tsx("src/components/retos"),
  ...["challenge-card", "weight-chart", "line-chart", "weigh-in", "correr/weekly-km"].map((f) => `src/components/${f}.tsx`)];
const SPANISH = /[áéíóúñ¿¡]|\b(el|la|los|las|tu|tus|mi|que|para|con|sin|de|del|no|se|una?)\b/i;

describe("Progreso y retos en inglés", () => {
  it.each(FILES)("%s: cada frase tiene traducción", (f) => {
    const src = readFileSync(f, "utf8");
    const inT = [...src.matchAll(/\bt\(((?:[^()"]|"(?:[^"\\]|\\.)*")*)/g)].flatMap((m) => [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]));
    expect(inT.filter((s) => SPANISH.test(s) && !hasTranslation("en-US", s))).toEqual([]);
  });

  it.each(FILES)("%s: no queda texto suelto fuera de t()", (f) => {
    const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, "");
    const loose = [...src.matchAll(/(?<![=-])>([^<>{}=;]*[a-záéíóúñ]{2,}[^<>{}=;]*)</g)].map((m) => m[1].trim()).filter((s) => SPANISH.test(s) && !/[()&|]|^,/.test(s));
    expect(loose).toEqual([]);
  });

  it("los errores del servidor y las etiquetas fijas", () => {
    const errors = ["src/app/actions/challenges.ts", "src/app/actions/progress.ts", "src/app/(app)/app/progreso/actions.ts", "src/app/api/retos/comprar/route.ts"]
      .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/(?:error|ok): "([^"]+)"/g)].map((m) => m[1])).filter((e) => e !== "Origen no permitido.");
    expect(errors.length).toBeGreaterThan(15);
    expect([...new Set([...errors, ...FUN_LABELS])].filter((s) => !hasTranslation("en-US", s))).toEqual([]);
  });

  it("el contenido de cada reto del catálogo (sin los programas)", () => {
    const retos = SEED;
    expect(retos.length).toBeGreaterThan(8);
    const all = retos.flatMap((c) => [c.title, c.description, c.badge, c.safetyNote, c.rewardTitle, ...c.plan.map((d) => d.t)]).filter((s): s is string => !!s)
      // La siembra dice "10.000" y "0,5"; en la app salen "10,000" y "0.5" (0039).
      .map((s) => s.replace(/(\d)\.(\d{3})\b/g, "$1,$2").replace(/\b0,5\b/g, "0.5"));
    expect([...new Set(all)].filter((s) => !hasContentTranslation("en-US", s))).toEqual([]);
  });

  it("unidades y nombres, con el español de siempre", () => {
    expect(fmtMass(84, "metric", "es-419")).toBe("84.0 kg");
    expect(fmtMass(84, "imperial", "en-US")).toBe("185.2 lb");
    expect(lengthIn(90, "imperial")).toBe(35.4);
    expect(lengthIn(90, "metric")).toBe(90);
    expect(lengthCm(35.4, "imperial")).toBe(89.9);
    expect(workoutLabel("Programa: semana 2, día 3", "es-419")).toBe("Programa: semana 2, día 3");
    expect(workoutLabel("Programa: semana 2, día 3", "en-US")).toBe("Program: week 2, day 3");
    const meta = { phases: [{ weeks: 5 }], days: 30 } as never;
    expect(durationLabel(meta)).toBe("30 días");
    expect(durationLabel(meta, tr("en-US"))).toBe("30 days");
    expect(weekDaysLabel(meta, 5)).toBe("días 29 y 30");
    expect(weekDaysLabel(meta, 5, tr("en-US"))).toBe("days 29 and 30");
  });
});
