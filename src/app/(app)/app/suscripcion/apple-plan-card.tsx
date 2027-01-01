import type { Entitlements } from "@/lib/entitlements";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locale";
import { tr } from "@/lib/i18n/t";
import { APPLE_MANAGE_URL, APPLE_REFUND_URL } from "@/lib/store-plan";

/** Plan comprado con Apple: igual en la app y en la web. Todo se administra en Apple, así que aquí solo se explica y se enlaza. */
export function ApplePlanCard({ status, locale = DEFAULT_LOCALE }: { locale?: Locale; status: Entitlements["status"] }) {
  if (status === "canceled" || status === "expired") return null;
  const t = tr(locale);
  const failed = status === "past_due";
  return (
    <section className="card p-5 sm:p-6" aria-labelledby="plan-apple">
      <h2 id="plan-apple" className="font-extrabold text-ink">{failed ? t("Apple no pudo cobrar tu plan") : t("Tu plan lo cobra Apple")}</h2>
      <p className="mt-1 text-sm text-body text-pretty">
        {failed ? t("Revisa tu forma de pago con Apple y lo intenta de nuevo. No tienes que comprar otro plan.")
          : status === "canceling" ? t("Ya cancelaste la renovación. Si quieres volver a activarla, hazlo desde Apple.")
          : t("Lo compraste en la app de iPhone. Desde Apple puedes cambiarlo o cancelarlo cuando quieras, y sirve también en la web con esta misma cuenta.")}
      </p>
      <p className="mt-2 text-sm text-muted text-pretty">{t("En tu iPhone: Ajustes, tu nombre, Suscripciones, Banana Burn.")}</p>
      <a href={APPLE_MANAGE_URL} target="_blank" rel="noopener noreferrer" data-cta="apple-administrar" className="btn-ghost mt-4 h-12 w-full sm:w-auto">{t("Administrar en Apple")}</a>
      <p className="mt-3 text-xs text-muted">{t("Los reembolsos los decide Apple.")} <a className="inline-flex min-h-11 items-center underline underline-offset-2" href={APPLE_REFUND_URL} target="_blank" rel="noopener noreferrer">{t("Pedir un reembolso")}</a></p>
    </section>
  );
}
