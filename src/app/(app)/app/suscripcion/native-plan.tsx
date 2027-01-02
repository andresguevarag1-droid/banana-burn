// Mi plan dentro de la app nativa: qué tienes, hasta cuándo y cómo cancelarlo. Sin precios, tarjetas ni enlaces de la web.
import Link from "next/link";
import { ArrowLeft } from "@/components/icons";
import { rich } from "@/lib/i18n/rich";
import { PLANS } from "@/lib/plans";
import type { Entitlements } from "@/lib/entitlements";
import { canBuyInApp } from "@/lib/store-products";
import { getLocale } from "@/lib/i18n/server";
import { dateIn } from "@/lib/i18n/plan-text";
import { ES } from "@/lib/i18n/es";
import { tr, type T } from "@/lib/i18n/t";
import { NativeOffer } from "./native-offer";
import { StorePlanCard } from "./store-plan-card";
import { requestPlatform } from "@/lib/platform-server";
import { NativeCancel } from "./native-cancel";

/** Pura y probada: lo que dice la tarjeta del plan. `ent` es el acceso original (con el cobro programado, para poder cancelarlo). */
export function nativePlanView(ent: Entitlements, day: (iso: string) => string, t: T = ES) {
  const plan = PLANS.find((p) => p.id === ent.plan) ?? null;
  const scheduled = !ent.fromSubscription && ent.charge?.phase === "programado" ? ent.charge : null;
  const title = plan ? t(plan.name) : ent.access === "demo" ? t("Modo demo") : ent.app ? t("Prueba gratis") : t("Sin plan activo");
  const line = !ent.app
    ? ent.status === "past_due" ? t("Tu plan está en pausa porque el último pago no pasó. Tu progreso sigue guardado.") : t("Tu progreso, tus entrenos y tus datos siguen guardados.")
    : ent.status === "canceling" && ent.endsAt ? t("Cancelaste tu plan. Sigues con acceso hasta el {day}.", { day: day(ent.endsAt) })
    : ent.access === "comp" ? ent.compEndsAt ? t("Es un plan de regalo hasta el {day}.", { day: day(ent.compEndsAt) }) : t("Es un plan de regalo.")
    : ent.fromSubscription && ent.status === "past_due" ? t("El último pago no pasó. Mientras se resuelve, sigues con acceso.")
    : ent.fromSubscription && ent.renewsAt ? t(ent.status === "trialing" ? "Estás en tus días gratis. Tu plan empieza el {day}." : "Se renueva el {day}.", { day: day(ent.renewsAt) })
    : scheduled ? t("Estás en tus días gratis. Tu plan empieza el {day}.", { day: day(scheduled.chargeAt) })
    : ent.trial ? t("Tienes todo incluido hasta el {day}.", { day: day(ent.trial.endsAt) })
    : t("Tienes acceso completo.");
  const cancel = ent.fromSubscription && !ent.store && (ent.status === "active" || ent.status === "past_due" || ent.status === "trialing") ? "suscripcion" as const : scheduled?.canCancel ? "programado" as const : null;
  const until = cancel === "suscripcion" ? ent.renewsAt ?? ent.endsAt ?? null : cancel ? ent.trial?.endsAt ?? null : null;
  return { title, line, active: ent.app, web: ent.fromSubscription || !!scheduled, cancel, until: until ? day(until) : null };
}

export async function NativePlan({ ent, tz }: { ent: Entitlements; tz: string }) {
  const locale = await getLocale();
  const t = tr(locale);
  const p = nativePlanView(ent, (iso) => dateIn(iso, locale, tz), t);
  return (
    <div className="max-w-2xl space-y-5 animate-enter">
      <Link href="/app/perfil" className="tap inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Perfil")}</Link>
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("Mi plan")}</h1>
        <Link href="/app/incluye" className="tap mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-bold text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink">{t("Lo que incluye tu plan, explicado fácil")}</Link>
      </header>
      <section className="card p-5 sm:p-6" aria-labelledby="plan-actual">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0"><p className="text-sm font-semibold text-muted">{t("Tu plan actual")}</p><h2 id="plan-actual" className="mt-1 text-2xl font-extrabold text-ink">{p.title}</h2></div>
          <span className={`chip shrink-0 ${p.active ? "bg-peel/10 text-peel" : "bg-line text-muted"}`}>{p.active ? t("Activo") : t("Sin activar")}</span>
        </div>
        <p className="mt-3 text-body text-pretty">{p.line}</p>
        {p.web && p.active && <p className="mt-3 rounded-2xl bg-banana-soft p-3 text-sm font-semibold text-ink text-pretty">{t("Tu plan ya está en tu cuenta. No tienes que comprar nada más aquí.")}</p>}
        <dl className="mt-4 text-sm"><div className="rounded-2xl bg-paper p-3"><dt className="text-xs font-semibold text-muted">{t("Nutrición y Banana Shield")}</dt><dd className="font-bold text-ink">{ent.nutrition ? t("Incluidas") : t("No incluidas")}</dd></div></dl>
      </section>
      {/* Quien ya paga (o ya tiene su plan programado) nunca ve una compra: nadie paga dos veces. */}
      {!p.web && canBuyInApp(ent) && <NativeOffer quiet={p.active} />}
      {ent.store && <StorePlanCard store={ent.store} platform={await requestPlatform()} status={ent.status} locale={locale} />}
      {p.cancel && <NativeCancel kind={p.cancel} until={p.until} />}
      <p className="text-xs text-muted">{rich(t("¿Dudas con tu plan? Escríbenos a {mail}."), { mail: <a className="underline" href="mailto:hola@bananaburn.app">hola@bananaburn.app</a> })}</p>
    </div>
  );
}
