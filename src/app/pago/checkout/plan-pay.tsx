"use client";
import { useRouter } from "next/navigation";
import { CardForm } from "@/components/pagos/card-form";
import type { PlanChoice } from "@/components/pagos/plan-picker";
import { consentAmounts, consentFor } from "@/lib/billing-consent";
import { money } from "@/lib/copy";

/** Pagar el plan hoy. `promo`: si el servidor le da el 50 % del primer mes (lo vuelve a revisar al cobrar). */
export function PlanPay({ choice, promo }: { choice: PlanChoice; promo: boolean }) {
  const router = useRouter();
  const label = `Pagar ${money(consentAmounts(choice.plan, choice.billing, promo).firstMinor / 100)}`;
  return (
    <CardForm choice={choice} demo={false} payToday submitLabel={label} note={null}
      consent={(p = promo) => consentFor({ button: p === promo ? label : `Pagar ${money(consentAmounts(choice.plan, choice.billing, p).firstMinor / 100)}`, ...choice, promo: p, day: null, today: true })}
      onSaved={(r) => router.replace(`/pago/exito${r.sub ? `?s=${encodeURIComponent(r.sub)}` : ""}`)} />
  );
}
