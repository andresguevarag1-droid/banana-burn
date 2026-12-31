// Planes comprados en la tienda de Apple (0091). Puro: lo usan servidor, pantallas y pruebas.
// Regla: lo que se compró con Apple lo cobra, cancela y devuelve Apple. Desde aquí nunca se cobra, se cancela ni se reemplaza.

export const APPLE_PREFIX = "apl:";
/** Donde la persona administra su suscripción de Apple (funciona en la app y en la web). */
export const APPLE_MANAGE_URL = "https://apps.apple.com/account/subscriptions";
export const APPLE_REFUND_URL = "https://reportaproblem.apple.com";

type Row = { provider?: string | null; provider_subscription_id?: string | null };
/** Por `provider` o por el prefijo del identificador: algunos selects viejos no traen `provider`. */
export const isApplePlan = (r: Row | null | undefined): boolean => r?.provider === "apple" || !!r?.provider_subscription_id?.startsWith(APPLE_PREFIX);

/** ¿Apple todavía puede cobrarle? Vigente, en prueba o reintentando el pago, y sin cancelar. */
export const appleRenews = (r: Row & { status: string; cancel_at_period_end?: boolean | null }): boolean =>
  isApplePlan(r) && ["active", "trialing", "past_due"].includes(r.status) && !r.cancel_at_period_end;

export const APPLE_ACTIVE_MSG = "Tu plan lo cobra Apple. Para no pagar dos veces, primero cancélalo en tu iPhone: Ajustes, tu nombre, Suscripciones.";
export const APPLE_CANCEL_MSG = "Tu plan lo cobra Apple y solo se cancela ahí. En tu iPhone abre Ajustes, toca tu nombre y luego Suscripciones.";
