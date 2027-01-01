import type { Entitlements } from "@/lib/entitlements";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locale";
import { tr } from "@/lib/i18n/t";
import type { AppPlatform } from "@/lib/platform-ua";
import { canNameStore, STORE_MANAGE_URL, STORE_REFUND_URL, type Store } from "@/lib/store-plan";

type Copy = { failed: string; title: string; fix: string; canceling: string; about: string; path?: string; manage?: string; refund?: string };
const NAMED: Record<Store, Copy> = {
  apple: {
    title: "Tu plan lo cobra Apple", failed: "Apple no pudo cobrar tu plan",
    fix: "Revisa tu forma de pago con Apple y lo intenta de nuevo. No tienes que comprar otro plan.",
    canceling: "Ya cancelaste la renovación. Si quieres volver a activarla, hazlo desde Apple.",
    about: "Lo compraste en la app de iPhone. Desde Apple puedes cambiarlo o cancelarlo cuando quieras, y sirve también en la web con esta misma cuenta.",
    path: "En tu iPhone: Ajustes, tu nombre, Suscripciones, Banana Burn.", manage: "Administrar en Apple", refund: "Los reembolsos los decide Apple.",
  },
  google: {
    title: "Tu plan lo cobra Google Play", failed: "Hay algo pendiente con tu plan en Google Play",
    fix: "Puede ser tu forma de pago o una pausa que pediste. Resuélvelo en Google Play y tu plan vuelve solo. No tienes que comprar otro.",
    canceling: "Ya cancelaste la renovación. Si quieres volver a activarla, hazlo desde Google Play.",
    about: "Lo compraste en la app de Android. Desde Google Play puedes cancelarlo cuando quieras, y sirve también en la web con esta misma cuenta.",
    path: "En Google Play: tu foto, Pagos y suscripciones, Suscripciones, Banana Burn.", manage: "Administrar en Google Play", refund: "Los reembolsos se piden en Google Play.",
  },
};
/** En la app de una tienda con un plan de la otra: se explica sin nombrarla ni enlazarla. */
const NEUTRAL: Copy = {
  title: "Tu plan viene de otro teléfono", failed: "Hay algo pendiente con tu plan",
  fix: "Revisa tu forma de pago en la tienda de apps donde lo compraste y tu plan vuelve solo. No tienes que comprar otro.",
  canceling: "Ya cancelaste la renovación. Si quieres volver a activarla, hazlo en la tienda de apps donde lo compraste.",
  about: "Lo usas aquí con esta misma cuenta. Para cambiarlo o cancelarlo, entra a la tienda de apps donde lo compraste.",
};

/** Plan comprado en Apple o Google Play: igual en la app y en la web. Todo se administra en la tienda; aquí solo se explica y se enlaza. */
export function StorePlanCard({ store, platform, status, locale = DEFAULT_LOCALE }: { store: Store; platform: AppPlatform; locale?: Locale; status: Entitlements["status"] }) {
  if (status === "canceled" || status === "expired") return null;
  const t = tr(locale);
  const c = canNameStore(store, platform) ? NAMED[store] : NEUTRAL;
  const failed = status === "past_due";
  return (
    <section className="card p-5 sm:p-6" aria-labelledby="plan-tienda">
      <h2 id="plan-tienda" className="font-extrabold text-ink">{t(failed ? c.failed : c.title)}</h2>
      <p className="mt-1 text-sm text-body text-pretty">{t(failed ? c.fix : status === "canceling" ? c.canceling : c.about)}</p>
      {c.path && <p className="mt-2 text-sm text-muted text-pretty">{t(c.path)}</p>}
      {c.manage && <a href={STORE_MANAGE_URL[store]} target="_blank" rel="noopener noreferrer" data-cta="tienda-administrar" className="btn-ghost mt-4 h-12 w-full sm:w-auto">{t(c.manage)}</a>}
      {c.refund && <p className="mt-3 text-xs text-muted">{t(c.refund)} <a className="inline-flex min-h-11 items-center underline underline-offset-2" href={STORE_REFUND_URL[store]} target="_blank" rel="noopener noreferrer">{t("Pedir un reembolso")}</a></p>}
    </section>
  );
}
