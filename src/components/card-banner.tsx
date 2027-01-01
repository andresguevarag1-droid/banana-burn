import Link from "next/link";
import { ArrowRight, CircleNotch, CreditCard, Gift, WarningCircle } from "@/components/icons";
import { FunnelTracker } from "@/components/analytics";
import { betaDates } from "@/components/beta-notice";
import { PLANS } from "@/lib/plans";
import { money } from "@/lib/copy";
import type { ChargeView } from "@/lib/trial";
import { hoyCardBanner } from "@/lib/card-ask";
import { activateHref } from "@/lib/first-workout-offer";
import { usd2 } from "@/lib/num";
import type { Entitlements } from "@/lib/entitlements";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locale";
import { rich } from "@/lib/i18n/rich";
import { tr } from "@/lib/i18n/t";

const TZ = "America/Costa_Rica";
const fmt = (iso: string, tz = TZ, locale: Locale = DEFAULT_LOCALE) => { try { return new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long", timeZone: tz }); } catch { return ""; } };

/**
 * Cuentas de la beta sin tarjeta: pedir la tarjeta antes del fin de la beta, con todo dicho claro. No hay días extra:
 * si no la agregan, desde esa fecha ven el muro de planes hasta que guarden una tarjeta y paguen. Nada se borra.
 */
export function AddCardBanner({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const t = tr(locale);
  const { lastFree, firstPaid } = betaDates(locale);
  return (
    <aside aria-label={t("Agrega tu tarjeta")} className="mb-5 rounded-2xl border border-banana bg-banana-soft text-sm">
      <FunnelTracker view="card_banner_view" props={{ kind: "beta-add" }} />
      <details className="group">
        <summary className="tap flex min-h-11 list-none items-center gap-2.5 px-3.5 py-2 [&::-webkit-details-marker]:hidden">
          <CreditCard weight="duotone" className="size-5 shrink-0 text-banana-ink" aria-hidden />
          <span className="min-w-0 flex-1 text-pretty text-ink"><b>{t("Deja tu tarjeta lista y paga 50 % menos tu primer mes.")}</b> {t("Tu acceso gratis termina el {day}.", { day: lastFree })}</span>
          <span className="shrink-0 text-xs font-bold text-banana-ink underline underline-offset-4 group-open:hidden">{t("Más info")}</span>
        </summary>
        <div className="px-3.5 pb-3 pl-11 text-body text-pretty space-y-1.5">
          <p>{t("Desde el {day} la app se paga. Si dejas tu tarjeta lista antes, hoy no se cobra nada y el {day} se cobra tu primer mes con 50 % de descuento (plan mensual), salvo que canceles antes. Te avisamos 2 días antes.", { day: firstPaid })}</p>
          <p>{t("Si no la agregas, desde el {day} verás la pantalla de planes hasta que guardes una tarjeta y pagues. No hay días gratis extra después de esa fecha. Tu progreso queda guardado.", { day: firstPaid })}</p>
        </div>
      </details>
      <div className="px-3.5 pb-2 pl-11">
        <Link href="/app/suscripcion#tarjeta" data-cta="card-banner-agregar" className="tap inline-flex h-11 items-center gap-1 font-bold text-ink underline-offset-4 hover:underline">{t("Dejar mi tarjeta lista")}<ArrowRight weight="bold" className="size-4" /></Link>
      </div>
    </aside>
  );
}

/**
 * Hoy, del día 1 al 6 de la prueba sin tarjeta (#280), entrene o no: los días gratis que de verdad le quedan, el primer mes
 * de Entreno con el 50 % y el botón al formulario. Hoy no se cobra nada: el cobro va al terminar la prueba (saveCard).
 */
export function HoyCardBanner({ ent, now, locale = DEFAULT_LOCALE }: { ent: Entitlements; now?: Date; locale?: Locale }) {
  const b = hoyCardBanner(ent, now);
  if (!b) return null;
  const t = tr(locale);
  return (
    <aside aria-label={t("Tus días gratis")} className="rounded-2xl border border-banana bg-banana-soft text-sm">
      <FunnelTracker view="card_ask_view" props={{ where: "hoy-banner" }} />
      <div className="flex items-start gap-2.5 px-3.5 pt-3">
        <Gift weight="duotone" className="mt-0.5 size-5 shrink-0 text-banana-ink" aria-hidden />
        <p className="min-w-0 flex-1 text-pretty text-ink tabular-nums">
          {rich(t("{left} Con Entreno, tu primer mes a {first} en lugar de {month} si dejas tu tarjeta hoy. Hoy no se cobra nada: se cobra al terminar tu prueba y cancelas cuando quieras."),
            { left: <b>{t("Te quedan {n} días gratis.", { n: b.left })}</b>, first: <b>{usd2(b.first)}</b>, month: usd2(b.month) })}
        </p>
      </div>
      <div className="px-3.5 pb-2 pl-11">
        <Link href={activateHref("mes", undefined, "hoy-banner")} data-cta="hoy-banner-tarjeta" className="tap inline-flex h-11 items-center gap-1 font-bold text-ink underline-offset-4 hover:underline">{t("Dejar mi tarjeta")}<ArrowRight weight="bold" className="size-4" /></Link>
      </div>
    </aside>
  );
}

/** Tarjeta guardada durante la beta: qué se cobra y cuándo. */
export function ScheduledBanner({ charge, tz, locale = DEFAULT_LOCALE }: { locale?: Locale; charge: ChargeView; tz: string }) {
  const t = tr(locale);
  const plan = PLANS.find((p) => p.id === charge.plan)!;
  const vars = { day: fmt(charge.chargeAt, tz, locale), plan: t(plan.name), amount: money(charge.amount) };
  return (
    <aside aria-label={t("Cobro programado")} className="mb-5 flex items-center gap-2.5 rounded-2xl border border-line bg-white px-3.5 py-1 text-sm">
      <CreditCard weight="duotone" className="size-5 shrink-0 text-peel" aria-hidden />
      <p className="min-w-0 flex-1 py-1.5 text-pretty text-ink">{charge.testerHold
        ? <><b>{t("Mientras seas tester no se te cobra nada.")}</b> {t("El {day}, al terminar tu mes de tester, se cobra {plan} por {amount}, salvo que canceles antes.", vars)}</>
        : <><b>{t("Tarjeta lista.")}</b> {t(charge.promo ? "El {day} se cobra {plan} por {amount}, tu primer mes con 50 % de descuento, salvo que canceles antes." : "El {day} se cobra {plan} por {amount}, salvo que canceles antes.", vars)}</>}</p>
      <Link href="/app/suscripcion" data-cta="card-banner-plan" className="tap inline-flex h-11 shrink-0 items-center gap-1 font-bold text-banana-ink hover:text-ink">{t("Ver")}<ArrowRight weight="bold" className="size-4" /></Link>
    </aside>
  );
}

/** El cobro no pasó: cambiar la tarjeta (#328: fijo arriba de Hoy y de toda la app, también durante la gracia). */
export function FailedBanner({ charge, tz, locale = DEFAULT_LOCALE }: { locale?: Locale; charge: ChargeView; tz: string }) {
  const t = tr(locale);
  return (
    <aside role="alert" className="mb-5 flex items-center gap-2.5 rounded-2xl border border-bad/30 bg-bad/5 px-3.5 py-1 text-sm">
      <FunnelTracker view="card_banner_view" props={{ kind: "failed" }} />
      <WarningCircle weight="duotone" className="size-5 shrink-0 text-bad" aria-hidden />
      <p className="min-w-0 flex-1 py-1.5 text-pretty text-ink"><b>{t("No pudimos cobrar tu plan: actualiza tu tarjeta.")}</b> {charge.testerHold && charge.retryAt ? t("Mientras seas tester no se te cobra: lo intentaremos de nuevo el {day}, al terminar tu mes de tester. Puedes cambiar tu tarjeta antes.", { day: fmt(charge.retryAt, tz, locale) }) : charge.retryAt ? t("Si no, lo intentaremos de nuevo el {day}.", { day: fmt(charge.retryAt, tz, locale) }) : t("Al cambiarla se cobra en el momento y tu plan sigue.")}</p>
      <Link href="/app/suscripcion#tarjeta" data-cta="card-banner-cambiar" className="tap inline-flex h-11 shrink-0 items-center gap-1 font-bold text-bad hover:text-ink">{t("Actualizar")}<ArrowRight weight="bold" className="size-4" /></Link>
    </aside>
  );
}

/** Cobro enviado: esperando la confirmación de ONVO (el webhook). */
export function ProcessingBanner({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const t = tr(locale);
  return (
    <aside aria-live="polite" className="mb-5 flex items-center gap-2.5 rounded-2xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink">
      <CircleNotch weight="bold" className="size-5 shrink-0 animate-spin text-banana-ink motion-reduce:animate-none" aria-hidden />
      <p className="min-w-0 flex-1 text-pretty"><b>{t("Estamos confirmando el cobro de tu plan.")}</b> {t("Suele tardar unos segundos.")}</p>
    </aside>
  );
}

/**
 * 0066: residente de un condominio con tarjeta (Soho Paradisus) que prueba sin tarjeta, o a quien ya se le terminó la
 * prueba. Lo lleva al enlace del condominio para dejar la tarjeta y seguir gratis hasta el último día.
 */
export function CondoCardBanner({ condo, tz, locale = DEFAULT_LOCALE }: { locale?: Locale; condo: { code: string; name: string; freeUntil: string; tryUntil: string | null }; tz: string }) {
  const t = tr(locale);
  const last = (iso: string) => fmt(new Date(Date.parse(iso) - 1000).toISOString(), tz, locale);
  const freeDay = last(condo.freeUntil);
  return (
    <aside aria-label={t("Regalo de {name}", { name: condo.name })} className="mb-5 rounded-2xl border border-banana bg-banana-soft text-sm">
      <FunnelTracker view="card_banner_view" props={{ kind: "condominio" }} />
      <div className="flex items-start gap-2.5 px-3.5 pt-2.5">
        <CreditCard weight="duotone" className="mt-0.5 size-5 shrink-0 text-banana-ink" aria-hidden />
        <p className="min-w-0 flex-1 text-pretty text-ink">
          {condo.tryUntil
            ? <><b>{t("{name}: sigue gratis hasta el {day}.", { name: condo.name, day: freeDay })}</b> {t("Tu prueba va hasta el {day}. Deja tu tarjeta y no se cobra nada hasta enero.", { day: last(condo.tryUntil) })}</>
            : <><b>{t("Tu prueba terminó. Sigue gratis hasta el {day}.", { day: freeDay })}</b> {t("Es el regalo de {name}: deja tu tarjeta y no se cobra nada hasta enero.", { name: condo.name })}</>}
        </p>
      </div>
      <div className="px-3.5 pb-2 pl-11">
        <Link href={`/c/${condo.code}#activar`} data-cta="condo-banner-tarjeta" className="tap inline-flex h-11 items-center gap-1 font-bold text-ink underline-offset-4 hover:underline">{t("Seguir gratis")}<ArrowRight weight="bold" className="size-4" /></Link>
      </div>
    </aside>
  );
}
