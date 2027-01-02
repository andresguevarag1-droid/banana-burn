import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ArrowRight } from "@/components/icons";
import { getViewer } from "@/lib/supabase/server";
import { getRunningView } from "@/lib/running-server";
import { PHASE_HINT, PHASE_LABEL, matchRuns, mondayOf, type PlanWeek } from "@/lib/run-plan";
import { getPrefs, getT } from "@/lib/i18n/server";
import { DEFAULT_LOCALE } from "@/lib/i18n/locale";
import { rich } from "@/lib/i18n/rich";
import { runLang } from "@/lib/i18n/run-lang";
import { Locked, OwnPlanCard, PacesCard, PlanWeekList, RaceCard } from "@/components/correr/run-hub";

export const generateMetadata = async () => ({ title: (await getT())("Mi plan de carrera") });

const PHASES = ["base", "construccion", "pico", "afinar", "carrera", "recuperar"] as const;

export default async function Plan() {
  const v = await getViewer();
  if (!v) redirect("/entrar?next=/app/correr/plan");
  const r = await getRunningView(v);
  const { locale, units } = await getPrefs();
  const L = runLang(locale, units), { t } = L;
  const seasonHref = r.season ? `/app/temporadas/${r.season.slug}` : "/app/temporadas";
  const back = <Link href="/app/correr" className="tap inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />Banana Run</Link>;

  if (!r.owned) {
    return (
      <div className="space-y-5 animate-rise">
        {back}
        <header className="space-y-1"><h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("Tu plan de carrera")}</h1><p className="text-body">{t("Incluido en la Temporada Running.")}</p></header>
        <Locked title={t("Semana a semana hasta tu carrera")} why={t("Base, construcción, pico y afinar, con tus ritmos de fácil, tempo y series. Tu fuerza de la temporada se acomoda alrededor de tus días de carrera.")} href={seasonHref} L={L}>
          <ol className="grid grid-cols-3 gap-2 text-center sm:grid-cols-6">{PHASES.map((p) => <li key={p} className="rounded-2xl bg-paper p-3 text-sm font-bold text-ink">{L.text(PHASE_LABEL[p])}</li>)}</ol>
        </Locked>
      </div>
    );
  }
  if (!r.goal) {
    return (
      <div className="space-y-5 animate-rise">
        {back}
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("Tu plan de carrera")}</h1>
        <RaceCard goal={null} days={null} check={null} owned L={L} />
      </div>
    );
  }
  if (r.goal.ownPlan || !r.plan) {
    return (
      <div className="space-y-5 animate-rise">
        {back}
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("Tu plan de carrera")}</h1>
        <RaceCard goal={r.goal} days={r.daysToRace} check={r.check} owned L={L} />
        {r.goal.ownPlan ? <OwnPlanCard goal={r.goal} runDays={r.intake?.running?.runDays ?? []} longDay={r.intake?.running?.longRunDay ?? null} L={L} /> : <p className="card p-5 text-body">{rich(t("Tu carrera ya pasó. {link} y armamos un plan nuevo."), { link: <Link href="/app/correr/objetivo" className="font-bold text-ink underline underline-offset-4">{t("Elige la próxima")}</Link> })}</p>}
      </div>
    );
  }
  const thisMon = mondayOf(r.today);
  const done = r.runs.map((x) => ({ id: x.id, day: x.day, distanceM: x.distanceM, movingS: x.movingS }));
  const weeks = r.plan.weeks;
  const total = weeks.length - 1;
  const max = Math.max(...weeks.map((w) => w.km), 1);
  const Week = ({ w }: { w: PlanWeek }) => <PlanWeekList runs={matchRuns(w.runs, done, r.today)} paces={r.plan!.paces} L={L} />;
  return (
    <div className="space-y-5 animate-rise">
      {back}
      <header className="space-y-1"><h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("Tu plan de carrera")}</h1><p className="text-body">{total === 1 && locale !== DEFAULT_LOCALE ? t("1 semana hasta tu carrera y una de recuperación. Se ajusta con lo que corres.") : t("{n} semanas hasta tu carrera y una de recuperación. Se ajusta con lo que corres.", { n: total })}</p></header>
      <RaceCard goal={r.goal} days={r.daysToRace} check={r.check} owned L={L} />
      {r.adjusts.length > 0 && <section className="card space-y-1 border-l-4 border-[var(--run)] p-4" aria-label={t("Ajustes de tu plan")}>{r.adjusts.map((a) => <p key={a.kind} className="text-sm text-body">{L.text(a.message)}</p>)}</section>}
      <section className="card space-y-3 p-5" aria-labelledby="vol">
        <h2 id="vol" className="text-xl font-extrabold text-ink">{L.u("Km por semana del plan", "Millas por semana del plan")}</h2>
        <ol className="flex h-28 items-end gap-1" aria-label={L.u("Km planeados por semana", "Millas planeadas por semana")}>
          {weeks.map((w) => <li key={w.start} className="flex h-full flex-1 flex-col justify-end" aria-label={`${t("Semana {n}", { n: w.n })}, ${L.text(PHASE_LABEL[w.phase])}: ${L.num(w.km)} ${L.unit}`}><span className={`w-full rounded-t ${w.start === thisMon ? "bg-[var(--run)]" : w.phase === "carrera" ? "bg-ink" : "bg-ink/25"}`} style={{ height: `${Math.max(4, (w.km / max) * 100)}%` }} /></li>)}
        </ol>
        <p className="text-xs text-muted">{t("Sube poco a poco, con semanas de descarga, y baja antes de tu carrera para que llegues fresco.")}</p>
      </section>
      <PacesCard paces={r.plan.paces} source={r.fitness?.label ?? "tu nivel"} L={L} />
      <section className="space-y-3" aria-labelledby="weeks">
        <h2 id="weeks" className="text-xl font-extrabold text-ink">{t("Semana a semana")}</h2>
        {weeks.map((w) => {
          const cur = w.start === thisMon;
          const head = <><span className="font-extrabold text-ink">{t("Semana {n}", { n: w.n })}{w.phase === "recuperar" ? ` ${t("(recuperación)")}` : ""}</span><span className="text-sm text-muted">{L.text(PHASE_LABEL[w.phase])}{w.cutback ? t(", descarga") : ""}. {L.date(w.start)}. {L.num(w.km)} {L.unit}</span></>;
          return cur ? (
            <section key={w.start} className="card border-2 border-[var(--run)] p-5" aria-label={t("Semana {n}, esta semana", { n: w.n })}>
              <p className="chip mb-2 h-7 bg-[var(--run)] text-white">{t("Esta semana")}</p>
              <div className="flex flex-col">{head}</div>
              <p className="mt-1 text-sm text-body">{t(PHASE_HINT[w.phase])}</p>
              <Week w={w} />
            </section>
          ) : (
            <details key={w.start} className="card group p-5">
              <summary className="flex cursor-pointer list-none flex-col">{head}</summary>
              <p className="mt-2 text-sm text-body">{t(PHASE_HINT[w.phase])}</p>
              <Week w={w} />
            </details>
          );
        })}
      </section>
      <Link href="/app/correr/objetivo" className="btn-ghost h-12 w-full">{t("Cambiar mi carrera o mi meta")}<ArrowRight className="size-4" /></Link>
      <p className="text-xs text-muted">{t("Incluido en tu Temporada Running. Si algo duele de forma distinta a la fatiga normal, descansa y consulta a un profesional de salud.")}</p>
    </div>
  );
}
