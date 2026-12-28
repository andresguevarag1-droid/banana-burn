import "server-only";
// Lectura del recorrido para /admin/embudo/recorrido. Sin el equipo (roles de staff).
import type { SupabaseClient } from "@supabase/supabase-js";
import { STAFF } from "@/lib/supabase/server";
import { allPages } from "@/lib/notify-run";
import { visitsOf, type Ev, type Visit } from "@/lib/recorrido";

export type Who = { name: string; plan: string | null };
export type Recorridos = { visits: Visit[]; who: Map<string, Who>; capped: boolean };
const COLS = "id,user_id,name,path,props,created_at", MAX = 20_000;

/** Visitas de los últimos `days` días, o todo lo de una cuenta (`user`) o un navegador (`vid`). Lanza si no se pudo leer. */
export async function loadRecorridos(db: SupabaseClient, q: { days: number; user?: string; vid?: string }, now = new Date()): Promise<Recorridos> {
  const since = new Date(now.getTime() - q.days * 86_400_000).toISOString();
  const read = async (f: (x: ReturnType<ReturnType<SupabaseClient["from"]>["select"]>) => typeof x) => {
    const r = await allPages<Ev>((a, b) => f(db.from("funnel_events").select(COLS)).gte("created_at", since).not("props->>sid", "is", null).order("id", { ascending: false }).range(a, b) as never, MAX);
    if (r.error) throw new Error(`eventos:${r.error.code}`);
    return r.data;
  };
  let events: Ev[];
  if (q.user) {
    // Lo suyo con sesión, más lo que hizo antes de crear la cuenta en esos mismos navegadores.
    const own = await read((x) => x.eq("user_id", q.user!));
    const vids = [...new Set(own.map((e) => String(e.props.vid ?? "")).filter(Boolean))].slice(0, 20);
    const before = vids.length ? await read((x) => x.is("user_id", null).in("props->>vid", vids)) : [];
    events = [...own, ...before];
  } else events = await read((x) => (q.vid ? x.eq("props->>vid", q.vid) : x));
  let visits = visitsOf(events);
  const ids = [...new Set(visits.map((v) => v.userId).filter((x): x is string => !!x))];
  const who = new Map<string, Who>(), staff = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from("profiles").select("id,full_name,plan,role").in("id", ids.slice(i, i + 200));
    if (error) throw new Error(`perfiles:${error.code}`);
    for (const p of (data ?? []) as { id: string; full_name: string | null; plan: string | null; role: string | null }[]) { who.set(p.id, { name: p.full_name || "Cuenta sin nombre", plan: p.plan }); if (STAFF.includes(p.role as never)) staff.add(p.id); }
  }
  if (!q.user && !q.vid) visits = visits.filter((v) => !v.userId || !staff.has(v.userId));
  return { visits, who, capped: events.length >= MAX };
}
