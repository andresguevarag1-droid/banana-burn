// Los cuatro planes en App Store Connect. Estos identificadores se escriben allá tal cual y Apple no deja reutilizarlos.
import type { Billing, PlanId } from "@/lib/plans";
import type { Entitlements } from "@/lib/entitlements";

export const APPLE_PRODUCTS: Record<string, { plan: PlanId; billing: Billing }> = {
  "app.bananaburn.entreno.mes": { plan: "entreno", billing: "mes" },
  "app.bananaburn.entreno.anual": { plan: "entreno", billing: "anual" },
  "app.bananaburn.completo.mes": { plan: "completo", billing: "mes" },
  "app.bananaburn.completo.anual": { plan: "completo", billing: "anual" },
};
export const appleProductId = (plan: PlanId, billing: Billing) => `app.bananaburn.${plan}.${billing}`;

/** Lo que la pantalla de compra recibe del servidor. */
export type StoreOptions = { key: string; userId: string; /** Primer mes al 50 %: abre el canje de Apple con el código puesto. */ redeem: Record<PlanId, string> | null };

export const redeemUrl = (appId: string, code: string) => `https://apps.apple.com/redeem?ctx=offercodes&id=${appId}&code=${encodeURIComponent(code)}`;

/** ¿Se le puede vender un plan en la app? No si ya paga, si tiene un cobro en camino o si ya tiene acceso por otra vía. */
export function canBuyInApp(ent: Pick<Entitlements, "access" | "status" | "charge" | "fromSubscription">): boolean {
  if (ent.access !== "none" && ent.access !== "trial") return false;
  if (ent.fromSubscription || ["active", "trialing", "past_due", "canceling"].includes(ent.status)) return false;
  return !ent.charge || !["programado", "procesando", "reintento"].includes(ent.charge.phase);
}
