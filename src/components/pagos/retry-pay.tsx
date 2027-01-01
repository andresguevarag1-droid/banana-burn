"use client";
import { ArrowCounterClockwise, CircleNotch } from "@/components/icons";
import type { Billing, PlanId } from "@/lib/plans";
import { useT } from "@/lib/i18n/client";
import { useCheckout } from "./use-checkout";

/** Reintentar el pago que no se completó (#296): un toque abre otra vez el pago del mismo plan y periodo. */
export function RetryPay({ plan, billing, label = "Intentar de nuevo" }: { plan: PlanId; billing: Billing; label?: string }) {
  const { start, busy } = useCheckout();
  const t = useT();
  return (
    <div className="mt-3 space-y-2">
      <button type="button" onClick={() => start(plan, billing)} disabled={Boolean(busy)} aria-busy={Boolean(busy)} data-cta="pago-reintentar" className="btn-primary h-12 w-full sm:w-auto">
        {busy ? <><CircleNotch weight="bold" className="size-5 animate-spin motion-reduce:animate-none" />{t("Abriendo el pago…")}</> : <><ArrowCounterClockwise weight="bold" aria-hidden className="size-5" />{t(label)}</>}
      </button>
    </div>
  );
}
