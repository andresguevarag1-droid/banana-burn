// Monto, vigencia y periodo de un plan pagado. Puro: lo usan servidor y pruebas.
import { PLANS, type Billing, type PlanId } from "./plans";

/** Monto esperado en centavos de USD según plans.ts. */
export function expectedAmountMinor(plan: PlanId, billing: Billing) {
  const p = PLANS.find((x) => x.id === plan)!;
  return Math.round(p.price[billing] * 100);
}

/** Plan del perfil que corresponde a una suscripción. */
export function profilePlanFor(sub: { plan: string | null; status: string; current_period_end: string | null; cancel_at_period_end?: boolean | null }, now = new Date()): "entreno" | "completo" | "free" {
  const plan = sub.plan === "entreno" || sub.plan === "completo" ? sub.plan : null;
  if (!plan) return "free";
  const end = sub.current_period_end ? new Date(sub.current_period_end).getTime() : 0;
  // #357 (30 nov 2026): el mes 2 sin pagar no da acceso. Activa con el periodo vencido: 1 día para que corra el cobro de la
  // renovación (cron de las 00:20). Cobro rechazado (past_due): sin gracia, el acceso se pausa hasta pagar.
  const graceMs = 24 * 3600 * 1000;
  if (sub.status === "active" || sub.status === "trialing") return !end || end + graceMs > now.getTime() ? plan : "free";
  if (sub.status === "past_due") return end > now.getTime() ? plan : "free";
  if (sub.status === "canceled") return sub.cancel_at_period_end && end > now.getTime() ? plan : "free";
  return "free";
}

/** Fin del periodo pagado: un mes o un año después del inicio. */
export function estimatePeriodEnd(start: Date, billing: Billing) {
  const d = new Date(start);
  if (billing === "anual") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}
