import "server-only";
// Entrenos sin terminar en la nube (workout_drafts, 0086). Si la tabla aún no existe, todo sigue como antes (solo el teléfono).
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, type Viewer } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { normalizeWorkout, workoutTiming } from "@/app/(app)/app/entreno/validate";
import { workoutXp } from "@/lib/gamify";
import { errCode, logError } from "@/lib/log";
import { IDLE_MS, finishedFrom, isStale, readDraft, type Draft } from "@/lib/entreno-en-curso";

const MISSING = new Set(["42P01", "PGRST205"]);
export const draftsMissing = (code?: string | null) => MISSING.has(code ?? "");

/** Los entrenos sin terminar de la persona, el más reciente primero. Nunca lanza. */
export async function loadDrafts(v: Pick<Viewer, "id" | "demo">): Promise<Draft[]> {
  if (v.demo) return [];
  try {
    const { data } = await (await createClient()).from("workout_drafts").select("key,state").eq("user_id", v.id).order("saved_at", { ascending: false }).limit(5);
    return ((data ?? []) as { key: string; state: unknown }[]).map((r) => readDraft(r.key, r.state)).filter((d): d is Draft => !!d);
  } catch { return []; }
}

/**
 * Cron de las 7:00 a. m.: los entrenos de otro día que nadie terminó se guardan con las series que sí se hicieron. Suma los
 * XP de esas series (sin récords ni publicación en la comunidad). Si ya estaba guardado, solo borra el respaldo.
 */
export async function finishStaleDrafts(now = new Date(), db: SupabaseClient | null = adminClient(), opts: { deadline?: number } = {}): Promise<{ saved: number; failed: number } | null> {
  if (!db) return null;
  const { data, error } = await db.from("workout_drafts").select("user_id,key,state").lt("updated_at", new Date(now.getTime() - IDLE_MS).toISOString()).order("updated_at").limit(200);
  if (error) { if (!draftsMissing(error.code)) logError("cron:entrenos", "read_failed", { code: error.code }); return null; }
  const today = new Date(now.getTime() - 6 * 3600_000).toISOString().slice(0, 10);
  const out = { saved: 0, failed: 0 };
  for (const r of (data ?? []) as { user_id: string; key: string; state: unknown }[]) {
    if (opts.deadline && Date.now() > opts.deadline) break;
    const d = readDraft(r.key, r.state);
    if (d && !isStale(d, today, now.getTime())) continue;
    const drop = () => db.from("workout_drafts").delete().eq("user_id", r.user_id).eq("key", r.key);
    try {
      const w = d && normalizeWorkout(finishedFrom(d)!);
      if (!d || !w) { logError("cron:entrenos", "invalid_draft", {}); out.failed++; continue; }
      const end = Date.parse(w.finishedAt!);
      const t = workoutTiming(w.startedAt, w.finishedAt, end + 60_000);
      const { data: dup, error: dupErr } = await db.from("workouts").select("id").eq("user_id", r.user_id).eq("template", w.template).eq("started_at", t.startIso).limit(1);
      if (dupErr) { out.failed++; continue; }
      if (dup?.length) { await drop(); continue; }
      const done = w.exercises.reduce((a, e) => a + e.sets.length, 0);
      const xp = workoutXp({ doneSets: done, totalSets: Math.max(done, Math.min(w.total ?? done, 60)), prs: 0, seconds: t.seconds }).xp;
      const { data: wk, error: e1 } = await db.from("workouts").insert({ user_id: r.user_id, day: r.key.slice(14, 24), template: w.template, started_at: t.startIso, finished_at: new Date(t.finished).toISOString(), fun: null, xp }).select("id").single();
      if (e1 || !wk) { out.failed++; logError("cron:entrenos", "insert_failed", { code: e1?.code }); continue; }
      const { error: e2 } = await db.from("workout_sets").insert(w.exercises.flatMap((e) => e.sets.map((s, i) => ({ workout_id: wk.id, user_id: r.user_id, exercise: e.id, set_no: i + 1, kg: s.kg, reps: s.reps, rir: s.rir }))));
      if (e2) { await db.from("workouts").delete().eq("id", wk.id); out.failed++; logError("cron:entrenos", "sets_failed", { code: e2.code }); continue; }
      if (xp > 0) await db.from("xp_events").insert({ user_id: r.user_id, kind: "workout", xp });
      await drop();
      out.saved++;
    } catch (e) { out.failed++; logError("cron:entrenos", "draft_failed", { kind: errCode(e) }); }
  }
  return out;
}
