// Resumen del negocio para el dashboard (30 dic 2026). Un cron por hora lo deja en el log del servidor como una sola línea
// {"kind":"panel",…} y el dashboard la lee de Vercel. Solo totales y fechas: nunca nombres, correos ni ids.
// Sin el equipo ni los testers que no pagan. Reglas puras; la lectura de la base está en panel-resumen-server.ts.
import { activityMap, addDays, crDay, dayDiff, mrr, pct, type SubRow } from "@/lib/admin-kpis";

export type PanelRows = {
  profiles: { id: string; created_at: string; role: string | null; plan: string | null }[];
  testers: string[];
  subs: SubRow[];
  workouts: { user_id: string; day: string }[];
  meals: { user_id: string; day: string }[];
  /** Cualquier otra señal de uso (registro diario, pesaje). */
  other: { user_id: string; day: string }[];
  /** Cobros de suscripción aprobados y activados. */
  payments: { user_id: string | null; amount_minor: number | null; created_at: string }[];
};

export type PanelResumen = {
  clientes: number; mrr: number; cobro_fallido: number;
  /** Con la tarjeta guardada dentro de sus días gratis y sin cancelar. */
  prueba: number; prueba_cancelada: number; prueba_entreno: number; prueba_comida: number; prueba_sin_uso: number;
  /** [fecha de Costa Rica, cuántas pruebas se cobran ese día]. */
  cobros: [string, number][];
  /** Clientes que renuevan: [fecha, días sin usar la app o null si nunca]. */
  renuevan: [string, number | null][];
  cuentas_hoy: number; cuentas_7d: number; activos_hoy: number; activos_7d: number;
  entrenos_hoy: number; entrenos_7d: number; entrenaron_7d: number; comidas_7d: number; anotaron_7d: number;
  /** De las cuentas de los últimos 14 días que ya tuvieron un día siguiente: cuántas usaron la app ese día. */
  d1_base: number; d1_volvieron: number; d1_pct: number;
  /** [mes, cobros, dólares cobrados antes de comisiones]. El log de Vercel solo guarda unas semanas; la base, todo. */
  pagos: [string, number, number][];
};

const STAFF = new Set(["coach", "support", "admin", "superadmin"]);
/** Una lista fija de fechas nunca crece sin fin en el log. */
const MAX_LIST = 40;

export function panelResumen(r: PanelRows, now = new Date()): PanelResumen {
  const today = crDay(now), from7 = addDays(today, -6), from14 = addDays(today, -14);
  // Un tester que además paga su plan es un cliente: cuenta.
  const pays = new Set(r.subs.filter((s) => s.status === "active" || s.status === "past_due").map((s) => s.user_id));
  const out = new Set([...r.testers.filter((id) => !pays.has(id)), ...r.profiles.filter((p) => STAFF.has(p.role ?? "")).map((p) => p.id)]);
  const people = r.profiles.filter((p) => !out.has(p.id));
  const planOf = new Map(people.map((p) => [p.id, p.plan]));
  const mine = <T extends { user_id: string }>(rows: T[]) => rows.filter((x) => planOf.has(x.user_id) && !out.has(x.user_id));
  const workouts = mine(r.workouts), meals = mine(r.meals);
  const act = activityMap([...workouts, ...meals, ...mine(r.other)]);
  const last = (id?: string) => [...(act.get(id ?? "") ?? [])].filter((d) => d <= today).sort().at(-1) ?? null;
  const live = (s: SubRow) => !!s.user_id && planOf.has(s.user_id) && (!s.current_period_end || Date.parse(s.current_period_end) > now.getTime());

  // Una persona cuenta una vez, aunque tenga varias filas.
  const uniq = (rows: SubRow[]) => [...new Map(rows.map((s) => [s.user_id, s])).values()];
  const paying = uniq(r.subs.filter((s) => s.status === "active" && live(s)));
  const failed = uniq(r.subs.filter((s) => s.status === "past_due" && !!s.user_id && planOf.has(s.user_id)));
  const trials = uniq(r.subs.filter((s) => s.status === "trialing" && live(s)));
  const going = trials.filter((s) => !s.cancel_at_period_end);
  const since = (s: SubRow, rows: { user_id: string; day: string }[]) => rows.some((x) => x.user_id === s.user_id && x.day >= crDay(s.created_at ?? now));
  const trained = going.filter((s) => since(s, workouts)), ate = going.filter((s) => since(s, meals));

  const byDay = new Map<string, number>();
  for (const s of going) if (s.current_period_end) { const d = crDay(s.current_period_end); byDay.set(d, (byDay.get(d) ?? 0) + 1); }
  const renuevan = paying.filter((s) => s.current_period_end && !s.cancel_at_period_end)
    .map((s): [string, number | null] => { const l = last(s.user_id); return [crDay(s.current_period_end!), l ? dayDiff(l, today) : null]; });

  const byMonth = new Map<string, [number, number]>();
  for (const x of r.payments) {
    if (!x.user_id || !planOf.has(x.user_id)) continue;
    const m = crDay(x.created_at).slice(0, 7), [c, usd] = byMonth.get(m) ?? [0, 0];
    byMonth.set(m, [c + 1, usd + (x.amount_minor ?? 0)]);
  }

  const inDays = (rows: { day: string }[], from: string) => rows.filter((x) => x.day >= from && x.day <= today);
  const w7 = inDays(workouts, from7) as typeof workouts, m7 = inDays(meals, from7) as typeof meals;
  const created = people.map((p) => ({ id: p.id, day: crDay(p.created_at) }));
  // El día siguiente tiene que haber terminado: las cuentas de ayer todavía están a tiempo.
  const cohort = created.filter((p) => p.day >= from14 && addDays(p.day, 1) < today);
  const back = cohort.filter((p) => act.get(p.id)?.has(addDays(p.day, 1)));
  const activeSince = (from: string) => [...act.values()].filter((days) => [...days].some((d) => d >= from && d <= today)).length;
  const n = (rows: { user_id: string }[]) => new Set(rows.map((x) => x.user_id)).size;
  return {
    clientes: paying.length, mrr: mrr(paying, (id) => planOf.get(id ?? "")).total, cobro_fallido: failed.length,
    prueba: going.length, prueba_cancelada: trials.length - going.length, prueba_entreno: trained.length, prueba_comida: ate.length,
    prueba_sin_uso: going.filter((s) => !trained.includes(s) && !ate.includes(s)).length,
    cobros: [...byDay].sort(([a], [b]) => a.localeCompare(b)).slice(0, MAX_LIST), renuevan: renuevan.sort(([a], [b]) => a.localeCompare(b)).slice(0, MAX_LIST),
    cuentas_hoy: created.filter((p) => p.day === today).length, cuentas_7d: created.filter((p) => p.day >= from7).length,
    activos_hoy: activeSince(today), activos_7d: activeSince(from7),
    entrenos_hoy: inDays(workouts, today).length, entrenos_7d: w7.length, entrenaron_7d: n(w7), comidas_7d: m7.length, anotaron_7d: n(m7),
    d1_base: cohort.length, d1_volvieron: back.length, d1_pct: pct(back.length, cohort.length),
    pagos: [...byMonth].sort(([a], [b]) => a.localeCompare(b)).slice(-24).map(([m, [c, minor]]): [string, number, number] => [m, c, minor / 100]),
  };
}
