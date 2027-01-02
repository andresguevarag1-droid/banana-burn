import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { monthChallenge, runBadges } from "@/lib/run-badges";
import { DRILLS, GROUP_HINT, GROUP_LABEL, drillDose } from "@/lib/run-drills";
import { checkGoal, estimateFitness, trainingPaces, RACE_LABEL, ZONE_LABEL, parseRaceGoal, type RaceKind } from "@/lib/run-fitness";
import { kmCue, paceBand, paceCue, raceGuide, raceWarmup, raceWeek, stepCue, toGuide } from "@/lib/run-guide";
import { adaptPlan, buildPlan, KIND_LABEL, PHASE_HINT, PHASE_LABEL, planPaces, type Level } from "@/lib/run-plan";
import { runStats, type Track } from "@/lib/runs";
import { M_PER_MI, mileSplits, RUN_ES, runLang } from "./run-lang";
import { hasTranslation } from "./t";

// Correr en inglés y en millas: el plan de todas las distancias y niveles, la voz, la tabla de ritmos y las pantallas.
const SPANISH = /[áéíóúñ¿¡]|\b(el|la|los|las|tu|tus|mi|que|para|con|sin|de|del|se|una?|suaves?|ritmo|trote|cuestas?)\b/i;
const MI = runLang("en-US", "imperial"), KM = runLang("en-US", "metric"), ES_MI = runLang("es-419", "imperial");
const clean = (x: string) => { expect(x).not.toMatch(/\{\w+\}|correr:/); return expect(x.replace(/\b\d[\d.:]* mi\b|\bmi\b(?=\))/g, "")); };

const plans = (["5k", "10k", "21k", "42k", "trail"] as RaceKind[]).flatMap((kind) => (["empezando", "recreativo", "competitivo"] as Level[]).flatMap((level) => [[1, 3, 6], [0, 1, 3, 5, 6]].map((runDays) => {
  const distM = { "5k": 5000, "10k": 10000, "21k": 21097, "42k": 42195, trail: 25000 }[kind];
  return buildPlan({ start: "2026-09-07", raceDate: "2026-12-20", kind, distM, level, runDays, longRunDay: null, kmWeek: 20, paces: planPaces(40, distM, distM / 3), hills: kind === "trail" });
})));
const runs = plans.flatMap((p) => p.weeks.flatMap((w) => w.runs.map((r) => ({ r, p }))));

describe("Correr en inglés y en millas", () => {
  it("todo el plan sale en inglés, en km y en millas, y en español y km queda igual", () => {
    for (const { r } of runs) for (const s of [r.title, r.detail, ...r.steps.map((x) => x.label)]) {
      expect(RUN_ES.text(s)).toBe(s);
      clean(KM.text(s)).not.toMatch(SPANISH);
      clean(MI.text(s)).not.toMatch(SPANISH);
    }
    for (const s of [...Object.values(PHASE_LABEL), ...Object.values(KIND_LABEL), ...Object.values(ZONE_LABEL), ...Object.values(RACE_LABEL).filter((x) => !/^(\d+K|Trail)$/.test(x)), ...Object.values(PHASE_HINT), ...Object.values(GROUP_LABEL), ...Object.values(GROUP_HINT)]) clean(MI.text(s)).not.toMatch(SPANISH);
  });

  it("convierte las distancias y deja las repeticiones por su distancia", () => {
    expect(MI.text("12.5 km a ritmo fácil")).toBe("7.8 mi at easy pace");
    expect(MI.text("20 km a ritmo fácil. Si te sientes bien, los últimos 3 km a ritmo de maratón")).toBe("12.4 mi at easy pace. If you feel good, run the last 1.9 mi at marathon pace");
    expect(MI.text("3 x 2 km a ritmo de carrera")).toBe("3 x 2 km (1.2 mi) at race pace");
    expect(MI.text("2 km a ritmo de carrera 1 de 3")).toBe("2 km (1.2 mi) at race pace 1 of 3");
    expect(MI.text("6 x 400 m a ritmo de series, con 90 s de trote")).toBe("6 x 400 m at interval pace, with a 90 s jog between");
    expect(MI.text("Series")).toBe("Intervals");
    expect(ES_MI.text("12.5 km a ritmo fácil")).toBe("7.8 mi a ritmo fácil");
    expect(ES_MI.text("Km 3")).toBe("Milla 3");
    expect(MI.pace(341)).toBe("9:09");
    expect(KM.pace(341)).toBe("5:41");
  });

  it("los ajustes del plan, la meta y los errores del formulario salen en inglés", () => {
    const p = plans[7], done = [{ id: "a", day: "2026-09-25", distanceM: 42000, movingS: 15000 }];
    const msgs = ["2026-09-27", "2026-09-28", "2026-09-29", "2026-09-30", "2026-10-20"].flatMap((d) => [done, []].flatMap((x) => { const a = adaptPlan(p, x, d, "2026-09-07"); return [...a.adjusts.map((y) => y.message), ...a.plan.weeks.flatMap((w) => w.runs.flatMap((r) => [r.note ?? "", r.detail]))]; }));
    expect(msgs.filter((m) => /Llevas|pasamos|Hace días/.test(m)).length).toBeGreaterThan(1);
    const fit = estimateFitness({ level: "recreativo" });
    for (const weeks of [1, 8]) for (const goalS of [null, 9000, 6600, 6400, 6250, 6150, 4000]) { const c = checkGoal({ fitness: fit, kind: "21k", distM: 21097, goalS, weeks, level: "recreativo" }); msgs.push(c.message); }
    for (const x of [{}, { raceDate: "2020-01-01" }, { raceDate: "2030-01-01" }, { raceDate: "2026-10-01" }, { raceDate: "2026-10-01", kind: "trail" }, { raceDate: "2026-10-01", kind: "10k", goal: "x" }, { raceDate: "2026-10-01", kind: "10k", goal: "5:00" }, { raceDate: "2026-10-01", kind: "10k", recentDist: "5k", recentTime: "x" }, { raceDate: "2026-10-01", kind: "10k", recentDist: "5k", recentTime: "1:00" }]) { const r = parseRaceGoal(x, "2026-09-07"); expect(r.ok).toBe(false); if (!r.ok) msgs.push(r.error); }
    for (const m of msgs.filter(Boolean)) { clean(MI.text(m)).not.toMatch(SPANISH); clean(KM.text(m)).not.toMatch(SPANISH); }
  });

  it("la voz habla en inglés, con el ritmo por milla", () => {
    for (const { r, p } of runs) for (const s of [undefined, ...toGuide(r.title, r.steps, p.paces).steps]) for (const L of [MI, KM]) clean(stepCue(s, L)).not.toMatch(SPANISH);
    expect(stepCue({ kind: "trabajo", label: "", distM: 1609, paceS: 341, zoneLabel: "ritmo de carrera" }, MI)).toBe("Now 1 mile at race pace, 9 09 per mile.");
    expect(stepCue({ kind: "continuo", label: "", distM: 12500, paceS: null, zoneLabel: "ritmo fácil" }, MI)).toBe("Now 7.8 miles at easy pace.");
    expect(stepCue({ kind: "trabajo", label: "", distM: 400, paceS: 300, zoneLabel: "ritmo de series" }, MI)).toBe("Now 400 meters at interval pace, 8 03 per mile.");
    expect(stepCue({ kind: "trabajo", label: "", distM: 1000, paceS: 327, zoneLabel: "ritmo de carrera" })).toBe("Ahora 1 kilómetro a ritmo de carrera, 5 27 por kilómetro.");
    expect(kmCue(3, 549, 1640, [{ km: 3, splitS: 550, cumS: 1650, clock: null }], MI)).toBe("Mile 3, pace 9 09. 10 seconds ahead of your plan.");
    for (const c of ["rapido", "lento"] as const) expect(hasTranslation("en-US", paceCue(c)!)).toBe(true);
  });

  it("la tabla de ritmos por milla cierra en la meta y guía con el mismo ritmo", () => {
    for (const [m, goal, rows] of [[5000, 1500, 4], [21097, 6900, 14], [42195, 14400, 27]] as const) for (const st of ["pareja", "negativa"] as const) {
      const band = paceBand(m, goal, st, null, M_PER_MI);
      expect(band).toHaveLength(rows);
      expect(band.at(-1)!.cumS).toBe(goal);
      expect(band.reduce((a, r) => a + r.splitS, 0)).toBe(goal);
      const g = raceGuide("x", band, goal, M_PER_MI);
      expect(Math.abs(g.steps.reduce((a, s) => a + s.distM!, 0) - m)).toBeLessThan(20);
      for (const s of g.steps.slice(0, -1)) expect(Math.abs(s.paceS! - goal / (m / 1000)) / (goal / (m / 1000))).toBeLessThan(0.03);
      expect(MI.text(g.steps[0].label)).toBe("Mile 1");
    }
  });

  it("los parciales por milla suman el mismo tiempo que los de km", () => {
    const km = [300, 310, 320, 305, 315].map((seconds, i) => ({ km: i + 1, seconds }));
    const mi = mileSplits([...km, { km: 5.4, seconds: 130 }]);
    expect(mi.map((x) => x.km)).toEqual([1, 2, 3, 3.36]);
    expect(mi.reduce((a, x) => a + x.seconds, 0)).toBe(1680);
    expect(mi[0].seconds).toBe(Math.round(300 + 310 * 0.609344));
    expect(mileSplits([])).toEqual([]);
    expect(mileSplits([{ km: 0.5, seconds: 180 }])).toEqual([{ km: 0.31, seconds: 180 }]);
    // En vivo se mide cada milla con los puntos del GPS: 4 km a 5:00/km son 2 millas de 8:03.
    const seg = Array.from({ length: 401 }, (_, i) => ({ t: i * 3000, lat: 9.9 + (i * 10) / 111194.93, lng: -84, acc: 5 }));
    expect(runStats([seg] as Track, M_PER_MI).splits.slice(0, 2).map((s) => s.seconds)).toEqual([483, 483]);
    expect(runStats([seg] as Track).splits[0]).toEqual({ km: 1, seconds: 300 });
  });

  it("el reto del mes usa metas redondas en millas", () => {
    const r = [{ id: "a", day: "2026-10-05", distanceM: 40000, movingS: 1 }, { id: "b", day: "2026-11-02", distanceM: 16093.44, movingS: 1 }];
    expect(monthChallenge(r, "2026-11-10", M_PER_MI)).toMatchObject({ goalKm: 30, km: 10, done: false });
    expect(monthChallenge(r, "2026-11-10")).toMatchObject({ goalKm: 50, km: 16.1, title: "50 km en noviembre" });
  });

  it("insignias, técnica y semana de carrera completas", () => {
    for (const b of runBadges([], "2026-11-10")) for (const s of [b.label, b.desc]) expect(hasTranslation("en-US", s), s).toBe(true);
    for (const d of DRILLS) for (const s of [d.name, ...d.cues, drillDose(d, MI)]) clean(MI.text(s)).not.toMatch(SPANISH);
    for (const m of [10000, 42195]) for (const s of [...raceWarmup(m), ...raceWeek("2026-12-20", m).flatMap((d) => [d.title, ...d.items])]) clean(MI.text(s)).not.toMatch(SPANISH);
    expect(trainingPaces(40).facil[0]).toBeGreaterThan(0);
  });

  it.each(["app/(app)/app/correr/page", "app/(app)/app/correr/[id]/page", "app/(app)/app/correr/carrera/page", "app/(app)/app/correr/objetivo/page", "app/(app)/app/correr/plan/page", "app/(app)/app/correr/tecnica/page",
    ...["race-goal-form", "race-tools", "run-actions", "run-guide-panel", "run-hoy", "run-hub", "run-map", "run-social", "run-tracker", "weekly-km"].map((f) => `components/correr/${f}`)])("%s: cada frase tiene traducción", (f) => {
    const src = readFileSync(`src/${f}.tsx`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, "");
    const used = [...src.matchAll(/\b(?:t|L\.t|L\.u|\(await getT\(\)\))\(((?:[^()"]|"(?:[^"\\]|\\.)*")*)/g)].flatMap((m) => [...m[1].split("{ ")[0].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1])).filter((s) => /[a-z]/i.test(s));
    expect(used.filter((s) => !hasTranslation("en-US", s))).toEqual([]);
    // Nada en español escrito directo entre etiquetas.
    expect([...src.matchAll(/(?<![=-])>([^<>{}=;]*[a-záéíóúñ]{2,}[^<>{}=;]*)</g)].map((m) => m[1].trim()).filter((s) => SPANISH.test(s) && !/[()&|]/.test(s))).toEqual([]);
  });
});
