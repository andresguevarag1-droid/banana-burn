import "server-only";
// ¿La sesión es de alguien del equipo? Para que el dashboard no cuente nuestro propio uso como si fuera de clientes.
import { STAFF } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";

const TTL = 10 * 60_000, MAX = 500;
const seen = new Map<string, { team: boolean; at: number }>();

/** Se recuerda 10 minutos por instancia. Ante cualquier duda, false: el evento cuenta. */
export async function isTeam(uid: string | null, now = Date.now()): Promise<boolean> {
  if (!uid) return false;
  const hit = seen.get(uid);
  if (hit && now - hit.at < TTL) return hit.team;
  try {
    const db = adminClient();
    if (!db) return false;
    const { data, error } = await db.from("profiles").select("role").eq("id", uid).limit(1);
    if (error) return false;
    const team = STAFF.includes((data?.[0] as { role?: string } | undefined)?.role as never);
    if (seen.size >= MAX) seen.clear();
    seen.set(uid, { team, at: now });
    return team;
  } catch { return false; }
}
