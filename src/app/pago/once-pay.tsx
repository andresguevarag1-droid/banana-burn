"use client";
import dynamic from "next/dynamic";

/** El formulario de Stripe solo existe en el navegador: va sin ssr. */
export const OncePay = dynamic(() => import("@/components/pagos/stripe-pay").then((m) => m.StripeOncePay), {
  ssr: false,
  loading: () => <p className="grid h-40 place-items-center text-sm font-semibold text-muted">Abriendo el pago seguro…</p>,
});
