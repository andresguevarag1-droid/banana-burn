import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import library from "@/data/exercise-library.json";
import { COACH, KINDS, explainIn, explainLib } from "@/lib/coach-technique";
import { coachScript } from "@/lib/coach-script";
import { TECH } from "@/lib/engine/technique";
import { SHEET_MOTION } from "@/lib/exercise-frames";
import { ANIM } from "@/lib/motion";
import { getLibEx, searchLibrary } from "@/lib/library";
import { COACH_EN, KINDS_EN, TECH_EN } from "./en/technique";
import { exerciseName } from "./names";
import { hasTranslation, tr } from "./t";

const SPANISH = /[áéíóúñ¿¡]|\b(?:el|los|las|una|con|para|hacia|baja|sube|rodillas?|espalda|brazos?|piso)\b/i;
const IDS = (library as { id: string }[]).map((e) => e.id);

describe("Coach Banana explica en inglés", () => {
  it("tiene los mismos ejercicios, pasos, claves y errores que en español", () => {
    expect(Object.keys(TECH_EN).sort()).toEqual(Object.keys(TECH).sort());
    for (const [id, x] of Object.entries(TECH)) {
      const [, how, cues, err] = TECH_EN[id];
      expect([id, how.length, cues.length, err.length]).toEqual([id, x.how.length, x.cues.length, x.err.length]);
    }
    expect(Object.keys(COACH_EN).sort()).toEqual(Object.keys(COACH).sort());
    for (const [id, x] of Object.entries(COACH)) expect([id, ...COACH_EN[id].slice(0, 3).map((a) => a.length)]).toEqual([id, x[0].length, x[1].length, x[2].length]);
    expect(KINDS_EN).toHaveLength(KINDS.length);
  });

  it("toda la biblioteca sale completa y sin español", async () => {
    const en = await explainIn("en-US");
    const bad = IDS.filter((id) => {
      const x = en.lib(getLibEx(id)!);
      const all = [x.mus, ...x.how, ...x.cues, ...x.err, x.mono];
      return !x.how.length || !x.cues.length || !x.err.length || !x.mono || all.some((s) => !s || SPANISH.test(s));
    });
    expect(bad).toEqual([]);
    for (const id of Object.keys(TECH)) expect(Object.values(en.engine(id)!).slice(1).flat().filter((s) => SPANISH.test(s))).toEqual([]);
  });

  it("el español no cambia", async () => {
    const es = await explainIn("es-419");
    expect(es.engine("squat")).toBe(TECH.squat);
    expect(es.lib(getLibEx("0001")!)).toEqual(explainLib(getLibEx("0001")!));
  });

  it("las fases de cada dibujo tienen traducción", () => {
    const ph = [...Object.values(SHEET_MOTION).flatMap((m) => m.ph), ...Object.values(ANIM).flatMap((a) => (a.ph ?? []) as [unknown, number, string, string][])].map((p) => p[2] as string);
    expect([...new Set(ph)].filter((s) => s && !hasTranslation("en-US", s))).toEqual([]);
  });

  it("la voz lee todo en inglés y el nombre sale limpio", async () => {
    const en = await explainIn("en-US"), x = getLibEx("0739")!;
    const name = exerciseName("ds:0739", x.n, "en-US", x.en);
    expect(name).toBe("Sled 45° leg press");
    const said = coachScript(name, en.lib(x), tr("en-US"));
    expect(said.some((s) => s.startsWith("Key: ")) && said.some((s) => s.startsWith("Avoid: "))).toBe(true);
    expect(said.filter((s) => SPANISH.test(s))).toEqual([]);
  });

  it("la búsqueda en inglés ordena por el nombre en inglés", () => {
    expect(searchLibrary({ q: "push-up", locale: "en-US" }).items[0].en).toMatch(/push-up/);
  });
});
