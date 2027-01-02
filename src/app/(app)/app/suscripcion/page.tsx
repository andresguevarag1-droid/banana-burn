import { isNativeRequest } from "@/lib/platform-server";
import { NativePlan } from "./native-plan";
import { TrialCardNotice } from "@/components/trial-card-notice";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowLeft, Gift, Info, Receipt } from "@/components/icons";
import { getMyGifts } from "@/lib/gifts-server";
import { GIFT_STATUS_LABEL, giftTitle, type GiftStatus } from "@/lib/gifts";
import { createClient, getViewer } from "@/lib/supabase/server";
import { getEntitlements, type Entitlements } from "@/lib/entitlements";
import { stripeOfferedTo } from "@/lib/stripe";
import { PLANS, usd } from "@/lib/plans";
import { getLocale, getT } from "@/lib/i18n/server";
import { dateIn, dayIn } from "@/lib/i18n/plan-text";
import { rich } from "@/lib/i18n/rich";
import { tr } from "@/lib/i18n/t";
import { PROMO_ID, firstChargeMinor } from "@/lib/trial";
import { INTENT_COOKIE, decodeIntent, parseIntent } from "@/lib/checkout-intent";
import { SubscriptionManager } from "./manager";
import { FunnelTracker } from "@/components/analytics";
import { CardPanel } from "./card-panel";
import { PastDueCard } from "./past-due-card";
import { betaDates } from "@/components/beta-notice";
import { demoCardState } from "@/lib/trial-demo";
import { pendingCardCondo } from "@/lib/condos-server";
import { adminClient } from "@/lib/supabase/admin";
import { askWhere } from "@/lib/card-ask";
import { CAMPAIGN } from "@/lib/campana-50";
import { firstMonthHalf } from "@/lib/trial-billing";
import { StorePlanCard } from "./store-plan-card"; import { GuaranteePanel } from "./guarantee-panel"; import { guaranteeView } from "./guarantee-view";

export async function generateMetadata() { return { title: (await getT())("Mi plan") }; }

const MAIL = <a className="underline" href="mailto:hola@bananaburn.app">hola@bananaburn.app</a>;

const STATUS: Record<Entitlements["status"], { label: string; cls: string }> = {
  demo: { label: "Demo", cls: "bg-ink text-white" },
  none: { label: "Sin suscripción", cls: "bg-line text-muted" },
  incomplete: { label: "Pago pendiente", cls: "bg-banana-soft text-banana-ink" },
  active: { label: "Activa", cls: "bg-peel/10 text-peel" },
  trialing: { label: "Prueba", cls: "bg-sky/10 text-sky" },
  past_due: { label: "Pago fallido", cls: "bg-bad/10 text-bad" },
  canceling: { label: "Se cancela", cls: "bg-ember/10 text-ember-ink" },
  canceled: { label: "Cancelada", cls: "bg-line text-muted" },
  expired: { label: "Vencida", cls: "bg-line text-muted" },
};

/** Vuelta de un pago que salió a la verificación del banco (/api/pagos/stripe/vuelta): ?pago=pendiente|rechazado. */
const RETURN_NOTICE: Record<string, { ok: boolean; text: string }> = {
  pendiente: { ok: true, text: "Estamos confirmando tu pago con tu banco. Revisa en unos minutos y no vuelvas a pagar." },
  rechazado: { ok: false, text: "Tu banco no aprobó el pago y no se cobró nada. Prueba con otra tarjeta o pide a tu banco activar las compras internacionales." },
};

type Payment = { id: number; provider_payment_intent_id: string | null; received_at: string; amount_minor: number | null; currency: string | null; period_start: string | null; period_end: string | null };

export default async function Suscripcion({ searchParams }: { searchParams: Promise<{ e?: string; plan?: string; pago?: string; demo?: string; desde?: string; }> }) {
  const v = (await getViewer())!;
  const locale = await getLocale();
  const t = tr(locale);
  const fmtDate = (iso?: string | null) => (iso ? dateIn(iso, locale) : t("Sin fecha"));
  const beta = betaDates(locale);
  const sp = await searchParams;
  const [real, gifts] = await Promise.all([getEntitlements(v), getMyGifts(v)]);
  // Modo demo: estado de ejemplo de la tarjeta (?demo=beta|prueba|nueva|fallo|procesando|cancelado|vencida), sin llamar a Stripe.
  const jar = await cookies();
  const cs = v.demo ? demoCardState(sp.demo ?? jar.get("bb_demo_tarjeta")?.value) : null;
  const ent: Entitlements = v.demo && (sp.demo === "apple" || sp.demo === "google") ? { ...real, store: sp.demo, fromSubscription: true, access: "subscription", status: "active", billing: "mes", plan: "entreno", nutrition: false, renewsAt: new Date(Date.now() + 20 * 864e5).toISOString() } : cs ? { ...real, charge: cs.charge, card: cs.card, cardStep: cs.cardStep, trial: cs.trial, locked: cs.locked, plan: "free", status: "none", access: cs.locked ? "none" : "trial", app: !cs.locked, nutrition: !cs.locked } : real;
  if (await isNativeRequest()) return <NativePlan ent={ent} tz={v.tz} />;
  const charge = ent.charge ?? null;
  const cardStep = ent.cardStep ?? "none";
  // 0066: residente de un condominio con tarjeta sin tarjeta todavía: su oferta es la del condominio, no el 50 % del primer mes.
  const condoDb = v.demo ? null : adminClient();
  const condoPending = condoDb ? await pendingCardCondo(condoDb, v.id).catch(() => null) : null;
  // El mismo 50 % del primer mes que cobra la página de pago: antes a una cuenta vieja le decía $9.99 y se le cobraban $4.99.
  const promoOffer = !charge && !condoPending && await firstMonthHalf(condoDb, v.id);
  const payments = stripeOfferedTo(v.role) && !v.demo; const guarantee = await guaranteeView(v, sp.demo); // #357
  const notice = sp.pago && Object.hasOwn(RETURN_NOTICE, sp.pago) ? RETURN_NOTICE[sp.pago] : null;
  const intent = parseIntent(sp.plan, sp.pago) ?? decodeIntent(jar.get(INTENT_COOKIE)?.value);
  // Historial: pagos confirmados por webhook (guardados en payment_events).
  let history: Payment[] = [];
  if (!v.demo) {
    const { data } = await (await createClient())
      .from("payment_events")
      .select("id, provider_payment_intent_id, received_at, amount_minor, currency, period_start, period_end")
      .eq("user_id", v.id)
      .eq("status", "processed")
      .in("type", ["subscription.renewal.succeeded", "payment-intent.succeeded", "charge.approved"])
      .order("received_at", { ascending: false })
      .limit(24);
    // El primer cobro puede llegar como payment-intent.succeeded y como renewal.succeeded: uno por intento de pago.
    const seen = new Set<string>();
    history = ((data as Payment[] | null) ?? []).filter((h) => {
      const k = h.provider_payment_intent_id ?? `ev:${h.id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  const plan = PLANS.find((p) => p.id === ent.plan) ?? null;
  const fmtDay = (iso?: string) => (iso ? dayIn(iso, locale, v.tz) : null);
  // Chip de estado: la suscripción si existe; si no, de dónde sale el acceso.
  const st = ent.fromSubscription || (ent.access === "none" && ent.status !== "none") ? STATUS[ent.status]
    : ent.access === "trial" ? { label: "Prueba gratis", cls: "bg-sky/10 text-sky" }
    : ent.access === "comp" ? { label: "Cortesía", cls: "bg-peel/10 text-peel" }
    : ent.access === "staff" ? { label: "Equipo", cls: "bg-ink text-white" }
    : ent.access === "manual" ? { label: "Asignado", cls: "bg-peel/10 text-peel" }
    : ent.access === "demo" ? STATUS.demo
    : { label: "Sin plan", cls: "bg-line text-muted" };
  const price = plan && ent.fromSubscription && !ent.store && ent.billing ? plan.price[ent.billing] : null;

  return (
    <div className="space-y-5 animate-enter max-w-2xl">
      <FunnelTracker view="page_view" props={{ screen: "suscripcion", access: ent.access }} />{sp.e === CAMPAIGN && <FunnelTracker view="email_click" props={{ kind: CAMPAIGN }} />}
      <Link href="/app/perfil" className="tap inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Perfil")}</Link>
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("Mi plan")}</h1>
        <Link href="/app/incluye" className="tap mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-bold text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink">{t("Lo que incluye tu plan, explicado fácil")}</Link>
      </header>

      {v.demo && <p className="flex items-start gap-2.5 rounded-2xl bg-ink text-white/90 p-4 text-sm"><Info weight="duotone" className="size-5 shrink-0 text-banana" /><span><b>{t("Modo demo:")}</b> {t("todavía no se hacen cobros. Aquí verás tu plan, la fecha de renovación y tus recibos.")}</span></p>}
      {!v.demo && !payments && <p className="rounded-2xl bg-banana-soft p-4 text-sm text-banana-ink font-semibold">{rich(t("Los pagos todavía no están activos. Si necesitas activar tu plan, escríbenos a {mail}."), { mail: MAIL })}</p>}
      {ent.trial?.beta && !charge && <p className="rounded-2xl bg-sky/10 p-4 text-sm text-ink"><b>{t("Eres de los primeros en Banana Burn: todo incluido gratis hasta el {day}.", { day: beta.lastFree })}</b> {t("Todavía no guardaste una tarjeta, así que no hay ningún cobro programado. Desde el {day} la app se paga; si dejas tu tarjeta lista antes, tu primer mes cuesta 50 % menos.", { day: beta.firstPaid })}</p>}
      {ent.locked && cardStep !== "trial" && charge?.phase !== "procesando" && charge?.phase !== "reintento" && charge?.phase !== "fallido" && <p className="rounded-2xl bg-ember/10 p-4 text-sm text-ink"><b>{ent.trialEndsAt ? t("Tu prueba gratis terminó el {day}.", { day: fmtDay(ent.trialEndsAt)! }) : t("Tu prueba gratis terminó.")}</b> {t("Tus datos siguen guardados. Elige un plan para volver a entrenar con Banana Burn.")}</p>}

      <TrialCardNotice ent={ent} tz={v.tz} screen="suscripcion" locale={locale} />
      {notice && <p role="status" className={`rounded-2xl p-3 text-sm font-semibold text-pretty ${notice.ok ? "bg-peel/10 text-ink" : "bg-bad/10 text-bad"}`}>{t(notice.text)}</p>}
      {condoPending && !charge && (
        <section className="rounded-2xl border-2 border-ink bg-banana-soft p-4 text-sm text-ink">
          <p className="font-extrabold">{t("{name}: sigue gratis hasta el {day}.", { name: condoPending.name, day: fmtDay(new Date(Date.parse(condoPending.freeUntil) - 1000).toISOString())! })}</p>
          <p className="mt-1 text-pretty">{t("Deja tu tarjeta desde el enlace de tu condominio. No se cobra nada hasta el {day}, y ese día se cobra el plan que elijas a precio normal (sin el 50 % del primer mes).", { day: fmtDay(condoPending.freeUntil)! })}</p>
          <Link href={`/c/${condoPending.code}#activar`} className="btn-primary mt-3 h-12 w-full sm:w-auto">{t("Seguir gratis")}</Link>
        </section>
      )}
      {!(condoPending && !charge) && (cardStep !== "none" || (charge && charge.phase !== "cobrado")) && (
        <CardPanel step={cardStep} charge={charge} card={ent.card ?? null} demo={v.demo} payments={payments} tz={v.tz} betaFirstPaid={beta.firstPaid} trialEndsAt={ent.trial && !ent.trial.beta ? ent.trial.endsAt : null} where={askWhere(sp.desde) ?? "mi-plan"} promoOffer={promoOffer}
          initial={charge ? { plan: charge.plan, billing: charge.billing } : intent ?? { plan: "entreno", billing: "mes" }} />
      )}

      <section className="card p-5 sm:p-6" aria-labelledby="plan-actual">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-muted">{t("Tu plan actual")}</p>
            <h2 id="plan-actual" className="mt-1 text-2xl font-extrabold text-ink">{plan ? t(plan.name) : ent.trial?.beta ? t("Acceso anticipado (todo incluido)") : ent.trial ? t("Prueba gratis (todo incluido)") : t("Sin plan")}</h2>
            {price !== null && <p className="text-muted"><b className="text-ink tabular-nums">{usd(price)}</b> {t(ent.billing === "anual" ? "/año" : "/mes")}</p>}
          </div>
          <span className={`chip shrink-0 ${st.cls}`}>{/* "Activa" también es la fase de calentamiento del entreno (Wake up). */}{locale === "en-US" && st.label === "Activa" ? "Active" : t(st.label)}</span>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
          {ent.renewsAt && (ent.status === "trialing" && ent.plan !== "free" && ent.billing && !ent.store ? <Item k={t("Primer cobro")} v={`${fmtDate(ent.renewsAt)} · ${usd(firstChargeMinor(ent.plan, ent.billing, PROMO_ID) / 100)}`} /> : <Item k={t("Próxima renovación")} v={fmtDate(ent.renewsAt)} />)}
          {ent.endsAt && <Item k={ent.status === "past_due" ? t("Acceso hasta (aprox.)") : ent.status === "canceling" ? t("Acceso hasta") : t("Terminó")} v={fmtDate(ent.endsAt)} />}
          <Item k={t("Nutrición y Banana Shield")} v={ent.nutrition ? (ent.trial ? t("Incluidas en la prueba") : ent.status === "trialing" && ent.plan === "entreno" ? t("Incluidas en tus días gratis") : t("Incluidas")) : <s>{t("No incluidas")}</s>} />
          <Item k={t("Retos Premium")} v={t("Aparte, con pago único")} />
          {ent.fromSubscription && ent.billing && <Item k={t("Periodo")} v={ent.billing === "anual" ? t("Anual") : t("Mensual")} />}
        </dl>
        {ent.status === "past_due" && !ent.store && <p role="alert" className="mt-4 rounded-2xl bg-bad/5 border border-bad/20 p-3 text-sm text-bad font-semibold">{t("No pudimos cobrar tu renovación. Cambia tu tarjeta aquí abajo y lo intentamos de nuevo en ese momento, o revisa que tu tarjeta tenga fondos.")}</p>}
        {ent.status === "past_due" && !ent.store && payments && ent.plan !== "free" && ent.billing && <PastDueCard choice={{ plan: ent.plan, billing: ent.billing }} />}
        {/* 0082: prueba de un socio (H2U): hoy no se cobró nada; el primer cobro es al terminar los días gratis. */}
        {ent.status === "trialing" && !ent.store && ent.renewsAt && ent.plan !== "free" && ent.billing && <p className="mt-4 rounded-2xl bg-banana-soft p-3 text-sm font-semibold text-ink text-pretty">{t("Estás en tus días gratis. El {day} se cobra tu primer mes ({first}) y luego {price} {every}. Si no quieres seguir, cancela antes de esa fecha y no se cobra nada.", { day: fmtDate(ent.renewsAt), first: usd(firstChargeMinor(ent.plan, ent.billing, PROMO_ID) / 100), price: usd(PLANS.find((p) => p.id === ent.plan)!.price[ent.billing]), every: t(ent.billing === "anual" ? "al año" : "al mes") })}</p>}
        {ent.status === "canceling" && <p className="mt-4 text-sm text-muted">{t("Cancelaste tu plan. Sigues con acceso hasta el {day}.", { day: fmtDate(ent.endsAt) })} {t("No se renueva.")}</p>}
        {ent.access === "comp" && <p className="mt-4 text-sm text-muted">{ent.compEndsAt ? t("Es un plan regalado hasta el {day}; no tiene cobros automáticos.", { day: fmtDay(ent.compEndsAt)! }) : t("Es un plan regalado; no tiene cobros automáticos.")}</p>}
        {(ent.access === "manual" || ent.access === "staff") && !v.demo && <p className="mt-4 text-sm text-muted">{t("Este plan fue asignado por el equipo de Banana Burn; no tiene cobros automáticos.")}</p>}
      </section>

      {ent.store && <StorePlanCard store={ent.store} platform="web" status={ent.status} locale={locale} />}
      {guarantee && <GuaranteePanel view={guarantee} tz={v.tz} demo={v.demo} />}
      {/* Con la prueba con tarjeta (o el cobro programado o en curso) se elige y cambia el plan arriba: aquí no se cobra hoy. */}
      {!(ent.store && ent.status !== "canceling" && ent.status !== "canceled" && ent.status !== "expired") && !(cardStep === "trial" || (charge && (charge.phase === "programado" || charge.phase === "procesando" || (charge.phase === "cancelado" && cardStep === "none")))) && <SubscriptionManager
        current={{ plan: ent.plan, billing: ent.fromSubscription ? ent.billing ?? null : null, status: ent.status, endsAt: ent.endsAt ?? ent.renewsAt ?? null, renewsAt: ent.renewsAt ?? null, fromSubscription: ent.fromSubscription, cancellable: ent.fromSubscription && !ent.store && (ent.status === "active" || ent.status === "past_due" || ent.status === "trialing") }}
        intent={intent}
        firstMonthHalf={promoOffer}
        payments={payments}
        demo={v.demo}
      />}

      {gifts.length > 0 && (
        <section className="card p-5 sm:p-6" aria-labelledby="regalos">
          <h2 id="regalos" className="font-extrabold text-ink flex items-center gap-2"><Gift weight="duotone" className="size-5 text-banana-ink" />{t("Regalos recibidos")}</h2>
          {v.demo && <p className="mt-1 text-xs text-muted">{t("Ejemplo del modo demo.")}</p>}
          <ul className="mt-3 divide-y divide-line">
            {gifts.map((g) => (
              <li key={g.id} className="py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-ink text-pretty">{giftTitle(g, t)}</p>
                    <p className="text-xs text-muted">{g.status === "programado" ? t("Empieza el {a} y termina el {b}", { a: fmtDate(g.startsAt), b: fmtDate(g.expiresAt) }) : t("Del {a} al {b}", { a: fmtDate(g.startsAt), b: fmtDate(g.expiresAt) })}{g.source === "referido" ? `. ${t("Por invitar amigos")}` : ""}</p>
                  </div>
                  <span className={`chip shrink-0 ${GIFT_TONE[g.status]}`}>{t(GIFT_STATUS_LABEL[g.status])}</span>
                </div>
                {g.message && <p className="mt-2 rounded-2xl bg-banana-soft px-3 py-2 text-ink text-pretty">{g.message}</p>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-faint">{t("Los regalos se suman al final del acceso que ya tenías y no tienen cobros.")} <Link href="/app/referidos" className="underline">{t("Invita amigos y gana más meses.")}</Link></p>
        </section>
      )}

      <section className="card p-5 sm:p-6" aria-labelledby="historial">
        <h2 id="historial" className="font-extrabold text-ink flex items-center gap-2"><Receipt weight="duotone" className="size-5" />{t("Pagos")}</h2>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{v.demo ? t("En la demo no hay pagos.") : t("Aún no tienes pagos registrados.")}</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {history.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{fmtDate(h.received_at)}</p>
                  {h.period_start && h.period_end && <p className="text-xs text-muted">{t("Periodo del {a} al {b}", { a: fmtDate(h.period_start), b: fmtDate(h.period_end) })}</p>}
                </div>
                <p className="font-bold tabular-nums text-ink shrink-0">{h.amount_minor !== null ? `${usd(h.amount_minor / 100)} ${h.currency ?? ""}`.trim() : t("Pagado")}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-faint">{rich(t(ent.store ? "Para dudas de tu plan escríbenos a {mail}." : "Para facturas o reembolsos escríbenos a {mail}."), { mail: MAIL })}</p>
      </section>
    </div>
  );
}

const GIFT_TONE: Record<GiftStatus, string> = { activo: "bg-peel/10 text-peel", programado: "bg-banana-soft text-banana-ink", terminado: "bg-line text-muted", revocado: "bg-line text-muted" };

function Item({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="rounded-2xl bg-paper p-3"><dt className="text-xs font-semibold text-muted">{k}</dt><dd className="font-bold text-ink">{v}</dd></div>;
}
