// Compras dentro de la app con Apple o Google Play (RevenueCat). Solo se carga en la app nativa, con import().
// El teléfono compra; el acceso lo da el servidor después de preguntarle a RevenueCat (/api/pagos/tienda).
import type { PurchasesPackage, SubscriptionOption } from "@revenuecat/purchases-capacitor";
import type { Billing, PlanId } from "@/lib/plans";
import { productKey, STORE_PRODUCTS, type StoreOptions } from "@/lib/store-products";

export type StorePlan = { id: string; plan: PlanId; billing: Billing; price: string; currency: string; amount: number; /** Días gratis que la tienda le da a esta persona; 0 si ya los usó o no se sabe. */ freeDays: number;
  /** Google Play: lo que cuesta su primer mes, en su moneda. Apple no lo deja leer. */ intro?: string; /** Ya tuvo un plan de Apple: su código de primer mes no le sirve. */ returning: boolean;
  pkg: PurchasesPackage; /** Google Play: la oferta exacta que se mostró y que se compra. */ option?: SubscriptionOption };
export type BuyResult = "listo" | "cancelado" | "pendiente" | "otra_cuenta" | "error";
export type Answer<T> = ({ ok: true } & T) | { ok: false; code: string; error: string };

const PENDING = "bb_compra_tienda";
/** Una compra empezada y sin confirmar (cerró la app, se quedó sin internet o fue a canjear): se revisa al volver. */
export const pendingFor = (userId: string) => { try { return localStorage.getItem(PENDING) === userId; } catch { return false; } };
export const setPending = (userId: string | null) => { try { if (userId) localStorage.setItem(PENDING, userId); else localStorage.removeItem(PENDING); } catch { /* sin almacenamiento: igual está Restaurar */ } };

export async function ask<T>(action: "opciones" | "confirmar"): Promise<Answer<T>> {
  try {
    const r = await fetch("/api/pagos/tienda", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }), signal: AbortSignal.timeout(15_000) });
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

/** Un primer mes de un solo cobro, que es lo que dice la pantalla. Otra forma de descuento no se ofrece. */
const firstMonth = (x: SubscriptionOption) => { const i = x.introPhase; return i && i.billingPeriod.unit === "MONTH" && i.billingPeriod.value === 1 && (i.billingCycleCount ?? 1) === 1 ? i : null; };

/**
 * Google Play: qué oferta se muestra y se compra. Se elige aquí porque RevenueCat tomaría siempre la más barata, también para
 * quien ya usó su primer mes al 50 % en la web. Pura y probada.
 */
export function pickOption(all: SubscriptionOption[] | null | undefined, half: boolean): SubscriptionOption | null {
  const list = (all ?? []).filter((x) => !x.isPrepaid && !x.installmentsInfo && x.fullPricePhase);
  const withHalf = half ? list.filter(firstMonth).sort((a, b) => Number(!!b.freePhase) - Number(!!a.freePhase))[0] : null;
  return withHalf ?? list.find((x) => x.freePhase && !x.introPhase) ?? list.find((x) => x.isBasePlan) ?? null;
}

function googlePlan(pkg: PurchasesPackage, half: boolean): StorePlan | null {
  const option = pickOption(pkg.product.subscriptionOptions, half);
  const full = option?.fullPricePhase, free = option?.freePhase;
  if (!option || !full) return null;
  const id = productKey(pkg.product.identifier);
  return {
    id, ...STORE_PRODUCTS[id], price: full.price.formatted, currency: full.price.currencyCode, amount: full.price.amountMicros / 1e6, returning: false, pkg, option,
    freeDays: free ? (DAYS[free.billingPeriod.unit] ?? 0) * free.billingPeriod.value * (free.billingCycleCount || 1) : 0,
    intro: firstMonth(option)?.price.formatted,
  };
}

/** Los planes con el precio que da la tienda para el país de la persona. Vacío si faltan productos: mejor nada que un plan a medias. */
export async function loadPlans(o: StoreOptions): Promise<StorePlan[]> {
  const { Purchases: P } = await sdk(o);
  const pkgs = ((await P.getOfferings()).current?.availablePackages ?? []).filter((p) => STORE_PRODUCTS[productKey(p.product.identifier)]);
  if (!pkgs.length) return [];
  if (o.store === "google") return pkgs.flatMap((p) => googlePlan(p, o.half) ?? []);
  const elig = await P.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: pkgs.map((p) => p.product.identifier) }).catch(() => ({} as Record<string, { status: number }>));
  return pkgs.map((pkg) => {
    const { identifier: id, priceString, currencyCode, price, introPrice: intro } = pkg.product;
    const status = elig[id]?.status; // 1: ya lo usó, 2: le toca (INTRO_ELIGIBILITY_STATUS)
    return {
      id, ...STORE_PRODUCTS[id], price: priceString, currency: currencyCode, amount: price, returning: status === 1, pkg,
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
  try {
    const { Purchases: P } = await sdk(o);
    if (p.option) await P.purchaseSubscriptionOption({ subscriptionOption: p.option }); else await P.purchasePackage({ aPackage: p.pkg });
    return "listo";
  } catch (e) { return failure(e); }
}
export async function restore(o: StoreOptions): Promise<BuyResult> {
  try { await (await sdk(o)).Purchases.restorePurchases(); return "listo"; } catch (e) { return failure(e); }
}
/** Al volver del canje de Apple o de una compra a medias: manda a RevenueCat lo que la tienda ya tiene en el teléfono. */
export async function catchUp(o: StoreOptions): Promise<BuyResult> {
  try { await (await sdk(o)).Purchases.syncPurchases(); return "listo"; } catch (e) { return failure(e); }
}
