// Pruebas: guarda una tarjeta con las reglas del servidor (cardSaveContext + saveVerifiedCard), sin el formulario de Stripe.
// Por defecto es de ONVO, como las que ya estaban guardadas antes del 16 dic 2026: así las pruebas del motor siguen cubriendo el
// cobro de esas tarjetas. `provider: "stripe"` la deja como las nuevas.
import type { Viewer } from "@/lib/supabase/server";
import type { Billing, PlanId } from "./plans";
import type { Consent } from "./trial-billing";

type Input = { paymentMethodId: string; plan: PlanId; billing: Billing; condo?: string | null; consent?: Consent; provider?: "onvo" | "stripe"; customerId?: string; last4?: string };

export async function guardarTarjeta(v: Viewer, i: Input, now = new Date()) {
  const { adminClient } = await import("@/lib/supabase/admin");
  const tb = await import("./trial-billing");
  const db = adminClient()!;
  const { data } = await db.from("billing_customers").select("provider_customer_id").eq("user_id", v.id).maybeSingle();
  const ctx = await tb.cardSaveContext(db, v, now);
  return tb.saveVerifiedCard(db, v, {
    provider: i.provider ?? "onvo", customerId: i.customerId ?? (data?.provider_customer_id as string | undefined) ?? "cus_1", paymentMethodId: i.paymentMethodId,
    brand: "visa", last4: i.last4 ?? "4242", expMonth: 12, expYear: 2030,
  }, { plan: i.plan, billing: i.billing, condo: i.condo ?? null, consent: i.consent ?? null }, ctx.row, ctx.plan, now);
}
