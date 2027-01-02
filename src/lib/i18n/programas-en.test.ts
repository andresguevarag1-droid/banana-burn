import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RESTYLE } from "@/lib/catalog-0028";
import { es419Deep } from "@/lib/num";
import { ALL_PROGRAM_SEED } from "@/lib/program-seed";
import { LEVEL_LABEL, MODE_LABEL } from "@/lib/programs";
import { rxNote, sessionLine, setsReps, VOICES } from "@/lib/voice";
import { modeNoteEn, rxNoteEn, strengthCueEn, tempoTextEn } from "@/lib/voice-en";
import { hasTranslation } from "./t";

// Los programas en inglés: la interfaz, todo el contenido del catálogo y las indicaciones de cada serie.
const FILES = [...readdirSync("src/components/programas").filter((f) => f.endsWith(".tsx")).map((f) => `src/components/programas/${f}`),
  "src/app/(app)/app/retos/[slug]/progreso/page.tsx", "src/app/(app)/app/entrenar/page.tsx", "src/app/(app)/app/entrenar/week-tabs.tsx"];
const SPANISH = /[áéíóúñ¿¡]|\b(el|la|los|las|tu|tus|mi|que|para|con|sin|de|del|no|se|una?)\b/i;
const en = (s: string) => hasTranslation("en-US", s);

describe("Programas en inglés", () => {
  it.each(FILES)("%s: cada frase tiene traducción y nada queda fuera de t()", (f) => {
    const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, "");
    const inT = [...src.matchAll(/\bt\(((?:[^()"]|"(?:[^"\\]|\\.)*")*)/g)].flatMap((m) => [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]));
    expect(inT.filter((s) => SPANISH.test(s) && !en(s))).toEqual([]);
    const loose = [...src.matchAll(/(?<![=-])>([^<>{}=;]*[a-záéíóúñ]{2,}[^<>{}=;]*)</g)].map((m) => m[1].trim()).filter((s) => SPANISH.test(s) && !/[()&|]|^,/.test(s));
    expect(loose).toEqual([]);
  });

  it("los errores de las acciones y las etiquetas fijas", () => {
    const errors = ["src/app/actions/programs.ts", "src/app/actions/program-habits.ts"].flatMap((f) => [...readFileSync(f, "utf8").matchAll(/error: "([^"]+)"/g)].map((m) => m[1]));
    expect(errors.length).toBeGreaterThan(5);
    expect([...new Set([...errors, ...Object.values(LEVEL_LABEL), ...Object.values(MODE_LABEL)])].filter((s) => !en(s))).toEqual([]);
  });

  it("el contenido de cada programa del catálogo", () => {
    const texts = new Set<string>();
    const add = (...xs: (string | null | undefined)[]) => xs.forEach((s) => s && texts.add(s));
    for (const c of es419Deep(ALL_PROGRAM_SEED)) {
      const p = c.meta;
      add(c.title, c.description, c.badge, c.safetyNote, c.rewardTitle, p.who, p.result, p.equipment, ...(p.outcomes ?? []), ...p.phases.flatMap((x) => [x.name, x.focus]));
      const x = p.experience;
      if (x) add(x.mode, x.welcome, x.restDay, ...x.tips, ...x.food, ...x.habits.map((h) => h.label));
    }
    // Los nombres que están en producción (0028 cambió algunos de la siembra).
    for (const r of Object.values(RESTYLE)) if (r.mode) add(r.title, r.mode[1]);
    expect(texts.size).toBeGreaterThan(150);
    expect([...texts].filter((s) => !en(s))).toEqual([]);
  });

  it("las indicaciones de cada serie llevan los mismos números que en español", () => {
    const nums = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).sort();
    for (const { id: v } of VOICES) for (const weighted of [true, false]) for (const unit of [undefined, "s"]) for (const type of ["cal", "up", "reps", "hold", "reset", "deload"] as const) {
      const rx = { type, kg: weighted ? 22.5 : null, reps: [9], sets: 3 }, cfg = { lo: 8, hi: 12, rest: 90, unit };
      const s = rxNoteEn(v, rx, cfg, { weighted, weight: weighted ? "22.5 kg" : null });
      expect(s).not.toMatch(/[áéíóúñ]|null|undefined/);
      expect(nums(s), `${v} ${type}`).toEqual(nums(rxNote(v, rx, cfg, { weighted })));
    }
    for (const { id: v } of VOICES) expect([tempoTextEn(v), strengthCueEn(v, { rest: 90 }), strengthCueEn(v, { unit: "s" }), modeNoteEn(v, "suave"), modeNoteEn(v, "fuerte"), sessionLine(v, { exercises: 5, mins: 40, cardio: true }, "en-US")].join(" ")).not.toMatch(/[áéíóúñ]|\b(de|con|una|por)\b/);
    expect(setsReps("basico", 3, 8, 12, undefined, false, "en-US")).toBe("3 sets of 8 to 12");
    expect(setsReps("basico", 3, 8, 12)).toBe("3 series de 8 a 12");
  });
});
