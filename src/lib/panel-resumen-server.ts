import "server-only";
// Lee de la base (service_role, solo lectura) lo que necesita el resumen del dashboard. Lanza si una lectura falla: es mejor
// no publicar nada que publicar un total incompleto.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, crDay, type SubRow } from "@/lib/admin-kpis";
import { panelResumen, type PanelResumen, type PanelRows } from "@/lib/panel-resumen";

const PAGE = 1000, CAP = 50_000;
type Res = { data: unknown[] | null; error: unknown };

async function readAll<T>(page: (from: number, to: number) => PromiseLike<Res>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return out;
    if (out.length >= CAP) throw new Error("tope de filas");
  }
}

export async function loadPanelResumen(db: SupabaseClient, now = new Date()): Promise<PanelResumen> {
  // 45 días: alcanza para saber cuánto lleva sin entrar un cliente mensual.
  const from = addDays(crDay(now), -45);
  const days = (table: string) => readAll<{ user_id: string; day: string }>((a, b) => db.from(table).select("user_id,day").gte("day", from).order("day").order("user_id").range(a, b));
  const [profiles, testers, subs, workouts, meals, logs, weights, payments] = await Promise.all([
    readAll<PanelRows["profiles"][number]>((a, b) => db.from("profiles").select("id,created_at,role,plan").order("id").range(a, b)),
    readAll<{ user_id: string }>((a, b) => db.from("tester_grants").select("user_id").order("id").range(a, b)),
    readAll<SubRow>((a, b) => db.from("subscriptions").select("user_id,status,plan,billing,price_id,current_period_end,cancel_at_period_end,created_at").in("status", ["active", "past_due", "trialing"]).order("id").range(a, b)),
    // Solo entrenos terminados.
    readAll<{ user_id: string; day: string }>((a, b) => db.from("workouts").select("user_id,day").gte("day", from).not("finished_at", "is", null).order("id").range(a, b)),
    days("meals"), days("daily_logs"), days("weights"),
    readAll<PanelRows["payments"][number]>((a, b) => db.from("payment_events").select("user_id,amount_minor,created_at:received_at").eq("type", "charge.approved").eq("status", "processed").order("id").range(a, b)),
  ]);
  return panelResumen({ profiles, testers: testers.map((t) => t.user_id), subs, workouts, meals, other: [...logs, ...weights], payments }, now);
}
