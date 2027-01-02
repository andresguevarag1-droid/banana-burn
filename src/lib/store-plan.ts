// Planes comprados en una tienda de apps: Apple (0091) o Google Play (0092). Puro: lo usan servidor, pantallas y pruebas.
// Regla: lo que se compró en una tienda lo cobra, cancela y devuelve esa tienda. Desde aquí nunca se cobra, cancela ni reemplaza.
import type { AppPlatform } from "@/lib/platform-ua";

export type Store = "apple" | "google";
export const STORES: readonly Store[] = ["apple", "google"];
/** Para dejar fuera los planes de tienda en una consulta: `.not("provider", "in", NOT_STORES)`. */
export const NOT_STORES = "(apple,google)";
export const STORE_PREFIX: Record<Store, string> = { apple: "apl:", google: "gpl:" };
export const STORE_NAME: Record<Store, string> = { apple: "Apple", google: "Google Play" };
/** Donde la persona administra su suscripción (funciona en la app y en la web). */
export const STORE_MANAGE_URL: Record<Store, string> = { apple: "https://apps.apple.com/account/subscriptions", google: "https://play.google.com/store/account/subscriptions?package=app.bananaburn" };
export const STORE_REFUND_URL: Record<Store, string> = { apple: "https://reportaproblem.apple.com", google: "https://play.google.com/store/account/orderhistory" };

type Row = { provider?: string | null; provider_subscription_id?: string | null };
/** Por `provider` o por el prefijo del identificador: algunos selects viejos no traen `provider`. */
export const storeOf = (r: Row | null | undefined): Store | null =>
  STORES.find((s) => r?.provider === s || !!r?.provider_subscription_id?.startsWith(STORE_PREFIX[s])) ?? null;
export const isStorePlan = (r: Row | null | undefined): boolean => storeOf(r) !== null;

/** ¿La tienda todavía puede cobrarle? Vigente, en prueba, en pausa o reintentando el pago, y sin cancelar. */
export const storeRenews = (r: Row & { status: string; cancel_at_period_end?: boolean | null }): boolean =>
  isStorePlan(r) && ["active", "trialing", "past_due"].includes(r.status) && !r.cancel_at_period_end;

export const STORE_ACTIVE_MSG: Record<Store, string> = {
  apple: "Tu plan lo cobra Apple. Para no pagar dos veces, primero cancélalo en tu iPhone: Ajustes, tu nombre, Suscripciones.",
  google: "Tu plan lo cobra Google Play. Para no pagar dos veces, primero cancélalo en Google Play: tu foto, Pagos y suscripciones, Suscripciones.",
};
export const STORE_CANCEL_MSG: Record<Store, string> = {
  apple: "Tu plan lo cobra Apple y solo se cancela ahí. En tu iPhone abre Ajustes, toca tu nombre y luego Suscripciones.",
  google: "Tu plan lo cobra Google Play y solo se cancela ahí. Abre Google Play, toca tu foto, Pagos y suscripciones y luego Suscripciones.",
};

/** Cada tienda prohíbe nombrar a la otra dentro de la app: ahí el plan se explica sin decir dónde se compró. */
export const canNameStore = (store: Store, platform: AppPlatform): boolean => platform === "web" || (platform === "ios") === (store === "apple");
