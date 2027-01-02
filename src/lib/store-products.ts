// Los cuatro planes, con el mismo identificador en App Store Connect y en Google Play. Se escriben allá tal cual y no se reutilizan.
// En Google Play son cuatro suscripciones, cada una con un solo plan básico (`mes` o `anual`).
import type { Billing, PlanId } from "@/lib/plans";
import type { Entitlements } from "@/lib/entitlements";
import type { Store } from "@/lib/store-plan";

export const STORE_PRODUCTS: Record<string, { plan: PlanId; billing: Billing }> = {
  "app.bananaburn.entreno.mes": { plan: "entreno", billing: "mes" },
  "app.bananaburn.entreno.anual": { plan: "entreno", billing: "anual" },
  "app.bananaburn.completo.mes": { plan: "completo", billing: "mes" },
  "app.bananaburn.completo.anual": { plan: "completo", billing: "anual" },
};
export const storeProductId = (plan: PlanId, billing: Billing) => `app.bananaburn.${plan}.${billing}`;

/** Google Play agrega el plan básico al identificador (`suscripcion:plan`). */
export const productKey = (id: string) => id.split(":")[0];

/** Lo que la pantalla de compra recibe del servidor. */
export type StoreOptions = {
  store: Store; key: string; userId: string;
  /** ¿Le toca el primer mes al 50 %? En Google Play viene en la oferta; en Apple, en el código. */ half: boolean;
  /** Solo Apple: abre el canje con el código puesto. */ redeem: Record<PlanId, string> | null;
};

export const redeemUrl = (appId: string, code: string) => `https://apps.apple.com/redeem?ctx=offercodes&id=${appId}&code=${encodeURIComponent(code)}`;

/** ¿Se le puede vender un plan en la app? No si ya paga, si tiene un cobro en camino o si ya tiene acceso por otra vía. */
export function canBuyInApp(ent: Pick<Entitlements, "access" | "status" | "charge" | "fromSubscription">): boolean {
  if (ent.access !== "none" && ent.access !== "trial") return false;
  if (ent.fromSubscription || ["active", "trialing", "past_due", "canceling"].includes(ent.status)) return false;
  return !ent.charge || !["programado", "procesando", "reintento"].includes(ent.charge.phase);
}
