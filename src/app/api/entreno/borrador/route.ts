import { isSameOrigin } from "@/lib/security";
import { hitLimit, tooMany } from "@/lib/security/limits";
import { createClient, getViewer } from "@/lib/supabase/server";
import { draftsMissing } from "@/lib/entreno-en-curso-server";
import { doneCount, finishedFrom, keyDay, readDraft } from "@/lib/entreno-en-curso";
import { normalizeWorkout } from "@/app/(app)/app/entreno/validate";
import { errCode, logError } from "@/lib/log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 30_000;
const res = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Respaldo del entreno en curso (0086): el reproductor lo manda en cada serie (fetch) y al salir (sendBeacon). Solo lo de la
 * persona con sesión (RLS). Sin series hechas, borra el respaldo. Un envío viejo que llega tarde no pisa uno más nuevo, y uno
 * que llega después de guardar el entreno no lo revive. 204 = listo; 503 = todavía no hay dónde guardarlo (sigue en el teléfono).
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return res(403);
  const text = await req.text().catch(() => "");
  if (!text || text.length > MAX_BODY) return res(text ? 413 : 400);
  let b: { key?: unknown; state?: unknown };
  try { b = JSON.parse(text); } catch { return res(400); }
  const key = typeof b?.key === "string" && b.key.length <= 140 ? b.key : "";
  const day = keyDay(key);
  if (!day) return res(400);
  const v = await getViewer();
  if (!v) return res(401);
  if (v.demo) return res(204);
  const lim = await hitLimit("entreno:borrador", v.id);
  if (!lim.ok) return tooMany(lim);
  try {
    const sb = await createClient();
    const d = readDraft(key, b.state);
    if (!d) {
      const s = b.state as { rows?: unknown } | null;
      if (!s || !Array.isArray(s.rows) || doneCount(s as never) > 0) return res(400);
      const r = await sb.from("workout_drafts").delete().eq("user_id", v.id).eq("key", key);
      return res(r.error && !draftsMissing(r.error.code) ? 500 : 204);
    }
    const w = finishedFrom(d);
    const ok = w && normalizeWorkout(w);
    if (!w || !ok || d.done > 300) return res(400);
    const startIso = new Date(w.startedAt).toISOString();
    const [prev, saved] = await Promise.all([
      sb.from("workout_drafts").select("saved_at").eq("user_id", v.id).eq("key", key).maybeSingle(),
      sb.from("workouts").select("id").eq("user_id", v.id).eq("template", w.template).eq("started_at", startIso).limit(1),
    ]);
    if (prev.error) return res(draftsMissing(prev.error.code) ? 503 : 500);
    if (saved.data?.length) { await sb.from("workout_drafts").delete().eq("user_id", v.id).eq("key", key); return res(204); }
    if (prev.data && Date.parse(prev.data.saved_at as string) > d.savedAt) return res(204);
    const { error } = await sb.from("workout_drafts").upsert({
      user_id: v.id, key, day, template: w.template, title: d.title || null, url: d.url, started_at: startIso, saved_at: new Date(Math.min(d.savedAt, Date.now() + 60_000)).toISOString(),
      done: d.done, total: Math.min(d.total, 300), state: d.state, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,key" });
    if (error) { logError("entreno", "draft_failed", { code: error.code }); return res(500); }
    return res(204);
  } catch (e) { logError("entreno", "draft_failed", { kind: errCode(e) }); return res(500); }
}
