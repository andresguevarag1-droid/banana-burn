import { todayFor } from "@/lib/today";
import { listRuns } from "@/lib/runs-server";
import { weeklyKm } from "@/lib/runs";
import { WeeklyKm } from "@/components/correr/weekly-km";
import { getViewer } from "@/lib/supabase/server";
import { dashboard, getAthlete } from "@/lib/athlete";
import { getProgress, LIFTS_WEEKS } from "@/lib/progress";
import { KCAL_FLOOR, kcalAdjustment, weeklyTrend } from "@/lib/engine";
import { WeightChart } from "@/components/weight-chart";
import { WeighIn } from "@/components/weigh-in";
import { getDaily, prefetchDaily } from "@/lib/daily";
import { getEntitlements } from "@/lib/entitlements";
import Link from "next/link";
import { ProfileForm } from "./forms";
import { Measures, Photos } from "./body";
import { ProgressBar } from "@/components/progress-bar";
import { FUN_LABELS } from "@/components/workout/logic";
import { getMeasures, getPhotos } from "@/lib/measures";
import { navyBodyFat } from "@/lib/body";
import { BananaCoin, BananaFlame, BananaMedal, Barbell, BrandIcon, Calendar, Camera, CheckCircle, Lightning, LevelIcon, Lock, Monkey, MonkeyBanana, CaretDown, Ruler, Scales, Smiley, SmileyMeh, SmileySad, Target, TrendDown, TrendUp, Timer, type PhosphorIcon } from "@/components/icons";
import { getLibEx } from "@/lib/library";
import { getPrefs, getT } from "@/lib/i18n/server";
import { tr } from "@/lib/i18n/t";
import { exerciseName, workoutLabel } from "@/lib/i18n/names";
import { fmtDate, fmtMass, fmtNumber, fmtWeight } from "@/lib/i18n/format";
import { dayIn } from "@/lib/i18n/plan-text";
import { insigniaText } from "@/lib/i18n/content";

export const generateMetadata = async () => ({ title: (await getT())("Progreso") });

/** Encabezado de sección con ícono en mosaico. */
function H({ icon: I, children }: { icon: PhosphorIcon | typeof Monkey; children: React.ReactNode }) {
  return <h2 className="flex items-center gap-2 font-bold text-ink"><span className="grid place-items-center size-8 shrink-0 rounded-lg bg-banana-soft text-banana-ink"><I weight="duotone" className="size-5" /></span>{children}</h2>;
}
const getLibExEn = (id: string) => (id.startsWith("ds:") ? getLibEx(id.slice(3))?.en : null);
// Misma escala y etiquetas que la pregunta "¿Qué tan divertido estuvo?" del reproductor
const FUN: { I: PhosphorIcon; w: "duotone" | "fill"; l: string }[] = [
  { I: SmileySad, w: "duotone", l: FUN_LABELS[0] }, { I: SmileyMeh, w: "duotone", l: FUN_LABELS[1] }, { I: Smiley, w: "duotone", l: FUN_LABELS[2] }, { I: Smiley, w: "fill", l: FUN_LABELS[3] }, { I: Smiley, w: "fill", l: FUN_LABELS[4] },
];

export default async function Progreso({ searchParams }: { searchParams: Promise<{ editar?: string }> }) {
  const editar = (await searchParams)?.editar;
  const v = (await getViewer())!;
  const { locale, units } = await getPrefs();
  const t = tr(locale);
  const nf = (n: number, d = 1) => fmtNumber(n, locale, d, d);
  const kg = (n: number, d = 1) => fmtMass(n, units, locale, d);
  const day = (iso: string, o?: Intl.DateTimeFormatOptions) => fmtDate(iso + "T12:00:00", locale, o);
  prefetchDaily(v); // el registro del día se lee en paralelo con el atleta (getDaily lo reutiliza)
  // El atleta y lo que no depende de él van juntos; el registro del día necesita su peso.
  const [a, { weights, tracked, workouts }, measures, photos, ent, runs] = await Promise.all([getAthlete(v), getProgress(v), getMeasures(v), getPhotos(v), getEntitlements(v), listRuns(v, 60)]);
  const d = dashboard(a);
  // Solo el número, en la unidad de la persona ("0.45 de 0.60 kg/sem").
  const num2 = (n: number) => kg(n, 2).replace(/ \w+$/, "");
  const sets = (n: number) => (n === 1 && locale === "en-US" ? "1 set" : t("{n} series", { n }));
  const g = await getDaily(v, a.startWeight, a.currentWeight);
  const lm = measures.at(-1);
  const bf = lm ? navyBodyFat({ sex: a.sex, heightCm: a.heightCm, waist: lm.waist, neck: lm.neck, hip: lm.hip }) : null;
  const rate = weeklyTrend(weights.map((w) => ({ d: w.d, kg: w.v })));
  // El ritmo que se pide es el de su plan, no el de una fecha demasiado justa: así nunca se le pide comer de menos.
  const need = Math.min(d.needPerWeek, Math.abs(d.kgPerWeek) || d.needPerWeek);
  const adj = kcalAdjustment(rate, need);
  const atFloor = adj < 0 && d.t.kcal + adj < KCAL_FLOOR[a.sex];
  const lost = a.startWeight - a.currentWeight;

  let insight: { tone: string; icon: PhosphorIcon; ink: string; t: string; b: string };
  // Meta cumplida o fecha vencida: no hay "ritmo necesario" que perseguir (ni ajustes de calorías hacia él).
  if (d.goalPassed || d.toGo <= 0) insight = d.toGo <= 0
    ? { tone: "bg-peel/10", icon: CheckCircle, ink: "text-peel", t: t("Llegaste a tu meta"), b: t("Elige una meta nueva en tu perfil para que el plan siga ajustándose a ti.") }
    : { tone: "bg-banana-soft", icon: Target, ink: "text-banana-ink", t: t("Tu fecha meta ya pasó"), b: t("Elige una fecha nueva en tu perfil y recalculamos tu ritmo y tus calorías.") };
  else if (rate == null) insight = { tone: "bg-sky/10", icon: Ruler, ink: "text-sky", t: t("Calibrando tu ritmo"), b: t("Pésate al menos 4 mañanas esta semana (al despertar, después del baño). Con eso calculo tu tendencia real.") };
  else if (atFloor) insight = { tone: "bg-banana-soft", icon: Target, ink: "text-banana-ink", t: t("Vas más lento que tu plan: {rate}/sem", { rate: kg(-rate, 2) }), b: t("Tus calorías ya están en el mínimo sano, así que no las bajes. Suma pasos cada día o pon una fecha meta más adelante.") };
  else if (adj <= -150) insight = { tone: "bg-ember/10", icon: Timer, ink: "text-ember-ink", t: t("Vas a {rate}/sem, necesitas {need}", { rate: kg(-rate, 2), need: num2(need) }), b: t("Te bajo {kcal} kcal al día (≈ {carbs} g de carbos menos) y súmale 2,000 pasos. Proteína intacta.", { kcal: -adj, carbs: Math.round(-adj / 4) }) };
  else if (adj < 0) insight = { tone: "bg-banana-soft", icon: Target, ink: "text-banana-ink", t: t("Casi: {rate} de {need}/sem", { rate: num2(-rate), need: kg(need, 2) }), b: t("Vas bien, pero un poco por debajo del ritmo. Ajuste suave: −{kcal} kcal al día (media taza de arroz menos en la cena). Proteína intacta.", { kcal: -adj }) };
  else if (adj > 0) insight = { tone: "bg-banana-soft", icon: Lightning, ink: "text-banana-ink", t: t("Vas muy rápido: {rate}/sem", { rate: kg(-rate, 2) }), b: t("Te subo {kcal} kcal para no perder músculo ni fuerza. Lo rápido no dura; lo constante sí.", { kcal: adj }) };
  else insight = { tone: "bg-peel/10", icon: CheckCircle, ink: "text-peel", t: t("En ritmo: {rate}/sem", { rate: kg(-rate, 2) }), b: t("Necesitas {need}/sem para llegar a {goal} el {date}. No cambies nada.", { need: kg(need, 2), goal: fmtWeight(a.goalWeight, units, locale), date: dayIn(a.goalDate + "T12:00:00", locale) }) };
  // El ajuste de calorías según el peso real es de Entreno + Nutrición. En Entreno se muestra el ritmo, sin cifras de comida.
  if (!ent.nutrition && rate != null && !d.goalPassed && d.toGo > 0) {
    const off = adj !== 0;
    insight = { tone: off ? "bg-banana-soft" : "bg-peel/10", icon: off ? Target : CheckCircle, ink: off ? "text-banana-ink" : "text-peel", t: t("Tu ritmo: {rate} de {need}/sem", { rate: num2(-rate), need: kg(need, 2) }), b: off ? t("Sigue con tus entrenos y súmale pasos. El ajuste semanal de calorías según tu peso real está en Entreno + Nutrición.") : t("Vas en ritmo para tu meta. Sigue igual con tus entrenos y tus pasos.") };
  }

  return (
    <div className="space-y-6 animate-enter">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">{lost > 0 ? t("−{kg} desde que empezaste", { kg: kg(lost) }) : t("Tu punto de partida")}</h1>
          <p className="mt-1 text-muted tabular-nums">{t("Hoy pesas {now}. Tu meta es {goal}", { now: kg(a.currentWeight), goal: fmtWeight(a.goalWeight, units, locale, units === "imperial" ? 1 : 2) })}{d.goalPassed ? t(". Tu fecha meta ya pasó: elige una nueva en tu perfil.") : d.daysLeft === 1 ? t(" y faltan 1 día.") : t(" y faltan {n} días.", { n: d.daysLeft })}</p>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr] [&>*]:min-w-0">
        <section className="card p-5">
          <div className="flex items-center justify-between mb-2"><H icon={Scales}>{t("Peso")}</H></div>
          <WeightChart data={weights} goal={a.goalWeight} />
        </section>
        <div className="space-y-4">
          <section className={`rounded-[1.5rem] p-5 ${insight.tone}`}>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-muted"><Monkey className="size-4 text-ink" />{ent.nutrition ? t("Ajuste semanal del coach") : t("Tu ritmo semanal")}</p>
            <p className="mt-2 flex items-start gap-2.5 text-lg font-extrabold text-ink"><span className={`grid place-items-center size-9 shrink-0 rounded-xl bg-white/80 ${insight.ink}`}><insight.icon weight="duotone" className="size-5" /></span><span className="pt-1 leading-snug">{insight.t}</span></p>
            <p className="mt-1 text-sm text-body">{insight.b}</p>
            {!ent.nutrition && rate != null && adj !== 0 && <Link href="/app/suscripcion" className="tap mt-2 inline-flex min-h-11 items-center text-sm font-bold text-banana-ink hover:text-ink">{t("Ver Entreno + Nutrición")}</Link>}
          </section>
          <section className="card p-5">
            <h2 className="font-bold text-ink mb-3">{t("Peso de hoy")}</h2>
            <WeighIn last={a.currentWeight} />
          </section>
        </div>
      </div>

      <dl className="card grid grid-cols-3 divide-x divide-line">
        {([
          [<Barbell key="i" weight="duotone" className="size-5" />, "bg-banana-soft text-banana-ink", g.workoutsTotal, t("entrenos completados")],
          [<BananaFlame key="i" weight="fill" className="size-5" />, "bg-ember/10 text-ember-ink", g.streak.days, g.streak.days === 1 ? t("día de racha") : t("días de racha")],
          [<BananaCoin key="i" className="size-5" />, "bg-banana-soft text-banana-ink", fmtNumber(g.xp, locale), t("XP total")],
        ] as const).map(([icon, tile, v2, l]) => (
          <div key={l} className="px-2 py-4 flex flex-col items-center text-center"><span aria-hidden className={`grid place-items-center size-9 rounded-xl ${tile}`}>{icon}</span><dt className="order-last text-[11px] font-semibold text-muted">{l}</dt><dd className="mt-1.5 text-2xl font-extrabold text-ink tabular-nums">{v2}</dd></div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <section id="medidas" className="card p-5 scroll-mt-6"><div className="mb-3"><H icon={Ruler}>{t("Medidas")}</H></div><Measures history={measures} bodyFat={bf} demo={v.demo} /></section>
        <section id="fotos" className="card p-5 scroll-mt-6"><div className="mb-3"><H icon={Camera}>{t("Fotos de progreso")}</H></div><Photos photos={photos} userId={v.id} demo={v.demo} /></section>
      </div>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mb-3"><H icon={Barbell}>{t("Fuerza (1RM estimado)")}</H><p className="text-xs text-muted">{t("Si sube mientras bajas de peso, estás quemando grasa y no músculo.")}</p></div>
        {tracked.length ? (
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
            {tracked.map((l) => {
              const pts = l.pts;
              const cur = pts.at(-1)?.v, first = pts[0]?.v;
              const pct = cur && first && pts.length > 1 ? ((cur - first) / first) * 100 : null;
              return (
                <div key={l.id} className="card p-4">
                  <p className="text-sm font-semibold text-muted line-clamp-2 leading-snug min-h-[2lh]">{exerciseName(l.id, l.name, locale, getLibExEn(l.id))}</p>
                  <p className="mt-1 text-2xl font-extrabold text-ink tabular-nums">{cur ? kg(cur, 0) : <span className="text-faint">{t("Sin dato")}</span>}</p>
                  <p className={`inline-flex items-center gap-1 text-xs font-bold ${pct && pct > 0 ? "text-peel" : "text-muted"}`}>{pct != null ? <>{pct >= 0 ? <TrendUp weight="bold" className="size-3.5" /> : <TrendDown weight="bold" className="size-3.5" />}<span className="sr-only">{pct >= 0 ? t("Sube") : t("Baja")}</span>{nf(Math.abs(pct))}{locale === "en-US" ? "" : " "}%</> : t("Un solo registro")}</p>
                  {pts.length > 1 && <div className="mt-2 -mx-1"><Spark data={pts.map((p) => p.v)} /></div>}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="card p-4 flex items-center gap-3 text-muted"><span className="grid place-items-center size-11 shrink-0 rounded-2xl bg-banana-soft text-banana-ink"><Barbell weight="duotone" className="size-6" /></span><p>{t("Aquí verás tus ejercicios con carga más frecuentes de las últimas {n} semanas. Registra el peso de tus series en el entreno.", { n: LIFTS_WEEKS })}</p></div>
        )}
      </section>

      <section id="logros" className="card p-5 scroll-mt-6">
        <div className="flex items-center gap-4">
          <span className="grid place-items-center size-16 shrink-0 rounded-2xl bg-banana-soft ring-1 ring-banana/40"><LevelIcon idx={g.level.idx} className="size-9" /></span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-muted">{t("Nivel {n}", { n: g.level.idx })}</p>
            <p className="text-xl font-extrabold text-ink">{t(g.level.n)}</p>
            <ProgressBar value={g.level.progress} min={0.04} className="mt-1.5 h-2.5" fill="bg-ember" label={t("Progreso del nivel {n}", { n: g.level.idx })} />
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="inline-flex items-center gap-1"><BananaCoin className="size-3.5 text-banana-ink" />{fmtNumber(g.xp, locale)} XP{g.level.next ? t(", faltan {n} para {level}", { n: g.level.toNext, level: t(g.level.next.n) }) : ""}</span>
              <span className="inline-flex items-center gap-1"><BananaFlame className="size-3.5 text-ember-ink" />{g.streak.days === 1 && locale === "en-US" ? "1-day streak" : t("Racha de {n} días", { n: g.streak.days })}</span>
            </p>
          </div>
        </div>
        <div className="mt-5"><H icon={BananaMedal}>{t("Logros")} <span className="text-muted font-semibold tabular-nums">{g.badges.filter((b) => b.got).length}/{g.badges.length}</span></H></div>
        <div className="mt-3 grid grid-cols-4 sm:grid-cols-8 gap-2">
          {g.badges.map((b) => (
            <div key={b.id} role="img" aria-label={t(b.got ? "Logro: {name}, desbloqueado. {detail}." : "Logro: {name}, bloqueado. {detail}.", { name: insigniaText(locale, b.n), detail: insigniaText(locale, b.d) })} title={insigniaText(locale, b.d)}
              className={`flex flex-col items-center rounded-2xl p-2 text-center ${b.got ? "bg-banana-soft text-banana-ink ring-1 ring-banana/40" : "bg-cream text-faint"}`}>
              <span className="relative grid place-items-center size-10">
                <BrandIcon name={b.icon} weight="duotone" className={b.got ? "size-8" : "size-8 opacity-50"} />
                {!b.got && <span className="absolute -bottom-0.5 -right-0.5 grid place-items-center size-4.5 rounded-full bg-white text-muted ring-1 ring-line"><Lock weight="bold" className="size-2.5" /></span>}
              </span>
              <p className={`mt-1 text-[10px] font-bold leading-tight ${b.got ? "text-ink" : "text-muted"}`}>{insigniaText(locale, b.n)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="card p-5">
        <div className="mb-3"><H icon={Calendar}>{t("Últimos entrenos")}</H></div>
        {workouts.length ? (
          <ul className="divide-y divide-line">
            {workouts.map((w, i) => (
              <li key={i} className="py-3 flex items-center gap-4">
                {(() => { const f = FUN[(w.fun ?? 0) - 1]; return f ? <span className="grid place-items-center size-11 shrink-0 rounded-2xl bg-banana-soft text-banana-ink" title={t("Diversión: {x}", { x: t(f.l) })}><f.I weight={f.w} className="size-6" /><span className="sr-only">{t("Diversión: {x}", { x: t(f.l) })}</span></span> : <span className="grid place-items-center size-11 shrink-0 rounded-2xl bg-banana-soft text-banana-ink"><Barbell weight="duotone" className="size-6" /></span>; })()}
                <div className="flex-1 min-w-0"><p className="font-bold text-ink">{workoutLabel(w.tpl, locale)}</p><p className="text-sm text-muted">{day(w.d, { weekday: "long", day: "numeric", month: "short" })}</p></div>
                <div className="text-right text-sm tabular-nums">{w.vol > 0 ? <><p className="font-bold text-ink">{fmtWeight(w.vol, units, locale, 0)}</p><p className="text-muted">{sets(w.sets)}</p></> : <><p className="font-bold text-ink">{sets(w.sets)}</p>{w.mins ? <p className="text-muted">{w.mins} min</p> : null}</>}</div>
              </li>
            ))}
          </ul>
        ) : <div className="flex items-center gap-3 text-muted"><span className="grid place-items-center size-11 shrink-0 rounded-2xl bg-banana-soft text-banana-ink"><MonkeyBanana className="size-6" /></span><p>{t("Tu primer entreno aparecerá aquí. Hoy es buen día para empezar.")}</p></div>}
      </section>

      <details id="meta" className="card group scroll-mt-6" open={!a.complete || editar === "meta"}>
        <summary className="cursor-pointer list-none p-5 flex items-center justify-between"><H icon={Target}>{t("Mi perfil y meta")}</H><CaretDown weight="bold" className="size-5 text-muted transition-transform duration-(--dur-fast) ease-out group-open:rotate-180" /></summary>
        <div className="px-5 pb-5"><ProfileForm a={{ name: a.name, dob: a.dob, heightCm: a.heightCm, startWeight: a.startWeight, goalWeight: a.goalWeight, goalDate: a.goalDate, mode: a.mode, sex: a.sex }} /></div>
      </details>
      {/* Carreras con GPS (0049): km por semana, solo si ya registró alguna. */}
      {runs.length > 0 && <Link href="/app/correr" className="block transition-transform duration-150 active:scale-[.99]"><WeeklyKm weeks={weeklyKm(runs, todayFor(v).iso)} title={t("Km corridos por semana")} /></Link>}
    </div>
  );
}

function Spark({ data }: { data: number[] }) {
  const W = 120, H = 32, lo = Math.min(...data), hi = Math.max(...data), r = hi - lo || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * W},${H - 3 - ((v - lo) / r) * (H - 6)}`).join(" ");
  return <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-8" aria-hidden><polyline points={pts} fill="none" stroke="#F2A100" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
