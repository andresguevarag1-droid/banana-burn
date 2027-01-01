"use client";
import { useT } from "@/lib/i18n/client";
import type { PlanChoice } from "@/components/pagos/plan-picker";
import { RetryPay } from "@/components/pagos/retry-pay";

/**
 * Renovación rechazada (past_due), aquí mismo (#tarjeta, el enlace del correo de pago rechazado): paga su plan con otra tarjeta en
 * la página de Stripe. Al confirmarse, el plan se reactiva desde hoy y reemplaza la renovación que no pasó.
 */
export function PastDueCard({ choice }: { choice: PlanChoice }) {
  const t = useT();
  return (
    <div id="tarjeta" className="mt-4 scroll-mt-24">
      <p className="text-sm text-body text-pretty">{t("Paga tu plan con otra tarjeta. Se activa en cuanto tu banco lo aprueba y desde ahí se renueva con ella.")}</p>
      <RetryPay plan={choice.plan} billing={choice.billing} label={t("Pagar con otra tarjeta")} />
    </div>
  );
}
