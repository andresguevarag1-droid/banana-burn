// Cron de las 7:00: guarda los entrenos de ayer sin terminar, una sola vez.
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => null }));
import { finishStaleDrafts } from "./entreno-en-curso-server";

type Row = Record<string, unknown>;
let t: Record<string, Row[]>; let failSets = false;
const db = { from: (name: string) => {
  const f: ((r: Row) => boolean)[] = []; let op: "sel" | "ins" | "del" = "sel", ins: Row[] = [];
  const q: Row = { select: () => q, order: () => q, limit: () => q, single: () => { q.one = true; return q; },
    eq: (c: string, v: unknown) => { f.push((r) => r[c] === v); return q; }, lt: (c: string, v: string) => { f.push((r) => String(r[c]) < v); return q; },
    insert: (r: Row | Row[]) => { op = "ins"; ins = [r].flat(); return q; }, delete: () => { op = "del"; return q; },
    then: (ok: (v: unknown) => unknown) => {
      const rows = (t[name] ??= []);
      if (op === "ins") { if (name === "workout_sets" && failSets) return Promise.resolve(ok({ error: { code: "X" } })); ins.forEach((r) => rows.push({ id: rows.length + 1, ...r })); return Promise.resolve(ok({ data: q.one ? rows.at(-1) : null, error: null })); }
      if (op === "del") { t[name] = rows.filter((r) => !f.every((x) => x(r))); return Promise.resolve(ok({ error: null })); }
      return Promise.resolve(ok({ data: rows.filter((r) => f.every((x) => x(r))), error: null }));
    } };
  return q; } } as never;
const start = "2026-12-26T23:00:00.000Z", at = Date.parse(start);
const draft = (key = "bb.session.v2.2026-12-26.pushA") => ({ user_id: "u1", key, updated_at: "2026-12-26T23:20:00.000Z", state: { tpl: "pushA", startedAt: start, total: 6, choiceIds: ["squat"], rows: [[1, 2, 3].map((i) => ({ kg: "40", reps: "8", done: i < 3, easy: false, at: at + i * 180_000 }))] } });
const NOW = new Date("2026-12-27T13:00:00.000Z");
beforeEach(() => { failSets = false; t = { workout_drafts: [draft()] }; });

describe("finishStaleDrafts", () => {
  it("guarda las 2 series con la fecha del día que entrenó y borra el respaldo", async () => {
    expect(await finishStaleDrafts(NOW, db)).toEqual({ saved: 1, failed: 0 });
    expect(t.workouts[0]).toMatchObject({ user_id: "u1", day: "2026-12-26", template: "pushA", started_at: start });
    expect(t.workout_sets).toHaveLength(2);
    expect(t.workout_drafts).toHaveLength(0);
    expect((await finishStaleDrafts(NOW, db))?.saved).toBe(0);
  });
  it("si ya estaba en el historial no lo duplica", async () => {
    t.workouts = [{ id: 1, user_id: "u1", template: "pushA", started_at: start }];
    await finishStaleDrafts(NOW, db);
    expect(t.workouts).toHaveLength(1); expect(t.workout_drafts).toHaveLength(0);
  });
  it("si algo falla, el respaldo queda para mañana", async () => {
    failSets = true;
    expect((await finishStaleDrafts(NOW, db))?.failed).toBe(1);
    expect(t.workout_drafts).toHaveLength(1); expect(t.workouts).toHaveLength(0);
  });
  it("el de hoy no se toca", async () => {
    t.workout_drafts = [draft("bb.session.v2.2026-12-27.pushA")];
    expect((await finishStaleDrafts(NOW, db))?.saved).toBe(0);
    expect(t.workout_drafts).toHaveLength(1);
  });
});
