import { isNativeRequest } from "@/lib/platform-server";
import { translateContent } from "@/lib/i18n/content";
import { fmtDate, fmtNumber } from "@/lib/i18n/format";
import { getPrefs } from "@/lib/i18n/server";
import { tr } from "@/lib/i18n/t";
import { rich } from "@/lib/i18n/rich";
import { PurchaseNote } from "@/components/retos/purchase-note";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NoDisponible } from "@/components/no-disponible";
import { createClient, getViewer, STAFF } from "@/lib/supabase/server";
import { fromCatalogRow, isProgram, type CatalogRow } from "@/lib/challenges";
import { ProgramDetail } from "@/components/programas/program-detail";
import { getProgramStates } from "@/lib/programs-server";
import { getCatalog, getMyChallenges, getOwned, getParticipants, getPlan, levelPerks, STORE_COLS_24 } from "@/lib/challenges-server";
import { todayMetrics } from "@/lib/metrics";
import { todayFor } from "@/lib/today";
import { getEntitlements } from "@/lib/entitlements";
import { NUTRITION_PLAN_NAME, challengeNeedsNutrition } from "@/lib/plan-access";
import { DIFFICULTY_LABEL, MAX_ACTIVE, milestonesFor, openState, priceMinor, usd, VERIFY_LABEL } from "@/lib/challenges";
import { CHALLENGE_DAY_XP, MILESTONE_XP } from "@/lib/gamify";
import { toView } from "@/lib/challenge-view";
import { ChallengeCard, JoinButton } from "@/components/challenge-card";
import { ChallengeCover, coverInk } from "@/components/retos/cover";
import { BuyButton } from "@/components/retos/buy-button";
import { MIN_PARTICIPANTS_SHOWN } from "@/components/retos/store-card";
import { ArrowLeft, BananaMedal, CalendarCheck, CheckCircle, Clock, Flag, Info, Lock, Shield, Target, Users, WarningCircle } from "@/components/icons";

type P = { params: Promise<{ slug: string }>; searchParams?: Promise<{ previa?: string }> };

export async function generateMetadata({ params }: P) {
  const { slug } = await params;
  const v = await getViewer();
  const c = v ? (await getCatalog(v.demo)).get(slug) : undefined;
  const { locale } = await getPrefs();
  return { title: c ? translateContent(locale, c.title) : tr(locale)("Reto") };
}

const TYPE_LABEL: Record<string, string> = { reps: "Repeticiones", tiempo: "Tiempo", pasos: "Pasos", entreno: "Entreno", habito: "Hábito", nutricion: "Comida", descanso: "Descanso" };

export default async function RetoDetalle({ params, searchParams }: P) {
  const { slug } = await params;
  // Las temporadas tienen su propia página (fechas oficiales, cuestionario y compra sin repetir).
  if (slug.startsWith("temporada-")) redirect(`/app/temporadas/${slug}`);
  const sp = (await searchParams) ?? {};
  const { locale } = await getPrefs();
  const t = tr(locale), tc = (s: string) => translateContent(locale, s);
  const fmtStart = (iso: string) => fmtDate(iso + "T12:00:00", locale, { weekday: "long", day: "numeric", month: "long" });
  const v = (await getViewer())!;
  const today = todayFor(v).iso;
  const [catalog, owned, participants, perks, mine, ent] = await Promise.all([getCatalog(v.demo), getOwned(v), getParticipants(v), levelPerks(v), todayMetrics(v).then((m) => getMyChallenges(v, m)), getEntitlements(v)]);
  const staff = STAFF.includes(v.role);
  let c = catalog.get(slug);
  // Vista previa del panel ("Ver como usuario"): el staff ve también borradores y ocultos, como alguien sin compra.
  if (!c && staff && sp.previa) {
    const { data } = v.demo ? { data: null } : await (await createClient()).from("challenges_catalog").select(STORE_COLS_24).eq("slug", slug).maybeSingle();
    c = data ? fromCatalogRow(data as CatalogRow) ?? undefined : undefined;
  }
  const myActive = mine.active.find((m) => m.c.id === slug);
  if (c && isProgram(c)) {
    const mineP = (await getProgramStates(v)).some((s) => s.slug === slug);
    if (c.status !== "publicado" && !mineP && !(staff && sp.previa)) return <NoDisponible />;
    if (c.priceUsd > 0 && !owned.has(c.id) && !mineP && (await isNativeRequest())) redirect("/app/retos");
    return <ProgramDetail v={v} c={c} preview={staff && !!sp.previa} />;
  }
  if (!c || (c.status !== "publicado" && !myActive)) return <NoDisponible />;

  const isOwned = owned.has(c.id);
  const native = await isNativeRequest();
  // Un reto de pago que no es suyo no existe dentro de la app.
  if (native && c.priceUsd > 0 && !isOwned && !myActive) redirect("/app/retos");
  const paid = c.priceUsd > 0;
  const plan = await getPlan(v, c, isOwned || !!myActive);
  const open = openState(c, today);
  const full = mine.active.length >= MAX_ACTIVE;
  const n = participants.get(c.id) ?? 0;
  const ink = coverInk(c.cover);
  const listMinor = priceMinor(c.priceUsd, 0), finalMinor = priceMinor(c.priceUsd, perks.discountPct);
  const graceTotal = Math.min(c.days - 1, c.grace + perks.extraGrace);
  const lockedDays = plan.locked ? c.days - plan.days.length : 0;
  const ms = milestonesFor(c.days);
  const completedBefore = mine.done.filter((d) => d.c.id === c.id).length;

  let cta: React.ReactNode;
  if (myActive) cta = <a href="#mi-progreso" className="btn-primary h-12 w-full">{t("Ver mi progreso de hoy")}</a>;
  else if (paid && !isOwned && open !== "cerrado") cta = (
    <>
      <BuyButton slug={c.id} label={t("Comprar por {price}", { price: usd(finalMinor) })} />
      <p className="mt-2 text-center text-xs text-muted">{finalMinor < listMinor ? `${t("Precio normal {price}. Tu nivel {level} te da {n} % de descuento.", { price: usd(listMinor), level: t(perks.level.n), n: perks.discountPct })} ` : ""}{t("Pago único con tarjeta en USD, pago seguro.")}{open === "pronto" ? ` ${t("Puedes comprarlo ya y empezarlo cuando abra.")}` : ""}</p>
    </>
  );
  else if (open === "pronto") cta = <p className="rounded-2xl bg-sky/10 p-3 text-center text-sm font-bold text-sky">{c.startDate ? t("Abre el {d}", { d: fmtStart(c.startDate) }) : t("Muy pronto")}</p>;
  else if (open === "cerrado") cta = <p className="rounded-2xl bg-cream p-3 text-center text-sm font-semibold text-muted">{t("Las inscripciones de esta edición ya cerraron.")}</p>;
  else if (challengeNeedsNutrition(c) && !ent.nutrition) cta = (
    <>
      <p className="rounded-2xl bg-cream p-3 text-center text-sm text-body"><Lock weight="duotone" aria-hidden className="mr-1 inline size-4 align-[-3px] text-banana-ink" />{t("Este reto se mide con tu meta de proteína y el registro de comidas, que están en {plan}.", { plan: t(NUTRITION_PLAN_NAME) })}</p>
      <Link href="/app/suscripcion" data-cta="reto-mejorar-nutricion" className="btn-banana mt-2 h-12 w-full">{t("Ver {x}", { x: t(NUTRITION_PLAN_NAME) })}</Link>
    </>
  );
  else if (full) cta = <p className="rounded-2xl bg-cream p-3 text-center text-sm text-muted">{t("Ya tienes {n} retos en curso. Termina o abandona uno para empezar este.", { n: MAX_ACTIVE })}</p>;
  else cta = <JoinButton id={c.id} title={tc(c.title)} label={paid ? (completedBefore ? t("Repetir reto") : t("Empezar reto")) : t("Unirme gratis")} className="btn-primary h-12 w-full text-base" info={{ cover: c.cover, icon: c.icon, days: c.days, firstTask: plan.days[0] && tc(plan.days[0].t) }} />;

  const priceCard = (
    <section className="card p-5" aria-label={native ? t("Acceso") : t("Precio")}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-semibold text-muted">{native ? t("Acceso") : paid ? t("Pago único") : t("Precio")}</p>
              {paid ? (isOwned ? <p className="inline-flex items-center gap-1 text-lg font-extrabold text-peel"><CheckCircle weight="fill" className="size-5" />{t("Ya es tuyo")}</p> : <p className="tabular-nums">{finalMinor < listMinor && <s className="mr-1.5 text-sm text-faint">{usd(listMinor)}</s>}<span className="text-2xl font-extrabold text-ink">{usd(finalMinor)}</span> <span className="text-xs font-semibold text-muted">USD</span></p>) : <p className="text-2xl font-extrabold text-peel">{t("Gratis")}</p>}
            </div>
            <div className="mt-3 hidden lg:block">{cta}</div>
            {paid && !native && <PurchaseNote nutrition={challengeNeedsNutrition(c)} t={t} />}
          </section>
  );

  return (
    <div className="space-y-6 pb-40 lg:pb-0 animate-enter">
      <div className="fixed inset-x-4 bottom-24 z-40 rounded-3xl border border-line bg-paper p-3 shadow-lift lg:hidden" aria-label={t("Acción del reto")}>{cta}</div>
      <Link href="/app/retos" className="tap inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Tienda de retos")}</Link>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <div className="space-y-6">
          <header className="overflow-hidden rounded-[1.75rem] shadow-soft">
            <ChallengeCover c={c} className="flex min-h-44 flex-col justify-end sm:min-h-52">
              <div className="max-w-[72%] p-5 pt-[4.25rem]">
                <p className={`text-xs font-extrabold uppercase tracking-[.14em] opacity-85 ${ink}`}>{paid ? "Premium" : t("Gratis")}{c.featured ? t(", destacado") : ""}</p>
                <h1 className={`mt-1 text-3xl sm:text-4xl font-extrabold leading-tight tracking-tight text-balance ${ink}`}>{tc(c.title)}</h1>
              </div>
            </ChallengeCover>
          </header>
          <div className="lg:hidden">{priceCard}</div>

          <ul className="flex flex-wrap gap-2 text-xs font-bold text-ink/85">
            <li className="chip h-8 bg-white border border-line"><CalendarCheck weight="duotone" className="size-4" />{t("{n} días", { n: c.days })}</li>
            <li className="chip h-8 bg-white border border-line"><Target weight="duotone" className="size-4" />{t(DIFFICULTY_LABEL[c.difficulty])}</li>
            <li className="chip h-8 bg-white border border-line"><Clock weight="duotone" className="size-4" />{t("{n} min al día", { n: c.minutes })}</li>
            <li className="chip h-8 bg-white border border-line"><CheckCircle weight="duotone" className="size-4" />{t(VERIFY_LABEL[c.verify])}</li>
            {n >= MIN_PARTICIPANTS_SHOWN && <li className="chip h-8 bg-white border border-line"><Users weight="duotone" className="size-4" />{t("{n} personas en el reto", { n: fmtNumber(n, locale) })}</li>}
          </ul>

          <p className="text-[17px] leading-relaxed text-body">{tc(c.desc)}</p>


          {c.safetyNote && (
            <p className="flex gap-2.5 rounded-2xl border border-sky/25 bg-sky/5 p-4 text-sm text-body"><Info weight="duotone" className="mt-0.5 size-5 shrink-0 text-sky" /><span><b className="text-ink">{t("Antes de empezar.")}</b> {tc(c.safetyNote)}</span></p>
          )}

          {myActive && (
            <section id="mi-progreso" className="scroll-mt-6 space-y-3" aria-label={t("Mi progreso")}>
              <h2 className="text-xl font-extrabold text-ink">{t("Mi progreso")}</h2>
              <ChallengeCard v={toView(myActive)} />
            </section>
          )}

          <section aria-labelledby="plan-t" className="space-y-3">
            <h2 id="plan-t" className="text-xl font-extrabold text-ink">{t("Qué haces cada día")}</h2>
            {plan.days.length ? (
              <ol className="overflow-hidden rounded-2xl border border-line bg-white">
                {plan.days.map((d, i) => (
                  <li key={i} className="flex gap-3 border-b border-line p-3.5 last:border-0">
                    <span className={`grid size-9 shrink-0 place-items-center rounded-xl text-sm font-extrabold tabular-nums ${ms.includes(i + 1) ? "bg-ember text-ink" : d.type === "descanso" ? "bg-sky/10 text-sky" : "bg-banana-soft text-banana-ink"}`}>{i + 1}</span>
                    <span className="min-w-0"><span className="block text-[11px] font-bold uppercase tracking-[.1em] text-muted">{t(TYPE_LABEL[d.type] ?? "Día")}{ms.includes(i + 1) ? (i + 1 === c.days ? t(", día final") : t(", hito")) : ""}</span><span className="block text-sm font-semibold text-ink">{tc(d.t)}</span></span>
                  </li>
                ))}
                {lockedDays > 0 && (
                  <li className="relative p-4">
                    <div aria-hidden className="space-y-2 blur-[3px] select-none">
                      {[0, 1].map((k) => <div key={k} className="flex gap-3"><span className="size-9 rounded-xl bg-cream" /><span className="flex-1 space-y-1.5 pt-1"><span className="block h-2.5 w-24 rounded bg-line" /><span className="block h-3 w-4/5 rounded bg-line" /></span></div>)}
                    </div>
                    <p className="absolute inset-0 grid place-items-center px-4 text-center text-sm font-extrabold text-ink"><span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 shadow-soft"><Lock weight="fill" className="size-4" />{t("Días {a} a {b} al comprar", { a: plan.days.length + 1, b: c.days })}</span></p>
                  </li>
                )}
              </ol>
            ) : <p className="text-sm text-muted">{t("El plan de este reto se está preparando.")}</p>}
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <div className="hidden lg:block">{priceCard}</div>
          <section className="card p-5" aria-labelledby="premios-t">
            <h2 id="premios-t" className="flex items-center gap-2 font-extrabold text-ink"><BananaMedal className="size-6 text-banana-ink" />{t("Recompensas")}</h2>
            <ul className="mt-3 space-y-2.5 text-sm">
              {ms.filter((d) => d < c.days).map((d) => <li key={d} className="flex gap-2"><Flag weight="duotone" className="mt-0.5 size-4 shrink-0 text-ember-ink" /><span>{rich(t("Hito del día {d} cumplido: {xp}", { d }), { xp: <b>+{MILESTONE_XP} XP</b> })}</span></li>)}
              <li className="flex gap-2"><BananaMedal className="mt-0.5 size-4 shrink-0 text-banana-ink" /><span>{rich(c.rewardTitle ? t("Al terminar: {xp}, medalla {badge} y certificado en tu perfil, más el título {title}") : t("Al terminar: {xp}, medalla {badge} y certificado en tu perfil"), { xp: <b>+{fmtNumber(c.xp, locale)} XP</b>, badge: <b>{tc(c.badge)}</b>, title: <b>{tc(c.rewardTitle ?? "")}</b> })}</span></li>
              {c.verify === "manual" && <li className="flex gap-2"><CheckCircle weight="duotone" className="mt-0.5 size-4 shrink-0 text-peel" /><span>{t("Cada día que marcas:")} <b>+{CHALLENGE_DAY_XP} XP</b></span></li>}
            </ul>
          </section>

          <section className="card p-5" aria-labelledby="reglas-t">
            <h2 id="reglas-t" className="flex items-center gap-2 font-extrabold text-ink"><Shield weight="duotone" className="size-5 text-sky" />{t("Reglas")}</h2>
            <ul className="mt-3 space-y-2 text-sm text-body">
              <li>{c.verify === "manual" ? t("Marcas cada día con el botón Hecho, solo el día de hoy.") : c.verify === "steps" ? t("Se marca solo: {what} ({n} pasos).", { what: t(VERIFY_LABEL[c.verify]).toLowerCase(), n: fmtNumber(c.stepsGoal ?? 10000, locale) }) : t("Se marca solo: {what}.", { what: t(VERIFY_LABEL[c.verify]).toLowerCase() })}</li>
              <li>{graceTotal === 0 ? t("Sin comodines: cada día cuenta.") : rich(t("Tienes {passes}{extra}: días que puedes fallar sin perder el reto."), { passes: <b>{graceTotal === 1 ? t("1 comodín") : t("{n} comodines", { n: graceTotal })}</b>, extra: perks.extraGrace > 0 ? t(" (incluye {n} extra por tu nivel)", { n: perks.extraGrace }) : "" })}</li>
              <li>{t("Para la medalla necesitas {a} de {b} días cumplidos.", { a: c.days - graceTotal, b: c.days })}</li>
              <li>{t("Máximo {n} retos en curso a la vez.", { n: MAX_ACTIVE })}</li>
              {c.startMode === "fecha" && c.startDate && <li>{t("Empieza el {d}; puedes unirte durante sus primeros 3 días.", { d: fmtStart(c.startDate) })}</li>}
            </ul>
            {paid && !isOwned && <p className="mt-3 flex gap-2 text-xs text-muted"><WarningCircle weight="duotone" className="size-4 shrink-0" />{t("El reto se activa en tu cuenta cuando tu banco confirma el pago, normalmente en segundos.")}</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
