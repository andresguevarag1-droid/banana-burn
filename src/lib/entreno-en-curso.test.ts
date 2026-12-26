// Ningún entreno se pierde (26 dic): teléfono, nube y rescate al otro día.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { IDLE_MS, draftUrl, finishedFrom, isStale, keyTemplate, localDrafts, newest, readDraft, type DraftState } from "./entreno-en-curso";
import { normalizeWorkout } from "@/app/(app)/app/entreno/validate";
import { failOutbox, readOutbox, OUTBOX_KEY, OUTBOX_KEEP_MS } from "./offline-queue";

const T0 = Date.parse("2026-12-26T14:00:00.000Z"), MIN = 60_000;
const row = (done: boolean, at = 0) => ({ kg: "40", reps: "10", done, easy: false, ...(done ? { at: T0 + at * MIN } : {}) });
const state = (done: number, o: Partial<DraftState> = {}): DraftState => ({
  rows: [[0, 1, 2].map((i) => row(i < done, i * 3)), [3, 4, 5].map((i) => row(i < done, i * 3))], startedAt: new Date(T0).toISOString(), choiceIds: ["squat", "bench"],
  tpl: "pushA", title: "Empuje", total: 6, url: "/app/entreno?dia=2&e=regreso_r1", savedAt: T0 + done * 3 * MIN, ...o,
});
const KEY = "bb.session.v2.2026-12-26.pushA";

describe("leer un entreno sin terminar", () => {
  it("sin series hechas no es un entreno a medias", () => expect(readDraft(KEY, state(0))).toBeNull());
  it("cuenta lo hecho y vuelve a la misma pantalla, sin repetir el clic del correo", () => expect(readDraft(KEY, state(4))).toMatchObject({ done: 4, total: 6, title: "Empuje", url: "/app/entreno?dia=2" }));
  it("nunca abre otra ruta", () => { for (const u of ["https://mala.com", "/app/entrenox", "//x", null]) expect(draftUrl(u)).toBe("/app/entreno"); });
  it("datos dañados: null", () => { for (const x of [null, {}, { rows: "x" }, { rows: [[null]], startedAt: "x" }]) expect(readDraft(KEY, x)).toBeNull(); });
  it("sesiones de antes de este cambio: la plantilla sale de la llave", () => {
    expect(keyTemplate("bb.session.v2.2026-12-26.pushA.casa-primero")).toBe("pushA");
    expect(finishedFrom({ key: KEY, state: state(2, { tpl: undefined }) })?.template).toBe("pushA");
  });
});

it("al guardarlo van solo las series hechas, con la hora de la última", () => {
  const w = finishedFrom(readDraft(KEY, state(4))!)!;
  expect(w.exercises).toEqual([{ id: "squat", sets: [0, 1, 2].map(() => ({ kg: 40, reps: 10, rir: null })) }, { id: "bench", sets: [{ kg: 40, reps: 10, rir: null }] }]);
  expect(Date.parse(w.finishedAt!)).toBe(T0 + 9 * MIN);
  expect(normalizeWorkout(w)).not.toBeNull();
});

describe("cuándo se da por terminado", () => {
  const d = { key: KEY, state: state(4) };
  it("el mismo día nunca, aunque pasen horas", () => expect(isStale(d, "2026-12-26", T0 + 9 * 3600_000)).toBe(false));
  it("al otro día sí, si ya no lo tocó en 4 horas", () => {
    expect(isStale(d, "2026-12-27", T0 + 9 * MIN + IDLE_MS)).toBe(true);
    expect(isStale(d, "2026-12-27", T0 + 20 * MIN)).toBe(false); // pasó la medianoche entrenando
  });
});

describe("teléfono o nube: gana lo último", () => {
  it("otro navegador sin nada retoma lo de la nube", () => { const c = state(3); expect(newest(null, c)).toBe(c); expect(newest(state(0, { savedAt: T0 + 99 * MIN }), c)).toBe(c); });
  it("la copia más nueva manda", () => { const a = state(5), b = state(3); expect(newest(a, b)).toBe(a); expect(newest(b, a)).toBe(a); });
});

it("salir no termina el entreno: el reproductor ya no lo cierra a los 60 s", () => {
  const s = readFileSync("src/app/(app)/app/entreno/player.tsx", "utf8");
  expect(s).not.toMatch(/HIDDEN_SAVE_MS|savePartial|keepPartial/);
  expect(s).toContain('if (!restored || phase !== "play" || gate) return;'); // nunca escribe antes de leer lo guardado
  expect(s).toContain('if (document.visibilityState === "hidden") { keep(); backup.current(true); }');
});

const mem = (init: Record<string, unknown> = {}) => { const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)])); return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
describe("rescate en el teléfono", () => {
  beforeEach(() => vi.unstubAllGlobals());
  it("el de ayer pasa a la bandeja; el de hoy se queda; el de hace 5 días se limpia", async () => {
    const old = "bb.session.v2.2026-12-21.pullA", hoy = "bb.session.v2.2026-12-27.legA", now = Date.parse("2026-12-27T15:00:00.000Z");
    const ls = mem({ [KEY]: state(4), [old]: state(2, { startedAt: "2026-12-21T14:00:00.000Z", rows: [[{ ...row(true), at: Date.parse("2026-12-21T14:05:00Z") }]], choiceIds: ["squat"] }), [hoy]: state(1, { startedAt: new Date(now).toISOString() }) });
    vi.stubGlobal("localStorage", ls);
    vi.doMock("@/app/(app)/app/entreno/actions", () => ({ saveWorkout: vi.fn() }));
    const { rescueStale, pendingWorkouts } = await import("@/components/offline/outbox");
    expect(rescueStale(now)).toBe(1);
    expect(pendingWorkouts().map((x) => x.payload.exercises.length)).toEqual([2]);
    expect(localDrafts(ls).map((d) => d.key)).toEqual([hoy]);
  });
  it("un entreno que el servidor rechaza (sesión vencida) no se bota antes de 30 días", () => {
    const now = Date.now(), m = new Map([[OUTBOX_KEY, JSON.stringify([{ id: "a", key: "k", payload: {}, at: now, tries: 50 }])]]);
    const kv = { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v) };
    expect(failOutbox(kv, "a", now)).toBe(true);
    expect(readOutbox(kv)).toHaveLength(1);
    expect(failOutbox(kv, "a", now + OUTBOX_KEEP_MS + 1)).toBe(false);
  });
});
