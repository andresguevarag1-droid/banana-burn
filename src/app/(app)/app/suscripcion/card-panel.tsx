"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowCounterClockwise, CalendarCheck, CheckCircle, CircleNotch, CreditCard, Gift, WarningCircle } from "@/components/icons";
import { FunnelTracker, track } from "@/components/analytics";
import { CardForm, type CardSaved } from "@/components/pagos/card-form";
import { useCheckout } from "@/components/pagos/use-checkout";
import { PlanPicker, type PlanChoice } from "@/components/pagos/plan-picker";
import { PLANS } from "@/lib/plans";
import { useLocale, useT } from "@/lib/i18n/client";
import { dateIn, dayIn } from "@/lib/i18n/plan-text";
import { rich } from "@/lib/i18n/rich";
import type { T } from "@/lib/i18n/t";
import type { CardAskWhere } from "@/lib/card-ask";
import { money } from "@/lib/copy";
import { consentFor } from "@/lib/billing-consent";
import { PROMO_TERMS, PROMO_TITLE, planLine, promoChargeLine, promoPrice, type CardStep, type ChargeView } from "@/lib/trial";

type Card = { brand: string | null; last4: string | null; expMonth: number | null; expYear: number | null; active: boolean } | null;

const priceOf = (c: PlanChoice) => PLANS.find((p) => p.id === c.plan)!.price[c.billing];
const brandName = (b: string | null, t: T) => (b ? b.charAt(0).toUpperCase() + b.slice(1) : t("Tarjeta"));
const cardText = (c: { brand: string | null; last4: string | null } | null | undefined, t: T) => (c?.last4 ? t("{brand} terminada en {last4}", { brand: brandName(c.brand, t), last4: c.last4 }) : t("Tarjeta guardada"));

async function prueba(body: Record<string, unknown>): Promise<{ ok?: boolean; error?: string; demo?: boolean; accessUntil?: string | null; cardKept?: boolean; charge?: ChargeView | null }> {
  try {
    const r = await fetch("/api/pagos/prueba", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await r.json().catch(() => ({ ok: false, error: "Respuesta inválida." }))) as { ok?: boolean; error?: string };
  } catch {
    return { ok: false, error: "Sin conexión. Revisa tu internet e intenta de nuevo." };
  }
}

/**
 * Tarjeta guardada y primer cobro en Mi plan (#tarjeta): empezar la prueba, agregar la tarjeta en la beta, cambiarla después
 * de un rechazo, ver cuándo y cuánto se cobra, cambiar el plan y cancelar sin costo antes del cobro.
 */
export function CardPanel({ step, charge, card, demo, payments, initial, tz, betaFirstPaid, trialEndsAt = null, where = "mi-plan", promoOffer = false }: {
  step: CardStep; charge: ChargeView | null; card: Card; demo: boolean; payments: boolean; initial: PlanChoice; tz: string; betaFirstPaid: string;
  /** Fin de su prueba de 7 días (para "trial"): ese día sería el primer cobro si deja la tarjeta lista. */
  trialEndsAt?: string | null;
  /** Pedido que trajo aquí (?desde, #280): va en card_saved. Sin él es el de Mi plan. Solo Mi plan y el correo del día 6 cuentan aquí su card_ask_view; los demás, donde se mostraron. */
  where?: CardAskWhere;
  /** #332: oferta vigente de la campaña "primer mes al 50 %" (promo_offers). */ promoOffer?: boolean;
}) {
  const router = useRouter();
  const checkout = useCheckout();
  const t = useT(), locale = useLocale();
  const [choice, setChoice] = useState<PlanChoice>(charge ? { plan: charge.plan, billing: charge.billing } : initial);
  const [done, setDone] = useState<CardSaved | null>(null);
  const ref = useRef<HTMLElement>(null);
  const day = (iso: string) => dayIn(iso, locale, tz);
  // Llegar con #tarjeta (desde el aviso o el muro) lleva directo al formulario.
  useEffect(() => { if (location.hash === "#tarjeta") ref.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, []);

  const saved = (r: CardSaved) => { setDone(r); if (!r.demo) router.refresh(); };
  // #293: enviar la tarjeta es abrir el pago en Mi plan. Una vez por visita.
  const started = useRef(false);
  const start = () => { if (!demo && !started.current) { started.current = true; track("checkout_view", { plan: choice.plan, billing: choice.billing }); } };
  const price = money(priceOf(choice));
  // 0043: en la beta o en la prueba, dejar la tarjeta lista da el 50 % del primer mes (solo mensual).
  const offer = step === "trial" || step === "beta" || promoOffer;
  // También la cuenta con tarjeta obligatoria (#269), como en la bienvenida.
  const promoNow = (offer || step === "card") && choice.billing === "mes";
  const firstPrice = promoNow ? money(promoPrice(choice.plan)) : price;
  const off = !payments && !demo;

  if (done) {
    const ch = done.charge;
    const charged = done.outcome === "enviado";
    return (
      <section ref={ref} id="tarjeta" aria-live="polite" className="scroll-mt-24 rounded-[1.5rem] border-2 border-peel/40 bg-peel/5 p-5 sm:p-6">
        <FunnelTracker view="card_saved" props={{ step, demo, outcome: done.outcome ?? "demo", where }} />
        <p className="flex items-center gap-2 text-lg font-extrabold text-ink"><CheckCircle weight="duotone" className="size-6 text-peel" />{charged ? t("Listo, estamos cobrando tu plan") : t("Listo, tu tarjeta quedó guardada")}</p>
        <p className="mt-2 text-sm text-body text-pretty">
          {cardText(done.card, t)}.{" "}
          {charged ? t("En unos segundos se confirma el cobro y sigues sin cortes.")
            : done.outcome === "rechazado" ? t("El banco no aprobó el cobro. Prueba con otra tarjeta.")
            : ch ? t("Hoy no te cobramos. El {day} se cobra {plan} por {amount}, salvo que canceles antes.", { day: day(ch.chargeAt), plan: planLine(ch.plan, ch.billing, t), amount: money(ch.amount) })
            : t("Hoy no te cobramos. Se cobra {plan} por {amount} al terminar tu prueba, salvo que canceles antes.", { plan: planLine(choice.plan, choice.billing, t), amount: firstPrice })}
        </p>
        {done.demo && <p className="mt-2 text-xs font-semibold text-banana-ink">{t("Modo demo: no se guardó ninguna tarjeta real.")}</p>}
      </section>
    );
  }

  // Cobro enviado: esperando la confirmación.
  if (charge?.phase === "procesando") return <Processing refresh={!demo} />;

  // Cobro programado (prueba, beta) o cancelado antes de tiempo.
  if (step === "none" && charge && (charge.phase === "programado" || charge.phase === "cancelado")) {
    return <Scheduled charge={charge} card={card} demo={demo} payments={payments} tz={tz} onChanged={() => router.refresh()} />;
  }

  if (step === "none") return null;

  const failed = charge?.phase === "reintento" || charge?.phase === "fallido";
  const chargeDay = step === "beta" ? betaFirstPaid : trialEndsAt ? day(trialEndsAt) : null;
  const offerNote = chargeDay
    ? promoNow ? <>{t(promoChargeLine("{day}"), { day: chargeDay })} {rich(t("Monto: {first}; desde el segundo mes, {price} al mes. Te avisamos 2 días antes."), { first: <b>{firstPrice}</b>, price })}</>
      : <><b>{t("Hoy no te cobramos.")}</b> {t("El {day} se cobran {price} del plan anual, salvo que canceles antes. Te avisamos 2 días antes.", { day: chargeDay, price })}</>
    : null;
  const today = <><b>{t("Se cobra hoy {price}.", { price })}</b> {t(choice.billing === "anual" ? "Se renueva cada año hasta que canceles." : "Se renueva cada mes hasta que canceles.")}</>;
  const copy = {
    trial: { title: t(PROMO_TITLE), sub: t("Sigues con tu prueba gratis con o sin tarjeta. Si la dejas lista antes de que termine, tu primer mes cuesta la mitad."), btn: t("Dejar mi tarjeta lista"), note: offerNote },
    card: { title: t("Deja tu tarjeta para empezar tus 7 días gratis"), sub: t("Tienes todo incluido durante 7 días. Tu primer cobro llega cuando terminan."), btn: t("Empezar mis 7 días gratis"), note: chargeDay ? <>{promoNow ? rich(t("Hoy no se cobra nada. El {day} se cobra {price}, tu primer mes con 50 %."), { day: chargeDay, price: <b>{firstPrice}</b> }) : rich(t("Hoy no se cobra nada. El {day} se cobran {price} del plan anual."), { day: chargeDay, price: <b>{price}</b> })} {t("Cancela cuando quieras desde Mi plan. Te avisamos 2 días antes.")}</> : null }, // #269
    beta: { title: t(PROMO_TITLE), sub: t("Desde el {day} la app se paga; hasta ese día todo sigue gratis. Si dejas tu tarjeta lista ahora, tu primer mes cuesta la mitad y sigues sin cortes.", { day: betaFirstPaid }), btn: t("Dejar mi tarjeta lista"), note: offerNote },
    pay: failed
      ? { title: t("Cambia tu tarjeta"), sub: charge?.retryAt && charge.testerHold ? t("No pudimos cobrar tu plan. Mientras seas tester no se te cobra: lo intentaremos una vez más el {day}, al terminar tu mes de tester.", { day: day(charge.retryAt) }) : charge?.retryAt ? t("No pudimos cobrar tu plan. Lo intentaremos una vez más el {day}, o cambia tu tarjeta y se cobra en el momento.", { day: day(charge.retryAt) }) : t("No pudimos cobrar tu plan con tu tarjeta. Cambia la tarjeta para seguir."), btn: t("Guardar tarjeta y pagar {price}", { price }), note: today }
      : { title: t("Guarda tu tarjeta y elige tu plan"), sub: t("Tu plan no está activo. Tu progreso sigue guardado y retomas donde ibas."), btn: t("Guardar tarjeta y pagar {price}", { price }), note: today },
  }[step];

  return (
    <section ref={ref} id="tarjeta" aria-labelledby="tarjeta-titulo" className={`scroll-mt-24 rounded-[1.5rem] border-2 bg-white p-5 sm:p-6 space-y-4 ${failed ? "border-bad/40" : "border-ink"}`}>
      {(where === "mi-plan" || where === "dia6") && <FunnelTracker view="card_ask_view" props={{ where }} />}{!off && <FunnelTracker view="card_form_view" props={{ where }} />}
      <div>
        <h2 id="tarjeta-titulo" className="flex items-center gap-2 text-xl font-extrabold text-ink text-balance">{failed ? <WarningCircle weight="duotone" className="size-6 shrink-0 text-bad" /> : step === "trial" || step === "card" ? <Gift weight="duotone" className="size-6 shrink-0 text-banana-ink" /> : <CreditCard weight="duotone" className="size-6 shrink-0 text-banana-ink" />}{copy.title}</h2>
        <p className="mt-1 text-sm text-muted text-pretty">{copy.sub}</p>
        {failed && card?.last4 && <p className="mt-2 text-sm text-body">{t("Tarjeta actual: {card}.", { card: cardText(card, t) })}</p>}
      </div>
      <PlanPicker value={choice} onChange={setChoice} promo={offer} />
      {off ? <p className="rounded-2xl bg-banana-soft p-3 text-sm font-semibold text-banana-ink">{t("Los pagos todavía no están activos. Escríbenos a hola@bananaburn.app.")}</p>
        : step === "pay" && !demo ? (
          // Se cobra hoy: la página de pago, que dice el monto exacto (con el 50 % si le toca) antes de cobrar.
          <button type="button" data-cta="mi-plan-pagar" disabled={Boolean(checkout.busy)} aria-busy={Boolean(checkout.busy)} onClick={() => checkout.start(choice.plan, choice.billing)} className="btn-banana h-14 w-full text-base">
            {checkout.busy ? <><CircleNotch weight="bold" className="size-5 animate-spin motion-reduce:animate-none" />{t("Abriendo el pago…")}</> : t("Continuar al pago")}
          </button>
        ) : <CardForm choice={choice} demo={demo} submitLabel={copy.btn} note={copy.note} onSaved={saved} onStart={start}
            consent={(promo = promoNow) => consentFor({ button: copy.btn, ...choice, promo, day: chargeDay, today: step === "pay" }, t)} />}
      {offer && <p className="text-xs text-muted text-pretty">{t(PROMO_TERMS)}</p>}
    </section>
  );
}

function Processing({ refresh }: { refresh: boolean }) {
  const router = useRouter();
  const t = useT();
  useEffect(() => {
    if (!refresh) return;
    let n = 0;
    const id = setInterval(() => { n++; router.refresh(); if (n >= 12) clearInterval(id); }, 5000);
    return () => clearInterval(id);
  }, [refresh, router]);
  return (
    <section id="tarjeta" aria-live="polite" className="scroll-mt-24 rounded-[1.5rem] border-2 border-line bg-white p-5 sm:p-6">
      <p className="flex items-center gap-2 text-lg font-extrabold text-ink"><CircleNotch weight="bold" className="size-6 animate-spin text-banana-ink motion-reduce:animate-none" />{t("Estamos confirmando el cobro de tu plan")}</p>
      <p className="mt-1 text-sm text-muted text-pretty">{t("Tu banco lo está procesando. Suele tardar unos segundos y esta página se actualiza sola. No intentes pagar de nuevo mientras lo confirmamos.")}</p>
    </section>
  );
}

function Scheduled({ charge, card, demo, payments, tz, onChanged }: { charge: ChargeView; card: Card; demo: boolean; payments: boolean; tz: string; onChanged: () => void }) {
  const t = useT(), locale = useLocale();
  const day = (iso: string) => dateIn(iso, locale, tz);
  const [view, setView] = useState<"idle" | "plan" | "tarjeta" | "cancelar" | "cancelado">(charge.phase === "cancelado" ? "cancelado" : "idle");
  const [choice, setChoice] = useState<PlanChoice>({ plan: charge.plan, billing: charge.billing });
  const [removeCard, setRemoveCard] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [until, setUntil] = useState<string | null>(charge.phase === "cancelado" ? charge.trialEndsAt : null);
  const [keptCard, setKeptCard] = useState<boolean>(card?.active ?? false);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (view !== "idle") head.current?.focus(); }, [view]);
  const beta = charge.kind === "beta";
  const trialLive = Date.parse(charge.trialEndsAt) > Date.now();

  async function act(body: Record<string, unknown>, next: typeof view) {
    setBusy(true); setErr(null);
    const r = await prueba(body);
    setBusy(false);
    if (!r.ok) return setErr(t(r.error ?? "No pudimos hacer el cambio. Intenta de nuevo."));
    if (body.action === "cancelar") { setUntil(r.accessUntil ?? (trialLive ? charge.trialEndsAt : null)); setKeptCard(r.demo ? !removeCard : Boolean(r.cardKept)); }
    setView(next);
    if (!r.demo) onChanged();
  }

  if (view === "cancelado") {
    return (
      <section id="tarjeta" aria-live="polite" className="scroll-mt-24 card p-5 sm:p-6 space-y-3">
        <h2 ref={head} tabIndex={-1} className="text-lg font-extrabold text-ink outline-none flex items-center gap-2"><CheckCircle weight="duotone" className="size-6 text-peel" />{t("Cancelaste tu plan: no se te cobrará")}</h2>
        <p className="text-sm text-body text-pretty">{until && trialLive ? <>{rich(t("Sigues con todo incluido hasta el {day}."), { day: <b>{day(until)}</b> })} </> : null}{keptCard ? t("Tu tarjeta sigue guardada ({card}).", { card: cardText(card, t) }) : t("Quitamos tu tarjeta guardada.")} {t("Tu progreso queda guardado.")}</p>
        {demo && <p className="text-xs font-semibold text-banana-ink">{t("Modo demo: no se canceló nada real.")}</p>}
        {err && <p role="alert" className="text-sm font-semibold text-bad">{err}</p>}
        {trialLive && keptCard && (
          <button type="button" disabled={busy} onClick={() => act({ action: "reanudar" }, "idle")} className="btn-primary h-12 w-full sm:w-auto" aria-busy={busy}>
            {busy ? <CircleNotch weight="bold" className="size-4 animate-spin motion-reduce:animate-none" /> : <ArrowCounterClockwise weight="bold" className="size-4" />}{t("Cambié de opinión: seguir con mi plan")}
          </button>
        )}
        {trialLive && !keptCard && (payments || demo) && (
          <details className="rounded-2xl border border-line p-4">
            <summary className="tap flex min-h-11 cursor-pointer items-center font-bold text-ink">{t("Cambié de opinión: volver a mi plan")}</summary>
            <div className="mt-3"><CardForm choice={{ plan: charge.plan, billing: charge.billing }} demo={demo} submitLabel={t("Guardar tarjeta y seguir")} consent={(promo = charge.promo) => consentFor({ button: t("Guardar tarjeta y seguir"), plan: charge.plan, billing: charge.billing, promo, day: day(charge.chargeAt) }, t)} note={t("No se cobra nada ahora. El {day} se cobra {plan} por {amount}, salvo que canceles antes.", { day: day(charge.chargeAt), plan: planLine(charge.plan, charge.billing, t), amount: money(charge.amount) })} onSaved={() => { setView("idle"); if (!demo) onChanged(); }} /></div>
          </details>
        )}
      </section>
    );
  }

  return (
    <section id="tarjeta" aria-labelledby="cobro-titulo" className="scroll-mt-24 rounded-[1.5rem] border-2 border-ink bg-white p-5 sm:p-6 space-y-4">
      <div>
        <p className="text-sm font-semibold text-muted">{charge.testerHold ? t("Mes de tester") : charge.moved ? t("Cobro programado") : beta ? t("Acceso anticipado") : t("Prueba gratis")}</p>
        <h2 id="cobro-titulo" ref={head} tabIndex={-1} className="mt-0.5 text-xl font-extrabold text-ink outline-none text-balance">{charge.testerHold ? t("Sin cobros hasta el {day}", { day: day(charge.chargeAt) }) : charge.moved ? t("Se cobra el {day}", { day: day(charge.chargeAt) }) : beta ? t("Todo gratis hasta el {day}", { day: day(new Date(Date.parse(charge.chargeAt) - 1).toISOString()) }) : t("Todo incluido hasta el {day}", { day: day(charge.trialEndsAt) })}</h2>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="col-span-2 rounded-2xl bg-banana-soft p-3"><dt className="flex items-center gap-1.5 text-xs font-semibold text-banana-ink"><CalendarCheck weight="duotone" className="size-4" />{t("Se cobra el")}</dt><dd className="mt-0.5 text-lg font-extrabold text-ink">{day(charge.chargeAt)}{charge.daysToCharge > 0 ? <span className="text-sm font-semibold text-muted">, {t(charge.daysToCharge === 1 ? "en {n} día" : "en {n} días", { n: charge.daysToCharge })}</span> : null}</dd></div>
        <div className="rounded-2xl bg-paper p-3"><dt className="text-xs font-semibold text-muted">{t("Plan")}</dt><dd className="font-bold text-ink">{planLine(charge.plan, charge.billing, t)}</dd></div>
        <div className="rounded-2xl bg-paper p-3"><dt className="text-xs font-semibold text-muted">{t("Monto")}</dt><dd className="font-bold tabular-nums text-ink">{money(charge.amount)} USD{charge.promo ? <span className="block text-xs font-semibold text-muted">{t("Primer mes con 50 %. Luego {price} al mes", { price: money(charge.fullAmount) })}</span> : null}</dd></div>
        <div className="col-span-2 rounded-2xl bg-paper p-3"><dt className="text-xs font-semibold text-muted">{t("Tarjeta")}</dt><dd className="font-bold text-ink">{cardText(card, t)}{card?.expMonth && card.expYear ? <span className="font-semibold text-muted">, {t("vence {date}", { date: `${String(card.expMonth).padStart(2, "0")}/${String(card.expYear).slice(-2)}` })}</span> : null}</dd></div>
      </dl>
      <p className="text-sm text-body text-pretty">{charge.testerHold ? <><b>{t("Mientras seas tester no se te cobra nada.")}</b> {t("Tu cobro pasó al {day}, cuando termina tu mes de tester, salvo que canceles antes.", { day: day(charge.chargeAt) })}</>
        : charge.moved ? <><b>{t("Tu cobro quedó para el {day}.", { day: day(charge.chargeAt) })}</b> {t("Puedes cancelar sin costo antes de esa fecha.")}</>
        : <><b>{t("Hoy no te cobramos.")}</b> {t(charge.promo ? "El {day} se cobra tu primer mes con 50 % de descuento, salvo que canceles antes." : "El {day} se cobra tu plan, salvo que canceles antes.", { day: day(charge.chargeAt) })}</>} {t("Te avisamos 2 días antes.")}</p>
      {demo && <p className="text-xs font-semibold text-banana-ink">{t("Modo demo: datos de ejemplo, no hay ninguna tarjeta real.")}</p>}

      {view === "idle" && (
        <div className="grid gap-2 sm:grid-cols-3">
          <button type="button" onClick={() => setView("plan")} disabled={!charge.canChangePlan} className="btn-ghost h-12">{t("Cambiar plan")}</button>
          <button type="button" onClick={() => setView("tarjeta")} disabled={!payments && !demo} className="btn-ghost h-12">{t("Cambiar tarjeta")}</button>
          <button type="button" onClick={() => setView("cancelar")} disabled={!charge.canCancel} className="btn-ghost h-12 text-bad">{t("Cancelar mi plan")}</button>
        </div>
      )}

      {view === "plan" && (
        <div className="space-y-3 rounded-2xl border border-line p-4">
          <p className="font-extrabold text-ink">{t("¿Qué plan se cobra el {day}?", { day: day(charge.chargeAt) })}</p>
          {/* Con el 50 % ganado, los mensuales muestran el precio del primer mes (el servidor lo vuelve a calcular). */}
          <PlanPicker value={choice} onChange={setChoice} disabled={busy} promo={charge.promoEarned} />
          {err && <p role="alert" className="text-sm font-semibold text-bad">{err}</p>}
          <div className="flex flex-col sm:flex-row gap-2">
            <button type="button" onClick={() => setView("idle")} className="btn-ghost h-12 sm:flex-1">{t("Volver")}</button>
            <button type="button" disabled={busy || (choice.plan === charge.plan && choice.billing === charge.billing)} onClick={() => act({ action: "plan", ...choice }, "idle")} className="btn-primary h-12 sm:flex-1" aria-busy={busy}>{busy ? <CircleNotch weight="bold" className="size-4 animate-spin motion-reduce:animate-none" /> : null}{t("Guardar cambio")}</button>
          </div>
        </div>
      )}

      {view === "tarjeta" && (
        <div className="space-y-3 rounded-2xl border border-line p-4">
          <p className="font-extrabold text-ink">{t("Cambiar la tarjeta del cobro")}</p>
          <CardForm choice={{ plan: charge.plan, billing: charge.billing }} demo={demo} submitLabel={t("Guardar tarjeta")} note={t("No se cobra nada ahora. El {day} se cobra con la tarjeta nueva y quitamos la anterior.", { day: day(charge.chargeAt) })} onSaved={() => { setView("idle"); if (!demo) onChanged(); }} />
          <button type="button" onClick={() => setView("idle")} className="btn-ghost h-12 w-full">{t("Volver")}</button>
        </div>
      )}

      {view === "cancelar" && (
        <div role="alertdialog" aria-labelledby="cancelar-titulo" className="space-y-3 rounded-2xl border-2 border-bad/30 bg-bad/5 p-4">
          <p id="cancelar-titulo" className="font-extrabold text-ink">{t("Cancelar tu plan")}</p>
          {/* #326: lo mismo que prometen /terminos y los anuncios. Una sola confirmación, sin ofertas que frenen. */}
          <p className="text-sm text-body text-pretty">{t("Si cancelas hoy no se te cobra nada.")} {trialLive && !beta ? rich(t("Sigues con acceso hasta el {day}."), { day: <b>{day(charge.trialEndsAt)}</b> }) : null} {t("Tu progreso queda guardado.")}</p>
          <label className="flex min-h-11 items-start gap-3 text-sm text-body cursor-pointer">
            <input type="checkbox" checked={removeCard} onChange={(e) => setRemoveCard(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-ink" />
            <span>{t("Quitar también mi tarjeta guardada ({card}). Si la dejas, puedes volver a tu plan sin escribirla de nuevo.", { card: cardText(card, t) })}</span>
          </label>
          {err && <p role="alert" className="text-sm font-semibold text-bad">{err}</p>}
          <div className="flex flex-col sm:flex-row gap-2">
            <button type="button" onClick={() => setView("idle")} className="btn-ghost h-12 sm:flex-1">{t("Volver")}</button>
            <button type="button" disabled={busy} onClick={() => act({ action: "cancelar", keepCard: !removeCard }, "cancelado")} className="btn h-12 sm:flex-1 bg-bad text-white" aria-busy={busy}>{busy ? <CircleNotch weight="bold" className="size-4 animate-spin motion-reduce:animate-none" /> : null}{t("Confirmar cancelación")}</button>
          </div>
        </div>
      )}
    </section>
  );
}
