// Compras de Apple dentro de la app (RevenueCat). Solo se carga en la app de iPhone, con import().
// El teléfono compra; el acceso lo da el servidor después de preguntarle a RevenueCat (/api/pagos/apple).
import type { PurchasesPackage } from "@revenuecat/purchases-capacitor";
import type { Billing, PlanId } from "@/lib/plans";
import { APPLE_PRODUCTS, type StoreOptions } from "@/lib/store-products";

export type StorePlan = { id: string; plan: PlanId; billing: Billing; price: string; currency: string; amount: number; /** Días gratis que Apple le da a esta persona; 0 si ya los usó o no se sabe. */ freeDays: number; /** Ya tuvo un plan de Apple: su código de primer mes no le sirve. */ returning: boolean; pkg: PurchasesPackage };
export type BuyResult = "listo" | "cancelado" | "pendiente" | "otra_cuenta" | "error";
export type Answer<T> = ({ ok: true } & T) | { ok: false; code: string; error: string };

const PENDING = "bb_compra_apple";
/** Una compra empezada y sin confirmar (cerró la app, se quedó sin internet o fue a canjear): se revisa al volver. */
export const pendingFor = (userId: string) => { try { return localStorage.getItem(PENDING) === userId; } catch { return false; } };
export const setPending = (userId: string | null) => { try { if (userId) localStorage.setItem(PENDING, userId); else localStorage.removeItem(PENDING); } catch { /* sin almacenamiento: igual está Restaurar */ } };

export async function ask<T>(action: "opciones" | "confirmar"): Promise<Answer<T>> {
  try {
    const r = await fetch("/api/pagos/apple", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }), signal: AbortSignal.timeout(15_000) });
    return (await r.json()) as Answer<T>;
  } catch { return { ok: false, code: "sin_red", error: "Sin conexión. Revisa tu internet e intenta de nuevo." }; }
}

/** Siempre con el id de la cuenta que está adentro: nunca se compra como anónimo ni con la cuenta anterior del teléfono. */
async function sdk(o: Pick<StoreOptions, "key" | "userId">) {
  const { Purchases } = await import("@revenuecat/purchases-capacitor");
  if (!(await Purchases.isConfigured()).isConfigured) await Purchases.configure({ apiKey: o.key, appUserID: o.userId });
  else if ((await Purchases.getAppUserID()).appUserID !== o.userId) await Purchases.logIn({ appUserID: o.userId });
  // Dentro de un objeto: el plugin es un proxy que responde a cualquier nombre, también a `then`, y `await` se quedaría esperando.
  return { Purchases };
}

const DAYS: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };

/** Los planes con el precio que da Apple para el país de la persona. Vacío si faltan productos: mejor nada que un plan a medias. */
export async function loadPlans(o: StoreOptions): Promise<StorePlan[]> {
  const { Purchases: P } = await sdk(o);
  const pkgs = ((await P.getOfferings()).current?.availablePackages ?? []).filter((p) => APPLE_PRODUCTS[p.product.identifier]);
  if (!pkgs.length) return [];
  const elig = await P.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: pkgs.map((p) => p.product.identifier) }).catch(() => ({} as Record<string, { status: number }>));
  return pkgs.map((pkg) => {
    const { identifier: id, priceString, currencyCode, price, introPrice: intro } = pkg.product;
    const status = elig[id]?.status; // 1: ya lo usó, 2: le toca (INTRO_ELIGIBILITY_STATUS)
    return {
      id, ...APPLE_PRODUCTS[id], price: priceString, currency: currencyCode, amount: price, returning: status === 1, pkg,
      freeDays: status === 2 && intro?.price === 0 ? (DAYS[intro.periodUnit] ?? 0) * intro.periodNumberOfUnits * (intro.cycles || 1) : 0,
    };
  });
}

function failure(e: unknown): BuyResult {
  const { code, userCancelled } = (e ?? {}) as { code?: string | number; userCancelled?: boolean };
  if (userCancelled || String(code) === "1") return "cancelado";
  if (String(code) === "20") return "pendiente"; // Pedir permiso de compra (Familia) o el banco pide confirmar.
  return ["7", "13"].includes(String(code)) ? "otra_cuenta" : "error";
}

export async function buy(o: StoreOptions, p: StorePlan): Promise<BuyResult> {
  try { await (await sdk(o)).Purchases.purchasePackage({ aPackage: p.pkg }); return "listo"; } catch (e) { return failure(e); }
}
export async function restore(o: StoreOptions): Promise<BuyResult> {
  try { await (await sdk(o)).Purchases.restorePurchases(); return "listo"; } catch (e) { return failure(e); }
}
/** Al volver del canje de Apple o de una compra a medias: manda a RevenueCat lo que Apple ya tiene en el teléfono. */
export async function catchUp(o: StoreOptions): Promise<BuyResult> {
  try { await (await sdk(o)).Purchases.syncPurchases(); return "listo"; } catch (e) { return failure(e); }
}
