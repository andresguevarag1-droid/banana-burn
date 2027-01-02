import { translateContent } from "@/lib/i18n/content";
import { isNativeRequest } from "@/lib/platform-server";
import { forNativeView } from "@/lib/native-pay";
import { AnnualUpsell } from "@/components/hoy/annual-upsell";
import { demoCardState } from "@/lib/trial-demo";
import { TrialCardNotice } from "@/components/trial-card-notice";
import { HoyCardBanner } from "@/components/card-banner";
import { hoyCardBanner } from "@/lib/card-ask";
import Link from "next/link";
import { FunnelTracker } from "@/components/analytics";
import { ArrowRight, BananaFlame, BananaTrophy, CaretRight, Monkey, Pause, Scales } from "@/components/icons";
import { getViewer } from "@/lib/supabase/server";
import { dashboard, firstSessionPlan, getAthlete, nextSessionPlan } from "@/lib/athlete";
import { getDaily, prefetchDaily, greetingAt } from "@/lib/daily";
import { getMeals, sumMeals } from "@/lib/meals";
import { foodLabel } from "@/lib/i18n/food-names";
import { foodDict } from "@/lib/i18n/food-names-server";
import { getEntitlements } from "@/lib/entitlements";
import { activateHref, canActivatePlan } from "@/lib/first-workout-offer";
import { trialCardNotice } from "@/lib/trial-card-notice";
import { hoyTip } from "@/lib/plan-access";
import { EX, homeFirstAt, isTrainingDay, offersHomeFirst, prescribe, type SlotCfg } from "@/lib/engine";
import { getHistory } from "@/lib/history";
import { WorkoutHero, lastTimeLineEn } from "@/components/hoy/workout-hero";
import type { Viewer } from "@/lib/supabase/server";
import { getVoice } from "@/lib/voice-server";
import { lastTimeLine, type Voice } from "@/lib/voice";
import { ProgramHero } from "@/components/programas/program-hero";
import { ProgramHabits } from "@/components/programas/program-habits";
import { getProgramChecks, getProgramStates, loadProgram } from "@/lib/programs-server";
import { habitsToday, withoutRings } from "@/lib/programs";
import { TodayPanel } from "@/components/hoy/today-panel";
import { coachOf } from "@/lib/coaches";
import { CoachPic } from "@/components/coach-pic";
import { hoyFood } from "@/lib/hoy-food";
import { localHour } from "@/lib/recipes";
import { WeekCard } from "@/components/hoy/week-card";
import { LevelHoy } from "@/components/hoy/level-hoy";
import { PromptQueue } from "@/components/hoy/prompt-queue";
import { WeighIn } from "@/components/weigh-in";
import { ExpressCard } from "@/components/express-chips";
import { NotificationBell } from "@/components/notifications/bell";
import { InstallCard } from "@/components/install/install-card";
import { PushWhenReady } from "@/components/install/push-when-ready";
import { AnnouncementBanner } from "@/components/admin/announcement-banner";
import { Glp1Card } from "@/components/glp1-card";
import { ChallengesFolded } from "@/components/hoy/challenges-folded";
import { getMyChallenges } from "@/lib/challenges-server";
import { getXpSummary } from "@/lib/xp-server";
import { toView } from "@/lib/challenge-view";
import { TesterCard } from "@/components/testers/tester-card";
import { getMyTester } from "@/lib/testers-server";
import { SeasonHoy } from "@/components/temporadas/season-hoy";
import { RunHoy } from "@/components/correr/run-hoy";
import { COACHES } from "@/lib/coaches";
import { getLearnState } from "@/lib/primeros-pasos-server";
import { FirstSteps } from "@/components/primeros-pasos/first-steps";
import { HowToButton, PageTour } from "@/components/primeros-pasos/page-tour";
import { TOUR_KEYS } from "@/lib/primeros-pasos";
import { WeekRecap } from "@/components/primeros-pasos/week-recap";
import { LoMejor } from "@/components/primeros-pasos/lo-mejor";
import { weekRecapFor } from "@/lib/week-recap-server";
import { FIRST_DAY_CARD_MIN_DAY, isFirstDay, isSecondDay } from "@/lib/hoy-first";
import { isStaff } from "@/lib/admin-perms";
import { CoachPrompt } from "@/components/coach-prompt";
import { inCoachPromptWindow, showHoyCoachPrompt } from "@/lib/coach-prompt";
import { ResumeWorkout } from "@/components/hoy/resume-workout";
import { loadDrafts } from "@/lib/entreno-en-curso-server";
import { ReminderPrompt } from "@/components/hoy/reminder-prompt";
import { getNotificationPrefs } from "@/app/actions/notifications";
import { DEFAULT_PREFS } from "@/lib/notify";
import { registrationDay, weekCount, weekMonday, weeklyGoal, weeklyStreak } from "@/lib/meta-semanal";
import { getPrefs } from "@/lib/i18n/server";
import { tr } from "@/lib/i18n/t";
import { dayName } from "@/lib/i18n/names";
import { kgToLb } from "@/lib/i18n/format";
import { DEFAULT_LOCALE, type Locale, type Units } from "@/lib/i18n/locale";

export async function generateMetadata() {
  return { title: tr((await getPrefs()).locale)("Hoy") };
}

const nf = (n: number, d = 1) => n.toLocaleString("es-419", { minimumFractionDigits: d, maximumFractionDigits: d });

export default async function Hoy({ searchParams }: { searchParams: Promise<{ tester?: string; primera?: string; demo?: string }> }) {
  const v = (await getViewer())!;
  prefetchDaily(v); // el registro del día se lee en paralelo con el atleta (getDaily lo reutiliza)
  const sp = await searchParams;
  // Demo: ?tester=demo (recién asignado), activo, pronto o fin muestran la experiencia de tester de ejemplo.
  const demoTester = v.demo ? sp.tester ?? null : null;
  // Lo independiente va en paralelo; solo el registro del día espera al atleta y los retos esperan al registro.
  const native = await isNativeRequest();
  const [a, meals, ent, xs, tester, voice, learnState, prefs, { locale, units }] = await Promise.all([getAthlete(v), getMeals(v), getEntitlements(v).then((e) => (native ? forNativeView(e) : e)), getXpSummary(v), getMyTester(v, demoTester).catch(() => null), getVoice(v), getLearnState(v), getNotificationPrefs().catch(() => null), getPrefs()]);
  // Idioma de Hoy (#299): el español es el texto fuente; tx lo traduce con src/lib/i18n/en/today.ts.
  const tx = tr(locale);
  const noticeDemo = !native && v.demo && sp.demo ? demoCardState(sp.demo) : null;
  const noticeEnt = noticeDemo ? { ...ent, ...noticeDemo, access: "trial" as const } : ent;
  const d = dashboard(a);
  const [g, drafts] = await Promise.all([getDaily(v, a.startWeight, a.currentWeight), loadDrafts(v)]);
  const eaten = sumMeals(meals.today);
  const px = d.program?.meta.experience ?? null;
  const [ch, checks, paused] = await Promise.all([
    getMyChallenges(v, { workout: g.trainedToday, steps: g.log.steps, water: g.log.water, protein: g.log.protein + eaten.protein, proteinGoal: d.t.protein }),
    px ? getProgramChecks(v, d.today.iso) : Promise.resolve([] as string[]),
    // Sin programa activo: el que dejó en pausa, para recordárselo (antes Hoy no decía nada y volvía la rutina normal).
    d.program ? Promise.resolve(null) : pausedProgram(v),
  ]);
  // Programa con experiencia (0027): sus hábitos del día y una línea de comida que cambia cada día.
  const habits = px && d.program ? habitsToday(px, { ...g.log, protein: g.log.protein + eaten.protein }, { checks, proteinTarget: ent.nutrition ? d.t.protein : null, trainedToday: g.trainedToday || d.program.run.today === "hecho", sessionDay: d.program.run.today === "entreno" }) : null;
  const programHabits = habits ? withoutRings(habits) : null;
  const food = px?.food.length ? px.food[d.program!.run.effectiveDay % px.food.length] : null;
  const { plan, t } = d;
  // Con un programa de Coach Platanita, ella firma la tarjeta del coach (y el resto de Hoy).
  const coach = coachOf(px);
  // Comida de hoy: lo que comió por tiempo de comida y la recomendación para el siguiente (solo con nutrición).
  const meal = ent.nutrition ? hoyFood({ meals: meals.today.map((m) => ({ ...m, name: foodLabel(m.name, foodDict(locale), tx) })), hour: localHour(new Date(), v.tz), todayIso: d.today.iso, eaten: { kcal: eaten.kcal + g.log.kcal, protein: eaten.protein + g.log.protein }, target: { kcal: t.kcal, protein: t.protein } }) : null;
  const training = isTrainingDay(plan);
  // Primera vez (nunca ha entrenado): Hoy lo lleva directo a su primer entreno, también en un día de descanso (se adelanta
  // la primera sesión del calendario). Antes, quien se registraba un domingo veía "Descanso" y no tenía nada que empezar.
  // El primer entreno es corto (10 a 15 min, 3 o 4 ejercicios básicos): el mismo que arma /app/entreno.
  // Demo: ?primera=1 muestra este estado.
  // El equipo (coach, soporte, admin) ve Hoy completo aunque su cuenta no tenga entrenos: es la cuenta con la que revisa la app.
  const first = !(isStaff(v.role) && !v.demo) && isFirstDay({ program: !!d.program, demo: v.demo, primera: sp.primera, workouts: learnState.workouts, trainedToday: g.trainedToday });
  const firstPlan = first ? firstSessionPlan(d, 0) : null;
  // Segundo entreno (#286): desde el día siguiente al primero, la misma tarjeta como "Tu segundo entreno". En un día de
  // descanso, la próxima sesión (la misma que adelanta /app/entreno).
  const second = isSecondDay({ program: !!d.program, workouts: learnState.workouts, trainedToday: g.trainedToday });
  const secondPlan = second && !isTrainingDay(plan) ? nextSessionPlan(d) : null;
  // Con gym, el primer entreno también en casa y sin equipo; si el registro terminó de noche, esa opción va primero.
  const homePlan = firstPlan && offersHomeFirst(a.equipment) ? firstSessionPlan(d, 0, true) : null;
  const home = homePlan ? { mins: homePlan.mins ?? 12, first: homeFirstAt(a.registeredAt ? localHour(new Date(a.registeredAt), v.tz) : v.demo ? localHour(new Date(), v.tz) : null) } : undefined;
  const dateLabel = d.today.date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  const mins = (firstPlan ?? secondPlan ?? plan).mins ?? (training || firstPlan || secondPlan ? 55 : 0);
  // "La última vez hiciste...": el primer ejercicio con peso de hoy que ya tiene historial, con la indicación del motor.
  const lastTime = training && !first && !g.trainedToday ? await lastTimeFor(v, voice, (plan.program?.exercises ?? plan.exercises) as { id: string; name: string; cfg: SlotCfg }[], d.deload, locale, units) : null;
  const header = (
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-muted first-letter:uppercase">{dateLabel}</p>
        <h1 className="text-[28px] sm:text-4xl font-extrabold tracking-tight text-ink leading-tight">{tx(greetingAt(v.tz))}{a.name.trim() ? `, ${a.name.trim().split(/\s+/)[0]}` : ""}</h1>
        {!first && <HowToButton tour="hoy" className="-ml-1" />}
      </div>
      <div className="shrink-0 flex items-center gap-2">
        <NotificationBell className="lg:hidden" />
        <Link href="/app/progreso#logros" className={`pressable flex items-center gap-1.5 h-12 rounded-2xl border px-3 ${g.streak.todayDone ? "bg-banana border-banana hover:brightness-95" : "bg-white border-line hover:border-ink/25"}`} aria-label={tx(g.streak.todayDone ? "Racha de {n} días" : "Racha de {n} días, aún sin registrar hoy", { n: g.streak.days })}>
          <BananaFlame weight={g.streak.todayDone ? "fill" : "duotone"} className={`size-6 ${g.streak.todayDone ? "text-ink" : "text-banana-ink"}`} />
          <span className="text-lg font-extrabold text-ink tabular-nums leading-none">{g.streak.days}</span>
        </Link>
        <Link href="/app/perfil" className="pressable lg:hidden grid place-items-center size-12 rounded-2xl bg-banana text-lg font-extrabold text-ink hover:brightness-95" aria-label={tx("Mi perfil")}>{a.name[0]?.toUpperCase()}</Link>
      </div>
    </header>
  );
  // Semana inteligente (19 dic 2026): en un día de descanso, recomendaciones con sus números y la opción de adelantar la
  // próxima sesión diciendo qué día queda libre. Con un programa manda el programa.
  const sw = d.smart;
  const adv = sw?.advance ? nextSessionPlan(d) : null;
  const rest = !d.program && !training && !firstPlan && !secondPlan ? {
    earned: sw?.kind[d.today.dow] === "ganado" || (!!sw && sw.total > 0 && sw.done >= sw.total),
    done: sw?.done ?? 0, total: sw?.total ?? 0,
    advance: adv && sw?.advance ? { name: adv.name, mins: adv.mins ?? 45, freedDay: sw.advance.freedDow == null ? null : dayName(sw.advance.freedDow, locale) } : null,
    steps: { now: g.log.steps ?? 0, goal: t.steps },
    stretch: isTrainingDay(d.yesterday) ? [...new Set(d.yesterday.exercises.map((e) => e.muscle))].slice(0, 3) : [],
    protein: ent.nutrition ? t.protein : null,
    tomorrow: isTrainingDay(d.tomorrow) ? d.tomorrow.name : null,
  } : undefined;
  const hero = <div data-tour="hoy-entreno"><WorkoutHero rest={rest} catchUp={!!sw?.catchUp && !first && !second} first={first} second={second ? { streak: g.streak.days } : null} home={home} plan={firstPlan ?? secondPlan ?? plan} voice={voice} mins={mins} trainedToday={g.trainedToday} deload={d.deload} dayName={dayName(d.today.dow, locale)} yesterday={d.yesterday} tomorrow={d.tomorrow} lastTime={lastTime} locale={locale}
    readiness={{ initial: g.log.energy ?? 0, dateKey: d.today.iso, demo: v.demo, she: a.sex === "f", suggestSoft: d.glp1?.phase === "inyeccion" || d.glp1?.phase === "post" }} /></div>;
  // Primer día (sin ningún entreno guardado): solo el saludo y el primer entreno, sin tours, avisos ni tarjetas que lo
  // distraigan. El aviso de tarjeta sí sale si faltan 2 días o menos para el cobro. Desde el primer entreno, Hoy completo.
  if (first) return (
    <div className="space-y-5 animate-enter">
      <FunnelTracker view="hoy_view" props={{ first, trained_today: g.trainedToday }} />
      {header}
      <ResumeWorkout drafts={drafts} />
      {hero}
      <HoyCardBanner ent={noticeEnt} locale={locale} />
      <TrialCardNotice ent={noticeEnt} tz={v.tz} screen="hoy" minDay={FIRST_DAY_CARD_MIN_DAY} locale={locale} />
      <div id="hoy-continuar" className="scroll-mt-24" />
    </div>
  );
  const kgLost = a.startWeight - a.currentWeight;
  // Peso guardado en kg; con units=imperial se muestra en lb.
  const w = (kg: number) => (units === "imperial" ? kgToLb(kg) : kg);
  const lb = units === "imperial";
  // Meta semanal (#288): los días de la bienvenida (máximo 3 en la prueba), de lunes a domingo en su zona horaria.
  const regDay = registrationDay(a.createdAt, v.tz);
  const monday = weekMonday(d.today.iso);
  const goalOf = (mon: string) => weeklyGoal({ trainDays: a.trainDays, regDay, monday: mon });
  // Primeros pasos: lo acompaña Coach Platanita si el perfil es de mujer o el programa es suyo; si no, Coach Banana.
  const guideCoach = coach.id !== "banana" ? coach : a.sex === "f" ? COACHES.platanita : null;
  const recap = await weekRecapFor(v, d.today, a.trainDays, (plan.program?.exercises ?? plan.exercises) as { id: string; name: string; cfg: SlotCfg }[]).catch(() => null);
  // Demo: ?primera=2 muestra la burbuja del coach del día siguiente.
  const coachPrompt = v.demo ? sp.primera === "2" : showHoyCoachPrompt({ workouts: learnState.workouts, trainedToday: g.trainedToday, coachMessages: learnState.coachMessages, registeredAt: a.createdAt, now: new Date(), demo: false });
  const tourSteps = [
    { target: "hoy-entreno", title: tx("Este es tu entrenamiento de hoy"), body: tx("Toca Empezar y la app te guía ejercicio por ejercicio: qué hacer, cuántas veces y cuándo descansar.") },
    { target: "hoy-pasos", title: tx("Tus primeros pasos"), body: tx("Esta lista te enseña el resto de la app, un paso a la vez.") },
    { target: "hoy-coach", title: tx("{coach}, tu entrenador 24/7", { coach: guideCoach?.name ?? "Coach Banana" }), body: tx("Pregúntale lo que quieras de tu entreno. Te responde con tu plan en mente.") },
  ];

  return (
    <div className="space-y-5 animate-enter">
      <FunnelTracker view="hoy_view" props={{ first, trained_today: g.trainedToday }} />
      {header}
      {/* Salió sin terminar (WhatsApp, sin batería, otro navegador): lo primero es seguir donde quedó. */}
      <ResumeWorkout drafts={drafts} />

      <PageTour tour="hoy" steps={tourSteps} serverKeys={learnState.keys} />
      {drafts.length > 0 && learnState.keys.includes(TOUR_KEYS.hoy) && <PageTour tour="seguir" serverKeys={learnState.keys} steps={[
        { target: "hoy-seguir", title: tx("Tu entreno te espera"), body: tx("Si sales sin terminar, aquí lo encuentras tal como lo dejaste. También puedes guardar solo lo que hiciste.") },
      ]} />}
      {rest && learnState.keys.includes(TOUR_KEYS.hoy) && <PageTour tour="descanso" serverKeys={learnState.keys} steps={[
        { target: "hoy-para-hoy", title: tx("Tu día de descanso"), body: tx("Coach Banana te dice qué hacer hoy para recuperarte, con tus pasos y lo que entrenaste ayer.") },
        ...(rest.advance ? [{ target: "hoy-adelantar", title: tx("¿Con ganas de entrenar?"), body: tx("Puedes adelantar tu próxima sesión: tu semana se corre un día y te dice qué día te queda libre.") }] : []),
      ]} />}

      {/* 1. Lo que toca hoy, con el botón grande para empezar. Con un programa activo, su sesión. */}
      {d.program ? <div data-tour="hoy-entreno"><ProgramHero locale={locale} p={d.program} she={a.sex === "f"} trainedToday={g.trainedToday} energy={g.log.energy ?? 0} dateKey={d.today.iso} demo={v.demo} mins={mins} voice={voice} lastTime={lastTime} /></div>
        : hero}

      {/* 2. Tu semana (#316): una sola tarjeta con la meta de #288, la racha semanal, los días y el nivel. La racha diaria,
          solo en el saludo. */}
      <div data-tour="hoy-semana"><WeekCard s={xs} goal={{ count: weekCount(g.trainedDays, d.today.iso), goal: goalOf(monday), monday, weekStreak: weeklyStreak(g.trainedDays, d.today.iso, goalOf, regDay) }} week={g.week} sched={d.sched} todayIso={d.today.iso} training={training} weighed={g.weighedToday} nutrition={ent.nutrition} locale={locale} /></div>

      {/* 2b. Tu nivel (14 dic): cuánto falta para el siguiente y cómo subir hoy, con un botón por acción. */}
      <div data-tour="hoy-nivel"><LevelHoy s={xs} training={training} nutrition={ent.nutrition} sex={a.sex} locale={locale} /></div>

      {/* 3. Un solo aviso a la vez, por prioridad (el primero que aplique). */}
      {/* Días 1 a 6 sin tarjeta (#280): el banner con los días que quedan; el día 7, el aviso grande. */}
      <HoyCardBanner ent={noticeEnt} locale={locale} />
      <TrialCardNotice ent={noticeEnt} tz={v.tz} screen="hoy" minDay={FIRST_DAY_CARD_MIN_DAY} locale={locale} />
      {/* Desde el primer entreno (#199): activar el plan sin esperar al final de la prueba. Si sale un aviso de tarjeta, ese manda. */}
      {canActivatePlan(noticeEnt) && !hoyCardBanner(noticeEnt) && !trialCardNotice(noticeEnt) && (
        <Link href={activateHref()} data-cta="hoy-activar-plan" className="card flex items-center gap-3 p-4">
          <span className="min-w-0 flex-1"><span className="block font-extrabold text-ink">{tx("Activar mi plan")}</span><span className="block text-sm text-muted">{tx("Sigue sin cortes al terminar tu prueba. Cancela cuando quieras.")}</span></span>
          <ArrowRight weight="bold" className="size-5 shrink-0 text-ink" />
        </Link>
      )}
      <div id="hoy-continuar" className="scroll-mt-24" />
      <PromptQueue locale={locale}>
        {/* El coach se presenta (#198): el día después del primer entreno, si hoy no entrena, primero en la fila. */}
        {coachPrompt && <CoachPrompt where="hoy" home={a.equipment === "casa" || a.equipment === "ninguno"} coach={coach.id === "banana" ? null : coach} />}
        {/* #255: la hora del recordatorio, desde el primer entreno guardado y solo si sigue en la hora por defecto. */}
        {(learnState.workouts > 0 || g.trainedToday) && prefs?.prefs.reminder_time === DEFAULT_PREFS.reminder_time && <ReminderPrompt />}
        {paused && (
          <Link href={`/app/retos/${paused.slug}`} className="card flex items-center gap-3 p-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-cream text-ink"><Pause weight="duotone" className="size-5" /></span>
            <span className="min-w-0 flex-1"><span className="block font-extrabold text-ink">{tx("{title} está en pausa", { title: translateContent(locale, paused.title) })}</span><span className="block text-sm text-muted">{tx("{at}. Mientras tanto entrenas tu rutina normal; reanúdalo cuando quieras.", { at: tx(paused.at.tpl, paused.at.vars) })}</span></span>
            <CaretRight weight="bold" className="size-5 shrink-0 text-faint" />
          </Link>
        )}
        {tester && tester.phase !== "ninguno" && <TesterCard phase={tester.phase} until={tester.until} daysLeft={tester.daysLeft} used={tester.used} tz={v.tz} />}
        <FirstSteps server={{ keys: learnState.keys, workouts: learnState.workouts, weights: learnState.weights, meals: ent.nutrition ? learnState.meals : null, coachMessages: learnState.coachMessages, push: learnState.push }} coach={{ name: guideCoach?.name ?? "Coach Banana", avatar: guideCoach?.avatar ?? null }} />
        {recap && <WeekRecap r={recap} />}
        {ent.annualUpsell && ent.plan !== "free" && <AnnualUpsell plan={ent.plan} userId={v.id} />}
        <AnnouncementBanner locale={locale} />
        <LoMejor serverKeys={learnState.keys} />
        <PushWhenReady trained={g.trainedToday || g.streak.days > 0 || !!lastTime} />
        {/* Antes del primer entreno, nada que lo saque de la app: instalar obliga a abrirla en otro navegador. */}
        {(learnState.workouts > 0 || g.trainedToday) && <InstallCard />}
        {/* Temporada deportiva: cuenta regresiva, activar, su semana y la opinión de la última sesión. */}
        <SeasonHoy v={v} />
        <RunHoy v={v} locale={locale} units={units} />
      </PromptQueue>

      {/* Números de hoy: calorías y macros (solo con nutrición; en Entreno, la invitación a sumarla), más agua, pasos y sueño.
          El exprés acompaña al lado en escritorio (fijo mientras bajas). */}
      <div className="grid items-start gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <div id="registro" className="scroll-mt-6" data-tour="hoy-numeros"><TodayPanel initial={g.log} nutrition={ent.nutrition ? { base: eaten, target: { kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat }, mode: d.mode, meal: meal!, coach: coach.id === "banana" ? null : { name: coach.name, avatar: coach.avatar } } : null} habits={{ steps: t.steps, sleep: t.sleep, water: d.glp1 ? Math.round(d.glp1.waterL * 4) : 8 }} dateKey={d.today.iso} demo={v.demo} /></div>
        {!g.trainedToday && <div className="lg:sticky lg:top-6"><ExpressCard program={!!d.program && d.program.run.today !== "terminado"} compact coach={coach.id === "banana" ? null : coach} locale={locale} /></div>}
      </div>
      {/* Pasos, agua y sueño ya están en los anillos de TodayPanel: la lista del programa no los repite (#316). */}
      {px && programHabits && d.program && d.program.run.today !== "terminado" && (programHabits.length > 0 || food) && <ProgramHabits mode={px.mode} icon={d.program.icon} habits={programHabits} food={food} nutrition={ent.nutrition} />}

      {/* Retos: una línea por reto, se abre al tocarla (#316). */}
      <section aria-labelledby="hoy-retos">
        <div className="flex items-baseline justify-between mb-3"><h3 id="hoy-retos" className="text-lg font-extrabold text-ink">{tx("Tus retos")}</h3><Link href="/app/retos" className="tap inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">{tx(ch.active.length ? "Tienda de retos" : "Explorar retos")} <ArrowRight weight="bold" className="size-3.5" /></Link></div>
        {ch.active.length ? (
          <ChallengesFolded list={ch.active.slice(0, 2).map(toView)} locale={locale} />
        ) : (
          <Link href="/app/retos" className="card p-4 flex items-center gap-3"><span className="grid place-items-center size-12 shrink-0 rounded-xl bg-banana-soft text-banana-ink"><BananaTrophy className="size-7" /></span><span className="flex-1"><span className="block font-extrabold text-ink">{tx("Elige tu próximo reto")}</span><span className="block text-sm text-muted">{tx("Retos gratis y Premium de 7 a 42 días, con plan diario, hitos y medalla al final.")}</span></span><CaretRight weight="bold" className="size-5 text-faint" /></Link>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        {/* Peso y meta */}
        <section id="peso" className="card p-5 flex flex-col scroll-mt-6" aria-label={tx("Peso y meta")}>
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-bold text-ink"><span className="grid place-items-center size-8 rounded-lg bg-banana-soft text-banana-ink"><Scales weight="duotone" className="size-5" /></span>{tx(g.weighedToday ? "Peso de hoy" : "¿Ya te pesaste?")}</p>
            <Link href="/app/progreso" className="tap inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">{tx("Ver curva")} <ArrowRight weight="bold" className="size-3.5" /></Link>
          </div>
          <p className="mt-1 text-xs text-muted">{tx("Al despertar, después del baño, antes de comer.")}</p>
          <div className="mt-3"><WeighIn last={a.currentWeight} /></div>
          <div className="mt-4 pt-4 border-t border-line grid grid-cols-3 text-center">
            <div><p className="text-lg font-extrabold tabular-nums text-ink">{kgLost >= 0.05 ? `−${nf(w(kgLost))}` : kgLost <= -0.05 ? `+${nf(w(-kgLost))}` : nf(0)}</p><p className="text-[11px] font-semibold text-muted">{tx(kgLost <= -0.05 ? (lb ? "lb desde el inicio" : "kg desde el inicio") : lb ? "lb perdidas" : "kg perdidos")}</p></div>
            <div><p className="text-lg font-extrabold text-ink tabular-nums">{nf(w(d.toGo))}</p><p className="text-[11px] font-semibold text-muted">{tx(lb ? "lb a la meta" : "kg a la meta")}</p></div>
            <div><p className="text-lg font-extrabold text-ink tabular-nums">{d.goalPassed ? "0" : d.daysLeft}</p><p className="text-[11px] font-semibold text-muted">{tx(d.goalPassed ? "fecha meta vencida" : d.daysLeft === 1 ? "día" : "días")}</p></div>
          </div>
        </section>
      {/* Coach */}
        <Link href="/app/coach" data-tour="hoy-coach" className="card p-4 flex gap-3 items-center self-start">
        {coach.id === "banana" ? <span className="grid place-items-center size-12 shrink-0 rounded-2xl bg-ink text-banana"><Monkey className="size-7" /></span>
          : <CoachPic src={coach.avatar} size={48} className="size-12 shrink-0 rounded-2xl object-cover" />}
        <div className="flex-1 min-w-0"><p className="text-xs font-bold text-muted">{coach.name}</p><p className="text-[15px] text-ink leading-snug">{tx(d.program && training && !g.trainedToday ? "Pregúntame antes de empezar: cómo se hace un ejercicio, qué hacer si algo te molesta o qué comer después." : hoyTip({ dow: d.today.dow, training, proteinLeft: t.protein - g.log.protein - eaten.protein, trained: g.trainedToday, nutrition: ent.nutrition }, tx))}</p></div>
        <CaretRight weight="bold" className="size-5 text-faint shrink-0" />
      </Link>
      </div>

      {d.glp1 && <Glp1Card g={d.glp1} nausea0={g.log.nausea ?? 0} demo={v.demo} />}

    </div>
  );
}

/** Programa en pausa (el más reciente) con el punto en que quedó: "Vas en el día 10 de 30". */
async function pausedProgram(v: Viewer): Promise<{ slug: string; title: string; at: { tpl: string; vars: Record<string, number> } } | null> {
  try {
    const st = (await getProgramStates(v)).find((s) => s.status === "pausado");
    const p = st ? await loadProgram(v, st) : null;
    if (!p) return null;
    return { slug: p.c.id, title: p.c.title, at: p.run.byDays ? { tpl: "Quedaste en el día {n} de {total}", vars: { n: Math.min(p.run.days, p.run.effectiveDay + 1), total: p.run.days } } : { tpl: "Quedaste en la semana {n} de {total}", vars: { n: p.run.week, total: p.run.weeks } } };
  } catch { return null; }
}

/** Lo que hizo la última vez en el primer ejercicio con peso de hoy y lo que toca ahora (mismos números que el reproductor). */
async function lastTimeFor(v: Viewer, voice: Voice, exs: { id: string; name: string; cfg: SlotCfg }[], deload: boolean, locale: Locale, units: Units): Promise<string | null> {
  const weighted = exs.filter((e) => (EX[e.id as keyof typeof EX]?.inc ?? 0) > 0).slice(0, 4);
  if (!weighted.length) return null;
  try {
    const hist = await getHistory(v, weighted.map((e) => e.id));
    for (const e of weighted) {
      const h = hist[e.id];
      const last = h?.at(-1);
      if (!last?.length) continue;
      const top = last.reduce((a, b) => ((b.kg ?? 0) > (a.kg ?? 0) || ((b.kg ?? 0) === (a.kg ?? 0) && b.reps > a.reps) ? b : a));
      if (!top.kg) continue;
      const rx = prescribe(e.id, e.cfg, h, { deload });
      return (locale === DEFAULT_LOCALE ? lastTimeLine : lastTimeLineEn(units))(voice, { name: e.name, lastKg: top.kg, lastReps: top.reps, kg: rx.kg, reps: rx.reps[0] ?? e.cfg.lo, type: rx.type });
    }
  } catch { /* sin historial: sin la línea */ }
  return null;
}
