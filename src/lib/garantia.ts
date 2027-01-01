// #357: garantía de 7 días (decisión del 29 nov 2026). Desde el 1 dic la cuenta nueva paga al dejar la tarjeta y, durante
// los 7 días siguientes a su primer cobro, puede pedir la devolución desde Mi plan. Pura: la usan Mi plan, la ruta y las pruebas.
import { isStorePlan } from "@/lib/store-plan";
import { PAY_NOW_FROM, payNowFor } from "@/lib/card-required";

export const GUARANTEE_DAYS = 7;
const DAY = 86_400_000;

/** Lo que hace falta de cada suscripción (subscriptions). */
export type GuaranteeSub = { id: number; status: string; created_at: string; provider?: string | null; plan?: string | null; billing?: string | null; provider_subscription_id?: string | null };
/** Su solicitud, si ya la hizo (refund_requests). */
export type GuaranteeRequest = { status: "pendiente" | "reembolsado" | "rechazado"; requested_at: string } | null;

export type Guarantee =
  | { state: "disponible"; sub: GuaranteeSub; paidAt: string; until: string }
  | { state: "pedida"; status: "pendiente" | "reembolsado" | "rechazado"; requestedAt: string }
  | { state: "no" };

/** Un plan que llegó a cobrarse (las suscripciones "incomplete" o "expired" nunca se pagaron). */
const paid = (s: GuaranteeSub) => s.status !== "incomplete" && s.status !== "expired";

/**
 * La garantía vale una vez por cuenta, sobre su primer plan pagado si ese pago fue desde el 1 dic 2026 (pago desde el día 1;
 * desde esa fecha aplica a todas las cuentas), mientras siga activo y dentro de los 7 días desde ese cobro.
 */
export function guaranteeFor(i: { createdAt: string | null | undefined; subs: GuaranteeSub[]; request: GuaranteeRequest; now?: Date }): Guarantee {
  if (i.request) return { state: "pedida", status: i.request.status, requestedAt: i.request.requested_at };
  if (!payNowFor(i.createdAt, undefined, i.now)) return { state: "no" };
  const done = i.subs.filter(paid).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  if (done.length !== 1) return { state: "no" };
  const sub = done[0];
  // Lo que cobró Apple lo devuelve Apple (Mi plan enlaza su página).
  if (isStorePlan(sub)) return { state: "no" };
  if (sub.status !== "active" || Date.parse(sub.created_at) < Date.parse(PAY_NOW_FROM)) return { state: "no" };
  const t = Date.parse(sub.created_at);
  const until = t + GUARANTEE_DAYS * DAY;
  if (!Number.isFinite(t) || (i.now ?? new Date()).getTime() >= until) return { state: "no" };
  return { state: "disponible", sub, paidAt: sub.created_at, until: new Date(until).toISOString() };
}
