// #357: lo que Mi plan muestra de la garantía de 7 días. Demo: ?demo=garantia o ?demo=garantia-pedida.
import "server-only";
import { createClient } from "@/lib/supabase/server";
import { loadGuarantee } from "@/lib/garantia-server";
import { GUARANTEE_DAYS } from "@/lib/garantia";
import { PLANS } from "@/lib/plans";
import { promoPrice } from "@/lib/trial";
import type { GuaranteeView } from "./guarantee-panel";

/** #357: la garantía de 7 días (pago desde el día 1). Demo: ?demo=garantia o ?demo=garantia-pedida. */
export async function guaranteeView(v: { id: string; demo: boolean }, demo: string | undefined): Promise<GuaranteeView | null> {
  if (v.demo) {
    const now = Date.now();
    if (demo === "garantia") return { state: "disponible", amount: 4.99, until: new Date(now + (GUARANTEE_DAYS - 1) * 86_400_000).toISOString() };
    if (demo === "garantia-pedida") return { state: "pedida", status: "pendiente", requestedAt: new Date(now).toISOString(), amount: 4.99 };
    return null;
  }
  const sb = await createClient();
  const { data: prof } = await sb.from("profiles").select("created_at").eq("id", v.id).maybeSingle();
  const g = await loadGuarantee(sb, v.id, (prof?.created_at as string | undefined) ?? null).catch(() => null);
  if (!g || g.state === "no") return null;
  if (g.state === "disponible") {
    const { data: tc } = await sb.from("trial_charges").select("amount_minor,status").eq("user_id", v.id).maybeSingle();
    // #357: pago de hoy en la página de Tilopay con el 50 % (orden "bbc-p…"): no hay trial_charges.
    const tlpPromo = g.sub.provider_subscription_id?.startsWith("tlp:bbc-p") && g.sub.billing === "mes" && (g.sub.plan === "entreno" || g.sub.plan === "completo") ? promoPrice(g.sub.plan) : null;
    const amount = tc && tc.status === "succeeded" ? Number(tc.amount_minor) / 100 : tlpPromo;
    const plan = PLANS.find((p) => p.id === g.sub.plan);
    const full = plan && (g.sub.billing === "mes" || g.sub.billing === "anual") ? plan.price[g.sub.billing] : null;
    const value = amount ?? full;
    return value ? { state: "disponible", amount: value, until: g.until } : null;
  }
  return { state: "pedida", status: g.status, requestedAt: g.requestedAt, amount: null };
}

