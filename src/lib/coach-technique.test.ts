import { describe, expect, it } from "vitest";
import { COACH, explainLib } from "./coach-technique";
import { coachScript } from "./coach-script";
import { TECH } from "@/lib/engine/technique";
import { EX } from "@/lib/engine/data";
import { LIB_COUNT, getLibEx, searchLibrary } from "@/lib/library";
import { ALL_PROGRAM_SEED } from "@/lib/program-seed";
import { SEASON_SEED, SEASON2_SEED } from "@/lib/season-content";
import { AVOID_SWAPS, INJURY_SWAPS } from "@/lib/seasons";

const gaps = (x: { how: string[]; cues: string[]; err: string[]; mono: string }) => [x.how.length < 2 && "pasos", !x.cues.length && "claves", !x.err.length && "error", !/<b>.+<\/b>/.test(x.mono) && "consejo"].filter(Boolean).join(", ");

describe("Coach Banana explica cada ejercicio", () => {
  it("los del motor: pasos, claves, errores y consejo", () => {
    expect(Object.keys(EX).map((id) => [id, TECH[id] ? gaps(TECH[id]) : "todo"]).filter(([, g]) => g)).toEqual([]);
  });
  it("los de programas y temporadas (y sus cambios) tienen explicación propia", () => {
    const ids = new Set<string>();
    for (const p of [...ALL_PROGRAM_SEED, ...SEASON_SEED, ...SEASON2_SEED]) for (const s of p.sessions) for (const e of s.exercises) { ids.add(e.id); if (e.home) ids.add(e.home); }
    for (const m of [...Object.values(INJURY_SWAPS), ...Object.values(AVOID_SWAPS)]) for (const v of Object.values(m)) if (v) ids.add(v);
    expect([...ids].filter((i) => i.startsWith("ds:") && !COACH[i.slice(3)])).toEqual([]);
    expect(Object.keys(COACH).filter((id) => !getLibEx(id))).toEqual([]);
    expect(Object.entries(COACH).filter(([, [how, cues, err]]) => how.length < 4 || !cues.length || !err.length).map(([id]) => id)).toEqual([]);
  });
  it("toda la biblioteca: nunca falta nada", () => {
    const all = searchLibrary({ per: 5000 }).items;
    expect(all.length).toBe(LIB_COUNT);
    expect(all.map((x) => [x.id, gaps(explainLib(x))]).filter(([, g]) => g)).toEqual([]);
  });
  it("lo que dice en voz alta no trae etiquetas ni puntos dobles", () => {
    for (const id of Object.keys(COACH)) { const x = getLibEx(id)!; const s = coachScript(x.n, explainLib(x)).join(" "); expect(s).not.toMatch(/[<>]|\.\.|undefined/); }
  });
});
