// Mi plan dentro de la app nativa: qué tienes, hasta cuándo y cómo cancelarlo. Sin precios, tarjetas ni enlaces de la web.
import Link from "next/link";
import { ArrowLeft } from "@/components/icons";
import { PLANS } from "@/lib/plans";
import type { Entitlements } from "@/lib/entitlements";
import { canBuyInApp } from "@/lib/store-products";
import { NativeOffer } from "./native-offer";
import { ApplePlanCard } from "./apple-plan-card";
import { NativeCancel } from "./native-cancel";

/** Pura y probada: lo que dice la tarjeta del plan. `ent` es el acceso original (con el cobro programado, para poder cancelarlo). */
export function nativePlanView(ent: Entitlements, day: (iso: string) => string) {
  const plan = PLANS.find((p) => p.id === ent.plan) ?? null;
  const scheduled = !ent.fromSubscription && ent.charge?.phase === "programado" ? ent.charge : null;
  const title = plan ? plan.name : ent.access === "demo" ? "Modo demo" : ent.app ? "Prueba gratis" : "Sin plan activo";
  const line = !ent.app
    ? ent.status === "past_due" ? "Tu plan está en pausa porque el último pago no pasó. Tu progreso sigue guardado." : "Tu progreso, tus entrenos y tus datos siguen guardados."
    : ent.status === "canceling" && ent.endsAt ? `Cancelaste tu plan. Sigues con acceso hasta el ${day(ent.endsAt)}.`
    : ent.access === "comp" ? `Es un plan de regalo${ent.compEndsAt ? ` hasta el ${day(ent.compEndsAt)}` : ""}.`
    : ent.fromSubscription && ent.status === "past_due" ? "El último pago no pasó. Mientras se resuelve, sigues con acceso."
    : ent.fromSubscription && ent.renewsAt ? `${ent.status === "trialing" ? "Estás en tus días gratis. Tu plan empieza" : "Se renueva"} el ${day(ent.renewsAt)}.`
    : scheduled ? `Estás en tus días gratis. Tu plan empieza el ${day(scheduled.chargeAt)}.`
    : ent.trial ? `Tienes todo incluido hasta el ${day(ent.trial.endsAt)}.`
    : "Tienes acceso completo.";
  const cancel = ent.fromSubscription && !ent.apple && (ent.status === "active" || ent.status === "past_due" || ent.status === "trialing") ? "suscripcion" as const : scheduled?.canCancel ? "programado" as const : null;
  const until = cancel === "suscripcion" ? ent.renewsAt ?? ent.endsAt ?? null : cancel ? ent.trial?.endsAt ?? null : null;
  return { title, line, active: ent.app, web: ent.fromSubscription || !!scheduled, cancel, until: until ? day(until) : null };
}

export function NativePlan({ ent, tz }: { ent: Entitlements; tz: string }) {
  const day = (iso: string) => new Date(iso).toLocaleDateString("es-419", { day: "numeric", month: "long", year: "numeric", timeZone: tz });
  const p = nativePlanView(ent, day);
  return (
    <div className="max-w-2xl space-y-5 animate-enter">
      <Link href="/app/perfil" className="tap inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />Perfil</Link>
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">Mi plan</h1>
        <Link href="/app/incluye" className="tap mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-bold text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink">Lo que incluye tu plan, explicado fácil</Link>
      </header>
      <section className="card p-5 sm:p-6" aria-labelledby="plan-actual">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0"><p className="text-sm font-semibold text-muted">Tu plan actual</p><h2 id="plan-actual" className="mt-1 text-2xl font-extrabold text-ink">{p.title}</h2></div>
          <span className={`chip shrink-0 ${p.active ? "bg-peel/10 text-peel" : "bg-line text-muted"}`}>{p.active ? "Activo" : "Sin activar"}</span>
        </div>
        <p className="mt-3 text-body text-pretty">{p.line}</p>
        {p.web && p.active && <p className="mt-3 rounded-2xl bg-banana-soft p-3 text-sm font-semibold text-ink text-pretty">Tu plan ya está en tu cuenta. No tienes que comprar nada más aquí.</p>}
        <dl className="mt-4 text-sm"><div className="rounded-2xl bg-paper p-3"><dt className="text-xs font-semibold text-muted">Nutrición y Banana Shield</dt><dd className="font-bold text-ink">{ent.nutrition ? "Incluidas" : "No incluidas"}</dd></div></dl>
      </section>
      {/* Quien ya paga (o ya tiene su plan programado) nunca ve una compra: nadie paga dos veces. */}
      {!p.web && canBuyInApp(ent) && <NativeOffer quiet={p.active} />}
      {ent.apple && <ApplePlanCard status={ent.status} />}
      {p.cancel && <NativeCancel kind={p.cancel} until={p.until} />}
      <p className="text-xs text-muted">¿Dudas con tu plan? Escríbenos a <a className="underline" href="mailto:hola@bananaburn.app">hola@bananaburn.app</a>.</p>
    </div>
  );
}
