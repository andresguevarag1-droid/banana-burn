import { getSeasonsView } from "@/lib/seasons-server";
import { requestPlatform } from "@/lib/platform-server";
import { modeLive } from "@/lib/modo-deporte";
import { AiConsentProvider } from "@/components/permiso-ia";
import { missingAiConsents } from "@/lib/permiso-ia-server";
import { PlatformProvider } from "@/components/platform-provider";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { after } from "next/server";
import { AppNav } from "@/components/app-nav";
import { isAffiliate } from "@/lib/affiliate-page";
import { DemoBanner } from "@/components/brand";
import { InstallBeacon } from "@/components/install/install-beacon";
import { TzSync } from "@/components/tz-sync";
import { ConnectionStatus } from "@/components/offline/connection-status";
import { UpdatePrompt } from "@/components/offline/update-prompt";
import { deployId } from "@/lib/version";
import { getEntitlements } from "@/lib/entitlements";
import { getViewer, STAFF } from "@/lib/supabase/server";
import { PlanGate } from "./suscripcion/plan-wall";
import { LevelWatcher } from "@/components/levels/level-up";
import { getXpTotal } from "@/lib/xp-server";
import { levelOf } from "@/lib/gamify";
import { TrialBanner } from "./suscripcion/trial-banner";
import { BetaBanner } from "@/components/beta-notice";
import { betaLive } from "@/lib/plans";
import { getActiveProgram } from "@/lib/programs-server";
import { translateContent } from "@/lib/i18n/content";
import { ProgramRibbon } from "@/components/programas/program-ribbon";
import { COVER_ACCENT } from "@/components/retos/cover";
import { GiftCelebration } from "@/components/gift-celebration";
import { deliverPendingGifts, getUnseenGifts } from "@/lib/gifts-server";
import { TesterCelebration } from "@/components/testers/tester-celebration";
import { deliverTesterNotices, getMyTester } from "@/lib/testers-server";
import { AddCardBanner, CondoCardBanner, FailedBanner, ProcessingBanner, ScheduledBanner } from "@/components/card-banner";
import { pendingCardCondo } from "@/lib/condos-server";
import { adminClient } from "@/lib/supabase/admin";
import { firstMonthHalf } from "@/lib/trial-billing";
import { bannerFor } from "@/lib/trial";
import { hoyCardBanner } from "@/lib/card-ask";
import { FIRST_WORKOUT_PATH, HideOnPath } from "@/components/hide-on-path";
import { demoCardState } from "@/lib/trial-demo";
import { runDueForUser } from "@/lib/trial-billing";
import { GuideProvider } from "@/components/guide/guide-provider";
import { getGuideState } from "@/lib/guide-server";
import { getLearnState } from "@/lib/primeros-pasos-server";
import type { GuideInput } from "@/lib/guide";
import { NewsLauncher } from "@/components/novedades/news-dialog";
import { getNewsState } from "@/lib/novedades-server";
import { NEWS_STAFF_ROLES, newsView } from "@/lib/novedades";
import { coachOf } from "@/lib/coaches";
import { appThemeFor } from "@/lib/app-theme";
import { ThemeRoot } from "@/components/theme/theme-root";
import { getSex } from "@/lib/athlete";
import { RecoveryNotice } from "@/components/recovery-notice";
import { getRecoveryNotice } from "@/lib/recuperacion-server";
import { getPrefs } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n/locale";
import { LocaleProvider } from "@/lib/i18n/provider";
import { tr } from "@/lib/i18n/t";
import { payNowFor } from "@/lib/card-required";

export const dynamic = "force-dynamic";

const fmtDay = (iso: string, tz: string, locale: Locale) => { try { return new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long", timeZone: tz }); } catch { return null; } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const v = await getViewer();
  if (!v) redirect("/entrar?next=/app");
  if (!v.onboarded) redirect("/bienvenida");
  // Dentro de la app nativa no se muestra nada de los pagos web (native-pay.ts).
  const platform = await requestPlatform();
  const native = platform !== "web";
  // En la web solo hace falta si lo retiró, y ahí lo dice el servidor al enviar: no se consulta en cada página.
  const aiNeed = native ? await missingAiConsents(v) : [];
  const affP = isAffiliate(v);
  const [ent, xp, prog, unseen, tester, guide, newsState] = await Promise.all([getEntitlements(v), getXpTotal(v).catch(() => null), getActiveProgram(v).catch(() => null), getUnseenGifts(v).catch(() => ({ gifts: [], undelivered: false })), getMyTester(v).catch(() => null), getGuideState(v).catch(() => ({ seenVersion: null, tips: [], persisted: false })), getNewsState(v).catch(() => ({ seenId: null, seenAt: null, createdAt: null, persisted: false }))]);
  const affiliate = await affP;
  // #269: cuenta nueva desde el 23 de noviembre sin su tarjeta: su prueba empieza al dejarla, en el paso de la bienvenida.
  if (ent.cardStep === "card" && !native) redirect("/bienvenida");
  // Un regalo creado por la base (recompensa de referidos) todavía sin correo ni push: se manda después de responder.
  // Programa activo: solo con acceso a la app (sin acceso queda guardado y vuelve al renovar).
  const live = prog && ent.app ? prog : null;
  if (unseen.undelivered) after(() => deliverPendingGifts({ userId: v.id, limit: 5 }).then(() => {}));
  // Tester (0029): correo y push de la asignación, aviso de 3 días antes y agradecimiento al terminar, si faltan.
  if (tester?.pending) after(() => deliverTesterNotices({ userId: v.id, limit: 5 }).then(() => {}));
  // Un aviso grande a la vez: primero el regalo, la bienvenida de tester en la próxima visita.
  const testerWelcome = tester?.unseenId && !unseen.gifts.length ? tester.until : null;
  // Tarjeta guardada (0026): en demo, el estado de ejemplo. Revisión al abrir la app: si el cobro ya tocaba (o el aviso
  // del día 5, o hay que confirmar uno en curso), se hace después de responder. El cron diario es el respaldo.
  const cs = v.demo ? demoCardState((await cookies()).get("bb_demo_tarjeta")?.value) : null;
  const charge = native ? null : cs ? cs.charge : ent.charge ?? null;
  const cardStep = native ? "none" : cs ? cs.cardStep : ent.cardStep ?? "none";
  const trial = cs ? cs.trial : ent.trial;
  // En demo, los estados de ejemplo con el muro (?demo=fallo|vencida) también lo muestran.
  const locked = ent.locked || Boolean(cs?.locked);
  if (!v.demo && ent.charge && (ent.charge.due || ent.charge.remind || ent.charge.phase === "procesando")) after(() => runDueForUser(v.id).then(() => {}));
  // Guía de la app: cambia con el plan, la prueba y el programa activo (lib/guide.ts).
  const px = live?.c.program.experience ?? null;
  const liveCoach = live ? coachOf(px) : null;
  // Con Coach Platanita de coach (sus programas o una temporada con ella) la app entera se vuelve rosada.
  const theme = appThemeFor(px?.coach ?? null);
  // ¿Ya terminó algún entreno? Antes del primero no se abre nada solo (guía, recorridos): Hoy queda libre para empezar.
  const learn = v.demo ? null : await getLearnState(v).catch(() => null);
  const firstRun = learn !== null && learn.workouts === 0;
  const guideInput: GuideInput = {
    trained: !firstRun, native,
    name: v.name, plan: ent.plan, nutrition: ent.nutrition, cardStep,
    trial: trial ? { beta: Boolean(trial.beta), endsAt: trial.endsAt, daysLeft: trial.daysLeft } : null,
    charge: charge ? { kind: charge.kind, phase: charge.phase, plan: charge.plan, amount: charge.amount, chargeAt: charge.chargeAt } : null,
    program: live ? { slug: live.c.id, title: live.c.title, mode: px?.mode ?? null, welcome: px?.welcome ?? null, habits: px?.habits.map((h) => h.label) ?? [], hasTips: Boolean(px?.tips.length), week: live.run.week, weeks: live.run.weeks, ...(live.run.byDays ? { day: Math.min(live.run.days, live.run.effectiveDay + 1), days: live.run.days } : {}), coach: liveCoach && liveCoach.id !== "banana" ? liveCoach.name : null, cover: live.c.cover, icon: live.c.icon } : null,
  };
  // Novedades (0036): lo que cambió desde la última visita, según el plan. Espera su turno detrás de la guía y las celebraciones.
  const news = newsView({ nutrition: ent.nutrition, plan: ent.plan, program: Boolean(live), staff: NEWS_STAFF_ROLES.includes(v.role), native }, newsState);
  const banner0 = bannerFor({ betaLive: betaLive(), fromSubscription: ent.fromSubscription, cardStep, charge, trial: Boolean(trial) });
  // Antes del primer entreno, ningún aviso de tarjeta o prueba arriba de Hoy: lo primero que ve es su entreno, no un cobro.
  // (Los avisos de cobro en curso, rechazado o programado sí se muestran: hay algo que atender.)
  const banner = native ? null : firstRun && (banner0 === "beta-add" || banner0 === "beta" || banner0 === "trial") ? null : banner0;
  // 0066: residente de un condominio con tarjeta sin tarjeta todavía. Su aviso va antes de los de prueba (no de un cobro
  // en curso o rechazado). Antes del primer entreno, solo si ya se le terminó la prueba.
  const adminDb = v.demo ? null : adminClient();
  // Solo con el muro a la vista: el precio del primer mes que de verdad se le cobraría.
  const halfFirst = !native && locked && ent.status !== "past_due" && await firstMonthHalf(adminDb, v.id);
  const condoPending = !native && adminDb && !cs && banner !== "failed" && banner !== "processing" ? await pendingCardCondo(adminDb, v.id).catch(() => null) : null;
  const condoBanner = condoPending && (!firstRun || !condoPending.tryUntil) ? condoPending : null;
  // #280: del día 1 al 6 sin tarjeta, Hoy tiene su banner con los días que quedan; ahí no se repite el aviso de la prueba.
  const hoyAsk = !native && !cs && Boolean(hoyCardBanner(ent));
  // Prueba terminada sin plan ni cobro (desde el día 8): aviso de recuperación, solo si no hay otro aviso arriba.
  const recovery = !native && (!banner || banner === "none") && !cs && (await getRecoveryNotice(v, ent));
  // #287: idioma y unidades de la cuenta para toda la app (lo que no está traducido sigue en español).
  const prefs = await getPrefs();
  const t = tr(prefs.locale);
  return (
    <PlatformProvider value={platform}><LocaleProvider locale={prefs.locale} units={prefs.units}>
    <AiConsentProvider need={aiNeed}>
    <div data-theme={theme ?? undefined} className={theme ? "lg:pl-64 min-h-dvh bg-paper bg-[radial-gradient(110%_420px_at_50%_0%,var(--color-plat-soft),transparent)] bg-no-repeat" : "lg:pl-64"} style={live && !theme ? ({ "--program": COVER_ACCENT[live.c.cover] } as React.CSSProperties) : undefined}>
      <ThemeRoot theme={theme} />
      {/* Programa activo: la app toma su color en una franja arriba (y en la cinta y los hábitos). */}
      {live && <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-1 bg-[var(--program)]" />}
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-full focus:bg-ink focus:text-white focus:px-4 focus:py-2">{t("Saltar al contenido")}</a>
      {v.demo && <DemoBanner />}
      <AppNav sport={native && await getSeasonsView(v).then((s) => s.owned.size > 0 || modeLive(s.mode)).catch(() => false)} affiliate={affiliate} name={v.name} staff={STAFF.includes(v.role)} nutrition={ent.nutrition} program={live ? { slug: live.c.id, title: live.c.title, mode: live.c.program.experience?.mode ?? null } : null} coachName={liveCoach && liveCoach.id !== "banana" ? liveCoach.name : null} news={{ latestId: news.latestId, unseen: news.unseenIds.length > 0, persisted: newsState.persisted }} />
      {!native && <InstallBeacon />}
      <TzSync current={v.tz} />
      <ConnectionStatus />
      <UpdatePrompt version={deployId()} />
      {xp !== null && <LevelWatcher uid={v.id} idx={levelOf(xp).idx} sex={await getSex(v).catch(() => null)} />}
      <GiftCelebration gifts={unseen.gifts} demo={v.demo} />
      <TesterCelebration until={testerWelcome} renewal={tester?.renewal} demo={v.demo} />
      <GuideProvider input={guideInput} seenVersion={guide.seenVersion} tips={guide.tips} persisted={guide.persisted} locked={locked} busy={unseen.gifts.length > 0 || !!testerWelcome} demo={v.demo} tz={v.tz} firstRun={firstRun}>
      <NewsLauncher releases={news.releases} seenId={newsState.seenId} seenAt={newsState.seenAt} createdAt={newsState.createdAt} persisted={newsState.persisted} locked={locked} busy={unseen.gifts.length > 0 || !!testerWelcome} demo={v.demo} guideSeenVersion={guide.seenVersion} />
      <main id="contenido" tabIndex={-1} className="block text-[17px] leading-relaxed mx-auto max-w-5xl min-w-0 overflow-x-clip px-4 sm:px-8 outline-none pt-6 sm:pt-10 pb-[calc(8rem+env(safe-area-inset-bottom))] lg:pb-16">
        {live && <ProgramRibbon p={{ slug: live.c.id, title: translateContent(prefs.locale, live.c.title), mode: translateContent(prefs.locale, live.c.program.experience?.mode ?? "Programa activo"), cover: live.c.cover, icon: live.c.icon, at: live.run.today === "terminado" ? tr(prefs.locale)("tu certificado te espera") : live.run.byDays ? tr(prefs.locale)("día {day} de {days}", { day: Math.min(live.run.days, live.run.effectiveDay + 1), days: live.run.days }) : tr(prefs.locale)("semana {w} de {n}", { w: live.run.week, n: live.run.weeks }), avatar: liveCoach && liveCoach.id !== "banana" ? liveCoach.avatar : null }} />}
        {condoBanner ? <CondoCardBanner locale={prefs.locale} condo={condoBanner} tz={v.tz} />
          : banner === "beta-add" ? <AddCardBanner locale={prefs.locale} />
          : banner === "beta-scheduled" && charge ? <ScheduledBanner locale={prefs.locale} charge={charge} tz={v.tz} />
          : banner === "failed" && charge ? <FailedBanner locale={prefs.locale} charge={charge} tz={v.tz} />
          : banner === "processing" ? <ProcessingBanner locale={prefs.locale} />
          : banner === "beta" ? <BetaBanner locale={prefs.locale} />
          // #315: en "¿Entrenamos ahora?" nada antes del botón de empezar; la prueba se ve en Hoy y en Mi plan.
          : banner === "trial" && trial ? <HideOnPath path={FIRST_WORKOUT_PATH}><HideOnPath path={hoyAsk ? "/app" : ""}><TrialBanner locale={prefs.locale} daysLeft={trial.daysLeft} charge={charge && (charge.phase === "programado" || charge.phase === "cancelado") ? { amount: charge.amount, canceled: charge.phase === "cancelado" } : null} /></HideOnPath></HideOnPath>
          : recovery ? <RecoveryNotice account={v.id} />
          : null}
        <PlanGate native={native} store={!!ent.store} firstMonthHalf={halfFirst} locked={locked} pastDue={ent.status === "past_due"} noTrial={payNowFor(newsState.createdAt)} trialEndedOn={ent.locked && ent.trialEndsAt ? fmtDay(ent.trialEndsAt, v.tz, prefs.locale) : null} cardStep={cardStep} chargePhase={charge?.phase ?? null}>{children}</PlanGate>
      </main>
      </GuideProvider>
    </div>
    </AiConsentProvider>
    </LocaleProvider></PlatformProvider>
  );
}
