import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowCounterClockwise, Check, Lock, MonkeyBanana, Scroll } from "@/components/icons";
import { FunnelTracker } from "@/components/analytics";
import { createClient, getViewer } from "@/lib/supabase/server";
import { firstWorkoutSettings } from "@/lib/train-settings";
import { FirstWorkoutCard } from "@/components/pagos/first-workout-card";
import { ANNUAL_SEASON_NOTE, PLANS, annualSaving } from "@/lib/plans";
import { money, noBreakGlp1 } from "@/lib/copy";
import { checkoutPath, parseIntent } from "@/lib/checkout-intent";
import { amountMinorFor, firstChargeMinor, PROMO_ID } from "@/lib/trial";
import { quotePayToday } from "@/lib/stripe-billing";
import { isEmailClickKind } from "@/app/api/track/event";
import { PlanPay } from "./plan-pay";

export const metadata = { title: "Completa tu pago" };

/** Página de pago de un plan (Stripe, en todos los países): ?plan=&pago=. El monto lo calcula el servidor. */
export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ plan?: string; pago?: string; e?: string }> }) {
  const sp = await searchParams;
  const intent = parseIntent(sp.plan, sp.pago);
  // Sin plan (o un enlace viejo ?s=…): a elegirlo.
  if (!intent) redirect("/app/suscripcion");
  const v = await getViewer();
  if (!v) redirect(`/entrar?next=${encodeURIComponent(checkoutPath(intent))}`);
  if (v.demo) return <Notice demo title="Modo demo" body="Esta es una vista previa: aquí no se hace ningún cobro." />;
  const quote = await quotePayToday(v, intent.plan, intent.billing);
  if ("error" in quote) return <Notice title="No puedes pagar este plan ahora" body={quote.error} />;

  const plan = PLANS.find((p) => p.id === intent.plan)!;
  const annual = intent.billing === "anual";
  // Llega desde un correo o Mi plan: si todavía no entrenó, ve su primer entreno antes de pagar.
  const train = await firstWorkoutSettings(await createClient(), v.id);
  const price = amountMinorFor(intent.plan, intent.billing) / 100;
  const today = firstChargeMinor(intent.plan, intent.billing, quote.promo ? PROMO_ID : null) / 100;
  // Próxima renovación: un mes o un año desde hoy, en la zona horaria de la persona.
  const next = new Date();
  if (annual) next.setFullYear(next.getFullYear() + 1); else next.setMonth(next.getMonth() + 1);
  const renews = next.toLocaleDateString("es-419", { day: "numeric", month: "long", year: "numeric", timeZone: v.tz });

  return (
    <div className="-mt-4 space-y-3 sm:mt-0 sm:space-y-5 animate-rise">
      <FunnelTracker view="checkout_view" props={{ plan: plan.id, billing: intent.billing }} />
      {isEmailClickKind(sp.e) && <FunnelTracker view="email_click" props={{ kind: sp.e }} />}
      <h1 className="text-xl font-extrabold tracking-tight text-ink text-balance">Completa tu pago</h1>

      <section className="rounded-2xl border border-line bg-banana-soft p-3" aria-label="Resumen del plan elegido">
        <div className="flex items-start justify-between gap-3">
          <p className="font-extrabold text-ink">{plan.name}</p>
          <p className="shrink-0 text-right text-ink"><span className="font-extrabold tabular-nums">{money(today)} USD</span><span className="block text-xs">{today < price ? <>Hoy. Desde el segundo mes, {money(price)} al mes</> : annual ? "Hoy y cada año" : "Hoy y cada mes"}</span></p>
        </div>
        {annual ? (
          <p className="mt-1 text-sm text-body">Ahorras <b className="tabular-nums">{money(annualSaving(plan))}</b> frente a 12 pagos mensuales. {ANNUAL_SEASON_NOTE}.</p>
        ) : (
          <Link href={checkoutPath({ plan: plan.id, billing: "anual" })} data-cta="checkout-cambiar-anual" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-2">Cambiar a anual: {money(plan.price.anual)}, ahorra {money(annualSaving(plan))}</Link>
        )}
        <p className="text-xs text-body">Precios en USD, IVA incluido. Cancela cuando quieras desde Mi plan.</p>
      </section>

      {train && <FirstWorkoutCard settings={train} locale="es-419" />}

      <section className="card p-3 sm:p-5" aria-labelledby="pay-title">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 id="pay-title" className="text-sm font-extrabold text-ink">Tarjeta de crédito o débito</h2>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-peel"><Lock weight="duotone" aria-hidden className="size-4" />Pago seguro</span>
        </div>
        <PlanPay choice={intent} promo={quote.promo} />
        <p className="mt-2 text-center"><Link href="/app/suscripcion" data-cta="checkout-ahora-no" className="tap inline-flex min-h-11 items-center text-sm font-semibold text-muted underline hover:text-ink">Ahora no</Link></p>
        <ul className="mt-5 space-y-2.5 border-t border-line pt-4 text-sm text-body">
          <li className="flex gap-2.5"><Lock weight="duotone" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" /><span className="text-pretty">Pago cifrado. Banana Burn nunca ve tu tarjeta, solo los últimos 4 dígitos. Cobro en dólares (USD).</span></li>
          <li className="flex gap-2.5"><ArrowCounterClockwise weight="duotone" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" /><span className="text-pretty">Cancelas cuando quieras desde Mi plan, sin llamadas. Conservas el acceso hasta el final del periodo pagado.</span></li>
          <li className="flex gap-2.5"><Scroll weight="duotone" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" /><span className="text-pretty">8 días hábiles de derecho de retracto. Lee los <Link href="/terminos#planes" className="font-semibold text-ink underline underline-offset-2">Términos</Link> y <Link href="/terminos#reembolsos" className="font-semibold text-ink underline underline-offset-2">reembolsos y retracto</Link>.</span></li>
        </ul>
      </section>
      <section className="card p-4" aria-labelledby="after-pay-title">
        <h2 id="after-pay-title" className="font-extrabold text-ink">¿Qué pasa después del pago?</h2>
        <p className="mt-2 text-sm text-body text-pretty">Te llevamos a la confirmación. Cuando tu banco confirme el cobro, tu plan se activa y puedes ir a tu entreno de hoy. Tu progreso sigue guardado.</p>
        <p className="mt-2 text-sm text-muted">Si la confirmación tarda, espera en esa pantalla. No vuelvas a pagar.</p>
        <dl className="mt-3 border-t border-line pt-3 text-sm">
          <div className="flex items-baseline justify-between gap-3"><dt className="text-muted">Próxima renovación</dt><dd className="text-right font-semibold text-ink">{renews}, por <span className="tabular-nums">{money(price)} USD</span></dd></div>
        </dl>
        <details className="mt-3 border-t border-line pt-1">
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-ink">Qué incluye {plan.name}</summary>
          <ul className="space-y-2 text-sm text-body">
            {plan.feats.map((f) => <li key={f} className="flex gap-2"><Check weight="bold" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" /><span>{noBreakGlp1(f)}</span></li>)}
          </ul>
          {plan.excluded.length > 0 && <p className="mt-3 text-xs text-muted">No incluye: <span className="line-through">{plan.excluded.map(noBreakGlp1).join(", ")}</span>.</p>}
          <p className="mt-3 text-xs text-muted">{noBreakGlp1("Banana Shield para GLP-1: No sustituye la indicación de tu médico.")}</p>
          <p className="mt-2 text-xs text-muted">Puedes sumar el Modo deporte por US$2.99 al mes cuando quieras.</p>
        </details>
      </section>
    </div>
  );
}

function Notice({ title, body, demo }: { title: string; body: string; demo?: boolean }) {
  return (
    <div className="card p-6 text-center space-y-4 animate-rise">
      {demo && <span className="mx-auto grid place-items-center size-16 rounded-3xl bg-banana-soft text-banana-ink"><MonkeyBanana className="size-10" /></span>}
      <h1 className="text-2xl font-extrabold tracking-tight text-ink text-balance">{title}</h1>
      <p className="text-muted">{body}</p>
      <div className="flex flex-col sm:flex-row gap-2 justify-center">
        <Link href="/app/suscripcion" className="btn-primary">Ver mi plan</Link>
        <Link href="/app" className="btn-ghost">Ir a Banana Burn</Link>
      </div>
    </div>
  );
}
