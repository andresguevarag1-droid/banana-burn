import { describe, expect, it } from "vitest";
import { SEASON_SEED } from "./season-content";
import { AVOID_SWAPS, INJURY_SWAPS, SPORTS } from "./seasons";
import { programErrors } from "./programs";
import { knownExercise } from "./programs-server";

describe("contenido de la Temporada 1", () => {
  it("tres deportes, 8 semanas, 4 sesiones por fase y sin errores de programa", () => {
    expect(SEASON_SEED.map((s) => s.slug)).toEqual(["temporada-running-1", "temporada-raquetas-1", "temporada-cross-1"]);
    for (const p of SEASON_SEED) {
      expect(p.meta.phases.reduce((a, x) => a + x.weeks, 0), p.slug).toBe(8);
      expect(p.meta.phases.find((x) => x.deload)?.name).toBe("Descarga");
      for (const ph of [1, 2, 3, 4]) expect(p.sessions.filter((s) => s.phase === ph).map((s) => s.day), `${p.slug} fase ${ph}`).toEqual([1, 2, 3, 4]);
      expect(programErrors(p.meta, p.sessions, knownExercise), p.slug).toEqual([]);
      for (const s of p.sessions) { expect(s.title.length, s.title).toBeLessThanOrEqual(60); expect(s.focus.length, s.focus).toBeLessThanOrEqual(160); for (const e of s.exercises) expect((e.note ?? "").length, e.note).toBeLessThanOrEqual(160); }
      expect(p.title.length).toBeLessThanOrEqual(60);
    }
  });
  it("solo ejercicios que existen, también en las alternativas por molestias", () => {
    for (const p of SEASON_SEED) for (const s of p.sessions) for (const e of s.exercises) {
      expect(knownExercise(e.id), `${p.slug} ${e.id}`).toBe(true);
      if (e.home) expect(knownExercise(e.home), `${p.slug} ${e.home}`).toBe(true);
    }
    for (const m of [...Object.values(INJURY_SWAPS), ...Object.values(AVOID_SWAPS)]) for (const [from, to] of Object.entries(m)) {
      expect(knownExercise(from), from).toBe(true);
      if (to) expect(knownExercise(to), to).toBe(true);
    }
  });
  it("textos de marca: sin CrossFit, sin rayas largas, sin IA, sin cadenas de puntos", () => {
    const all = JSON.stringify(SEASON_SEED) + JSON.stringify(SPORTS);
    expect(all).not.toMatch(/crossfit/i);
    expect(all).not.toMatch(/—/);
    expect(all).not.toMatch(/\bIA\b/);
    expect(all).not.toMatch(/ · /);
    expect(all).not.toMatch(/banano/i);
    // Lenguaje neutro (0039): sin adjetivos con género para la persona.
    expect(all).not.toMatch(/\b(fresco|cansado|Bienvenido|listo para)\b/);
  });
  it("la experiencia transforma la app con el modo del deporte", () => {
    for (const p of SEASON_SEED) expect(p.meta.experience?.mode).toMatch(/^Modo (Running|Raquetas|Cross Training)$/);
  });
});

import { readFileSync } from "node:fs";
import { seasonSeedSql, seasonTechniqueSql } from "./season-content";
describe("0048", () => {
  it("la siembra de la migración coincide con el código", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/0048_temporadas.sql", import.meta.url), "utf8");
    expect(sql).toContain(seasonSeedSql());
  });
  it("0050 trae la Temporada 1 con sus ejercicios originales (generada desde el código)", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/0050_temporadas_tecnica.sql", import.meta.url), "utf8");
    expect(sql).toBe(seasonTechniqueSql());
    expect(sql).toContain('"ds:0417"');
    expect(sql).not.toMatch(/delete |drop /i);
  });
});

import { SEASON2_SEED, season2SeedSql } from "./season-content";
describe("contenido de la Temporada 2", () => {
  it("Quema y los tres deportes, 8 semanas, 4 sesiones por fase, incluidas (precio 0) y sin errores de programa", () => {
    expect(SEASON2_SEED.map((s) => s.slug)).toEqual(["temporada-quema-2", "temporada-running-2", "temporada-raquetas-2", "temporada-cross-2"]);
    for (const p of SEASON2_SEED) {
      expect(p.priceUsd, p.slug).toBe(0);
      expect(p.meta.phases.reduce((a, x) => a + x.weeks, 0), p.slug).toBe(8);
      for (const ph of [1, 2, 3, 4]) expect(p.sessions.filter((s) => s.phase === ph).map((s) => s.day), `${p.slug} fase ${ph}`).toEqual([1, 2, 3, 4]);
      expect(programErrors(p.meta, p.sessions, knownExercise), p.slug).toEqual([]);
      for (const s of p.sessions) { expect(s.title.length, s.title).toBeLessThanOrEqual(60); expect(s.focus.length, s.focus).toBeLessThanOrEqual(160); for (const e of s.exercises) { expect((e.note ?? "").length, e.note).toBeLessThanOrEqual(160); expect(knownExercise(e.id), `${p.slug} ${e.id}`).toBe(true); if (e.home) expect(knownExercise(e.home), `${p.slug} ${e.home}`).toBe(true); } }
    }
  });
  it("trae ejercicios nuevos frente a la T1 y prueba de inicio y final", () => {
    for (const sport of ["running", "raquetas", "cross"] as const) {
      const t1 = new Set(SEASON_SEED.find((p) => p.slug === `temporada-${sport}-1`)!.sessions.flatMap((s) => s.exercises.map((e) => e.id)));
      const t2 = new Set(SEASON2_SEED.find((p) => p.slug === `temporada-${sport}-2`)!.sessions.flatMap((s) => s.exercises.map((e) => e.id)));
      expect([...t2].filter((id) => !t1.has(id)).length, sport).toBeGreaterThanOrEqual(4);
    }
    for (const p of SEASON2_SEED) {
      const notes = (ph: number) => p.sessions.filter((s) => s.phase === ph).flatMap((s) => s.exercises.map((e) => e.note ?? "")).join(" ");
      expect(notes(1), p.slug).toMatch(/Prueba de inicio|Benchmark/);
      expect(notes(4), p.slug).toMatch(/Prueba final|Benchmark/);
    }
  });
  it("Quema: fuerza, circuito y caminata; nutrición para bajar grasa con proteína alta; modo y textos de marca", () => {
    const q = SEASON2_SEED[0];
    expect(q.meta.experience?.mode).toBe("Modo Quema");
    expect(q.meta.nutrition?.mode).toBe("acelerada");
    expect(q.meta.nutrition?.proteinPerKg).toBeGreaterThanOrEqual(1.6);
    expect(q.sessions.filter((s) => s.phase === 1).map((s) => s.title)).toEqual(["Piernas y glúteo", "Tren superior y abdomen", "Circuito Quema", "Cardio suave y movilidad"]);
    expect(q.meta.experience?.habits.some((h) => h.kind === "pasos")).toBe(true);
    const all = JSON.stringify(SEASON2_SEED);
    expect(all).not.toMatch(/crossfit/i);
    expect(all).not.toMatch(/—/);
    expect(all).not.toMatch(/\bIA\b/);
    expect(all).not.toMatch(/\b(fresco|cansado|Bienvenido|listo para)\b/);
  });
});
describe("0080", () => {
  it("la siembra de la migración coincide con el código y no borra nada", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/0080_temporada_2.sql", import.meta.url), "utf8");
    expect(sql).toContain(season2SeedSql());
    expect(sql).toContain("'plan'");
    expect(sql).toContain("add column if not exists included");
    expect(sql).not.toMatch(/delete from|drop table/i);
  });
});
