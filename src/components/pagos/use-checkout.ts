"use client";
import { useState } from "react";
import type { Billing, PlanId } from "@/lib/plans";
import { checkoutPath } from "@/lib/checkout-intent";

/**
 * Abre la página de pago (Stripe) del plan elegido. El precio y si se puede pagar lo decide esa página en el servidor
 * (quotePayToday), que además manda a entrar si la sesión venció.
 */
export function useCheckout() {
  const [busy, setBusy] = useState<string | null>(null);
  function start(plan: PlanId, billing: Billing) {
    setBusy(`${plan}.${billing}`);
    window.location.assign(checkoutPath({ plan, billing }));
    // Si la persona vuelve con "atrás", la página puede seguir viva: los botones no se quedan bloqueados.
    setTimeout(() => setBusy(null), 4000);
  }
  return { start, busy };
}
