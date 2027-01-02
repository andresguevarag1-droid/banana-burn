import type { Metadata } from "next";
import Link from "next/link";
import { NoDisponible } from "@/components/no-disponible";
import { getViewer } from "@/lib/supabase/server";
import { dashboard, getAthlete } from "@/lib/athlete";
import { BODY, DS_ID, EQUIP, animFor, es, getLibEx, isStrength, mediaUrl, muscleName, patternOf, similar, type LibEx } from "@/lib/library";
import { explainIn } from "@/lib/coach-technique";
import { getLocale } from "@/lib/i18n/server";
import { exerciseName } from "@/lib/i18n/names";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locale";
import { tr } from "@/lib/i18n/t";
import { ListenCoach } from "@/components/workout/coach-explains";
import { ExerciseMotion } from "@/components/exercise-motion";
import { sheetFor } from "@/lib/exercise-frames";
import { RichTip } from "@/components/rich-tip";
import { ArrowLeft, ArrowRight, ArrowsLeftRight, Barbell, Check, Monkey, X } from "@/components/icons";
import { getVoice } from "@/lib/voice-server";
import { strengthCue } from "@/lib/voice";
import { MarkLearn } from "@/components/primeros-pasos/mark-learn";

/** Nombre de la ficha en el idioma de la persona. */
const nameOf = (e: LibEx, locale: Locale) => exerciseName(`ds:${e.id}`, e.n, locale, e.en);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const e = getLibEx((await params).id);
  const locale = await getLocale();
  return { title: e ? nameOf(e, locale) : tr(locale)("Ejercicio") };
}

export default async function Ejercicio({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = getLibEx(id);
  if (!e) return <NoDisponible />;
  const v = (await getViewer())!;
  const [a, voice, locale] = await Promise.all([getAthlete(v), getVoice(v), getLocale()]);
  const t = tr(locale), explain = await explainIn(locale), name = nameOf(e, locale);
  const ours = Object.entries(DS_ID).find(([, d]) => d === id)?.[0];
  const tech = (ours ? explain.engine(ours) : null) ?? explain.lib(e);
  // Animación del motor solo si es la de este movimiento (con hoja revisada); si no, la del registro o ninguna.
  const techAnim = ours && tech.anim && sheetFor(tech.anim) ? tech.anim : null;
  const gif = mediaUrl(e);
  const anim = gif || techAnim ? null : animFor(e);
  const alts = similar(e, a.equipment);

  // ¿Este ejercicio está hoy en tu rutina, o puede reemplazar uno de hoy (mismo patrón de movimiento)?
  const today = dashboard(a).plan.exercises;
  const pat = patternOf(e.en);
  const inToday = ours ? today.find((x) => x.id === ours) : undefined;
  const swapFor = !inToday && pat !== "other" && pat !== "stretch"
    ? today.find((x) => { const lib = DS_ID[x.id] ? getLibEx(DS_ID[x.id]) : null; return lib && patternOf(lib.en) === pat; })
    : undefined;

  return (
    <article className="space-y-5 animate-enter max-w-3xl">
      <MarkLearn k="pp-tecnica" />
      <Link href="/app/ejercicios" className="tap inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Biblioteca")}</Link>
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink text-balance">{name}</h1>
        {locale === DEFAULT_LOCALE && e.n.toLowerCase() !== e.en.toLowerCase() && <p className="text-sm text-muted">En inglés: <span lang="en">{e.en}</span></p>}
        <p className="mt-2 flex flex-wrap gap-1.5"><span className="chip bg-white border border-line text-ink">{t(es(BODY, e.bp))}</span><span className="chip bg-white border border-line text-ink">{t(es(EQUIP, e.eq))}</span></p>
      </header>

      {inToday && (
        <Link href="/app/entreno" className="card p-4 flex flex-wrap items-center gap-3">
          <span className="grid place-items-center size-11 shrink-0 rounded-2xl bg-banana text-ink"><Barbell weight="duotone" className="size-6" /></span>
          <span className="flex-1 min-w-0"><span className="block font-extrabold text-ink">{t("Está en tu entreno de hoy")}</span><span className="block text-sm text-muted">{t("{s} series de {a} a {b}", { s: inToday.cfg.sets, a: inToday.cfg.lo, b: inToday.cfg.hi })}{inToday.cfg.unit === "s" ? " s" : inToday.cfg.unit === "m" ? " m" : " reps"}</span></span>
          <span className="inline-flex basis-full items-center gap-1 pl-14 text-sm font-bold text-ink sm:basis-auto sm:pl-0">{t("Ver en mi entreno de hoy")}<ArrowRight weight="bold" className="size-4" /></span>
        </Link>
      )}
      {swapFor && (
        <Link href={`/app/entreno?cambiar=${encodeURIComponent(swapFor.id)}&por=${encodeURIComponent(`ds:${e.id}`)}`} className="card p-4 flex flex-wrap items-center gap-3 sm:flex-nowrap">
          <span className="grid place-items-center size-11 shrink-0 rounded-2xl bg-banana-soft text-banana-ink"><ArrowsLeftRight weight="bold" className="size-6" /></span>
          <span className="flex-1 min-w-0"><span className="block font-extrabold text-ink">{t("Hoy tienes {name}", { name: exerciseName(swapFor.id, swapFor.name, locale) })}</span><span className="block text-sm text-muted">{t("Mismo patrón de movimiento: puedes usar este en su lugar.")}</span></span>
          {/* En móvil el enlace baja a su propia línea para que el texto no quede en una columna angosta. */}
          <span className="inline-flex basis-full items-center gap-1 pl-14 text-sm font-bold text-ink sm:basis-auto sm:pl-0">{t("Cambiar por este")}<ArrowRight weight="bold" className="size-4" /></span>
        </Link>
      )}

      {gif ? (
        <div className="rounded-[1.75rem] bg-banana p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={gif} alt={t("Demostración: {name}", { name })} width={180} height={180} className="mx-auto rounded-2xl bg-white" />
          <p className="mt-2 text-center text-[11px] text-ink/70">© Gym visual (gymvisual.com)</p>
        </div>
      ) : techAnim ? (
        <div className="rounded-[1.75rem] bg-banana p-4"><div className="rounded-2xl bg-white/75 px-4 pt-6 pb-2"><ExerciseMotion anim={techAnim} mus={tech.mus} cues={tech.cues} className="mx-auto h-72 sm:h-[22rem] max-w-[360px]" /></div></div>
      ) : anim ? (
        <div className="rounded-[1.75rem] bg-banana p-4">
          <div className="rounded-2xl bg-white/75 px-4 pt-6 pb-2"><ExerciseMotion anim={anim} mus={muscleName(e.t, locale)} className="mx-auto h-72 sm:h-[22rem] max-w-[360px]" /></div>
          <p className="mt-2 text-center text-xs font-semibold text-ink/75">{t("Referencia del patrón de movimiento. Sigue los pasos para los detalles de esta variante.")}</p>
        </div>
      ) : null}

      <section className="card p-5">
        <h2 className="flex items-center gap-2 font-extrabold text-ink"><Monkey className="size-6 shrink-0 text-banana-ink" />{t("{coach} te explica cómo se hace", { coach: "Coach Banana" })}</h2>
        <div className="mt-3"><ListenCoach name={name} tech={tech} /></div>
        <ol className="mt-3 space-y-2">{tech.how.map((s, i) => <li key={i} className="flex gap-2.5"><span className="grid place-items-center size-6 shrink-0 rounded-full bg-banana text-xs font-bold text-ink">{i + 1}</span><span>{s}</span></li>)}</ol>
        {tech.cues.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{tech.cues.map((c) => <span key={c} className="chip bg-peel/10 text-peel"><Check weight="bold" className="size-3.5" />{c}</span>)}</div>}
        {tech.err.length > 0 && <div className="mt-3 space-y-1"><p className="text-sm font-extrabold text-ink">{t("Evita:")}</p>{tech.err.map((c) => <p key={c} className="flex gap-1.5 text-sm text-ember-ink"><X weight="bold" className="mt-0.5 size-4 shrink-0" />{c}</p>)}</div>}
        {tech.mono && <p className="mt-3 flex gap-2.5 rounded-2xl bg-cream p-3 text-sm"><Monkey className="size-6 shrink-0 text-banana-ink" /><span><RichTip text={tech.mono} /></span></p>}
        <p className="mt-4 text-xs text-muted">{isStrength(e) ? `${locale === DEFAULT_LOCALE ? strengthCue(voice) : t("Baja en 3 segundos y termina cada serie con 1 o 2 repeticiones de reserva.")} ` : ""}{t("Si sientes dolor (no ardor muscular), para y consulta.")}</p>
      </section>
      <section className="card p-5">
        <h2 className="font-extrabold text-ink">{t("Músculos")}</h2>
        <p className="mt-1 text-body"><b className="text-ink">{cap(muscleName(e.t, locale))}</b>{e.m2.length > 0 && <>, {t("también")} {e.m2.map((m) => muscleName(m, locale)).join(", ")}</>}</p>
      </section>
      {alts.length > 0 && (
        <section>
          <h2 className="font-extrabold text-ink mb-2">{t("Alternativas con el mismo movimiento")}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">{alts.map((x) => <li key={x.id}><Link href={`/app/ejercicios/${x.id}`} className="card p-3 block"><span className="block font-bold text-ink">{nameOf(x, locale)}</span><span className="text-xs text-muted">{cap(muscleName(x.t, locale))}, {t(es(EQUIP, x.eq)).toLowerCase()}</span></Link></li>)}</ul>
        </section>
      )}
    </article>
  );
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
