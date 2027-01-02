import { isNativeRequest } from "@/lib/platform-server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "@/components/icons";
import { getViewer } from "@/lib/supabase/server";
import { getSex } from "@/lib/athlete";
import { COACHES, seasonCoachId } from "@/lib/coaches";
import { getRunSocial, getRunningView } from "@/lib/running-server";
import { monthChallenge, runBadges } from "@/lib/run-badges";
import { BoardCard, ShoeCard } from "@/components/correr/run-social";
import { fmtDuration } from "@/lib/runs";
import { getPrefs } from "@/lib/i18n/server";
import { runLang } from "@/lib/i18n/run-lang";
import { mondayOf, type MatchedRun } from "@/lib/run-plan";
import { trainingPaces } from "@/lib/run-fitness";
import { RunTracker } from "@/components/correr/run-tracker";
import { paceBand, raceGuide, toGuide, type Guide } from "@/lib/run-guide";
import { WeeklyKm } from "@/components/correr/weekly-km";
import { BadgesCard, MonthChallengeCard, RunTools, BestsCard, IntakeNeeded, Locked, NextRunCard, OwnPlanCard, PlanWeekList, RaceCard, RunWeek } from "@/components/correr/run-hub";

export const metadata = { title: "Banana Run" };

/** Ejemplo para las vistas previas bloqueadas (no son datos de la persona). */
const SAMPLE_PACES = trainingPaces(42);
const SAMPLE_RUNS: MatchedRun[] = [
  { id: "a", date: "2026-11-10", dow: 1, kind: "intervalos", title: "Series", detail: "6 x 400 m a ritmo de series, con 90 s de trote", distM: 6800, steps: [{ kind: "trabajo", distM: 400, zone: "intervalo", label: "400 m" }], strides: false, key: true, status: "hecha" },
  { id: "b", date: "2026-11-12", dow: 3, kind: "facil", title: "Fácil", detail: "6 km suaves y 4 a 6 rectas de 20 s", distM: 6000, steps: [{ kind: "continuo", distM: 6000, zone: "facil", label: "Fácil" }], strides: true, key: false, status: "hoy" },
  { id: "c", date: "2026-11-14", dow: 5, kind: "larga", title: "Carrera larga", detail: "12 km a ritmo fácil", distM: 12000, steps: [{ kind: "continuo", distM: 12000, zone: "facil", label: "Carrera larga" }], strides: false, key: true, status: "pendiente" },
];

export default async function Correr({ searchParams }: { searchParams: Promise<{ modo?: string; sesion?: string }> }) {
  const { modo, sesion } = await searchParams;
  const v = await getViewer();
  const { locale, units } = await getPrefs();
  const L = runLang(locale, units), { t } = L;
  if (!v) redirect("/entrar?next=/app/correr");
  const [sex, r] = await Promise.all([getSex(v), getRunningView(v)]);
  const coach = COACHES[seasonCoachId("running", sex)];
  const social = await getRunSocial(v, r.runs);
  // El Modo deporte no se vende en la app: a quien no lo tiene no se le muestran los bloques cerrados.
  const native = await isNativeRequest();
  const seasonHref = r.season ? `/app/temporadas/${r.season.slug}` : "/app/temporadas";
  const thisMon = mondayOf(r.today);
  const runsThisWeek = r.runs.filter((x) => x.day >= thisMon).length;
  // Sesión guiada (Temporada Running): el día de la carrera (o con ?modo=carrera), el modo carrera con la tabla de
  // ritmos; otro día, la sesión del plan que toca hoy.
  let guide: Guide | null = null;
  if (r.owned && r.goal && r.check && (modo === "carrera" || r.goal.raceDate === r.today)) {
    const goalS = r.goal.goalS && r.check.status !== "muy_ambiciosa" ? r.goal.goalS : r.check.withPlan;
    guide = raceGuide(r.goal.name ?? "Tu carrera", paceBand(r.goal.distanceM, goalS, "pareja", null, L.unitM), goalS, L.unitM);
  } else if (r.owned && r.plan && r.next && (r.next.status === "hoy" || sesion === "proxima") && r.next.kind !== "carrera") guide = toGuide(r.next.title, r.next.steps, r.plan.paces);
  return (
    <div className="space-y-6 animate-rise">
      <RunTracker coachSrc={coach.hello} coachName={coach.name} guide={guide} />
      <RunWeek km={r.weekKm} goal={r.weekGoal} runs={runsThisWeek} dayStreak={r.dayStreak} weekStreak={r.weekStreak} L={L} />
      <RaceCard goal={r.goal} days={r.daysToRace} check={r.check} owned={r.owned} L={L} />
      <RunTools owned={r.owned} L={L} />

      {r.owned ? (
        r.goal?.ownPlan ? <OwnPlanCard goal={r.goal} runDays={r.intake?.running?.runDays ?? []} longDay={r.intake?.running?.longRunDay ?? null} L={L} />
        : r.plan ? (
          <>
            {r.adjusts.length > 0 && <section className="card space-y-1 border-l-4 border-[var(--run)] p-4" aria-label={t("Ajustes de tu plan")}>{r.adjusts.map((a) => <p key={a.kind} className="text-sm text-body">{L.text(a.message)}</p>)}</section>}
            <NextRunCard run={r.next} paces={r.plan.paces} plan={r.plan} L={L} />
            {r.thisWeek.length > 0 && <section className="card p-5" aria-labelledby="sem-plan"><h2 id="sem-plan" className="text-xl font-extrabold text-ink">{t("Tu semana del plan")}</h2><PlanWeekList runs={r.thisWeek} paces={r.plan.paces} compact L={L} /></section>}
            {!r.intake && r.season && <IntakeNeeded slug={r.season.slug} L={L} />}
          </>
        ) : null
      ) : native ? null : (
        <Locked title={t("Tu plan de carrera")} why={t("Semana a semana hasta tu carrera: fáciles, tempo, series y la larga, con tus ritmos. Se ajusta solo con lo que corres.")} href={seasonHref} L={L}>
          <PlanWeekList runs={SAMPLE_RUNS} paces={SAMPLE_PACES} compact L={L} />
        </Locked>
      )}

      {r.owned ? <BestsCard bests={r.bests} L={L} /> : native ? null : (
        <Locked title={t("Tus marcas y tus ritmos")} why={t("Tus mejores 1, 5, 10 y 21 km medidos con tus parciales, y tus ritmos de entrenamiento.")} href={seasonHref} L={L}>
          <dl className="grid grid-cols-2 gap-2">
            {[["Mejor 1 km", "4:41"], ["Mejor 5 km", "25:12"], ["Mejor 10 km", "52:40"], ["La más larga", `${L.dist(16200)} ${L.unit}`]].map(([a, b]) => <div key={a} className="rounded-2xl bg-paper p-3"><dt className="text-xs font-bold text-muted">{t(a)}</dt><dd className="text-2xl font-extrabold text-ink">{b}</dd></div>)}
          </dl>
        </Locked>
      )}

      <MonthChallengeCard c={monthChallenge(r.runs, r.today, L.unitM)} L={L} />
      <BadgesCard badges={runBadges(r.runs, r.today)} L={L} />
      <div className="grid gap-6 md:grid-cols-2"><ShoeCard shoe={social.shoe} /><BoardCard joined={social.joined} board={social.board} /></div>

      {r.runs.length > 0 && (
        <>
          <WeeklyKm weeks={r.weeks} />
          <section className="space-y-3" aria-labelledby="hist">
            <h2 id="hist" className="text-xl font-extrabold text-ink">{t("Tus carreras")}</h2>
            <ul className="card divide-y divide-line p-0">
              {r.runs.slice(0, 30).map((x) => (
                <li key={x.id}>
                  <Link href={`/app/correr/${x.id}`} className="flex items-center gap-3 px-5 py-3.5 transition-colors duration-150 hover:bg-paper/60">
                    <span className="min-w-0 flex-1"><span className="block font-bold text-ink tabular-nums">{L.dist(x.distanceM)} {L.unit}</span><span className="block text-sm text-muted">{L.date(x.day)}, {fmtDuration(x.movingS)}, {L.pace(x.paceSKm)}/{L.unit}</span></span>
                    <ArrowRight className="size-4 shrink-0 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
