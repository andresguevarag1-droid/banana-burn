import { WebOnly } from "@/components/web-only";
import { PurchaseNote } from "@/components/retos/purchase-note";
// Página de un programa en la tienda (servidor): vende la transformación con datos reales del programa.
// Para quién es, el resultado, duración, días, minutos, equipo y nivel; la semana 1 completa; la técnica animada de un
// ejercicio; qué cambia en tu app al empezarlo; fases; precio y botón. Sin testimonios ni cifras inventadas.
import { CoachPic } from "@/components/coach-pic";
import Link from "next/link";
import type { Viewer } from "@/lib/supabase/server";
import { getEntitlements } from "@/lib/entitlements";
import { getAthlete } from "@/lib/athlete";
import { getOwned, levelPerks } from "@/lib/challenges-server";
import { sessionsIn } from "@/lib/i18n/sessions";
import { exAnim, exInfo, getProgramSessions, getProgramStates, sessionViews, type ProgramChallenge } from "@/lib/programs-server";
import { LEVEL_LABEL, MODE_LABEL, programDayOf, daysLabel, daysOf, durationLabel, phaseAt, sessionsOfPhase, weeksOf } from "@/lib/programs";
import { coachArt, coachOf } from "@/lib/coaches";
import { priceMinor, usd } from "@/lib/challenges";
import { NUTRITION_PLAN_NAME } from "@/lib/plan-access";
import { TECH } from "@/lib/engine/technique";
import { ChallengeCover, coverInk } from "@/components/retos/cover";
import { BuyButton } from "@/components/retos/buy-button";
import { ExerciseMotion } from "@/components/exercise-motion";
import { nameIn } from "@/components/hoy/exercise-tiles";
import { fmtNumber } from "@/lib/i18n/format";
import { rich } from "@/lib/i18n/rich";
import type { T } from "@/lib/i18n/t";
import { translateContent } from "@/lib/i18n/content";
import { getPrefs } from "@/lib/i18n/server";
import { tr } from "@/lib/i18n/t";
import { ProgramWeek } from "./program-week";
import { StartProgramButton } from "./program-actions";
import { ArrowLeft, ArrowRight, BananaMedal, Barbell, CalendarCheck, CheckCircle, Clock, Eye, ForkKnife, Info, Lightning, Shield, Sparkle, Target, TreePalm, WarningCircle } from "@/components/icons";

/** "Días 1 a 7", "Días 29 y 30", "Día 29". */
const daysSpan = (a: number, b: number, t: T) => (b <= a ? t("Día {n}", { n: a }) : b === a + 1 ? t("Días {a} y {b}", { a, b }) : t("Días {a} a {b}", { a, b }));

export async function ProgramDetail({ v, c, preview = false }: { v: Viewer; c: ProgramChallenge; preview?: boolean }) {
  const { locale } = await getPrefs();
  const t = tr(locale), tc = (s: string) => translateContent(locale, s);
  const [owned0, perks, states, ent, a] = await Promise.all([getOwned(v), levelPerks(v), getProgramStates(v), getEntitlements(v), getAthlete(v)]);
  // Vista previa del panel: se ve como alguien que todavía no lo compró.
  const owned = !preview && (owned0.has(c.id) || c.priceUsd === 0);
  const st = preview ? undefined : states.find((s) => s.slug === c.id);
  const sessions = await getProgramSessions(v, c.id);
  const meta = c.program;
  const weeks = weeksOf(meta);
  const totalDays = daysOf(meta), dur = durationLabel(meta, t);
  // Programa contado en días (Pilates 30 días): todo se dice en días, no en semanas.
  const byDays = totalDays !== weeks * 7;
  const coach = coachOf(meta.experience);
  const days = daysLabel(meta, sessions, t);
  const week1 = sessionsOfPhase(sessions, 1);
  const ink = coverInk(c.cover);
  const listMinor = priceMinor(c.priceUsd, 0), finalMinor = priceMinor(c.priceUsd, perks.discountPct);
  const other = states.find((s) => s.status === "activo" && s.slug !== c.id);

  // Técnica animada: el ejercicio elegido por el programa (o el primero de la semana 1 que tenga animación).
  const ids = week1.flatMap((s) => s.exercises.map((e) => e.id));
  const animId = [meta.previewExercise, ...ids].find((id) => id && exAnim(id)) ?? null;
  const anim = animId ? exAnim(animId) : null;
  const allIds = [...new Set(sessions.flatMap((s) => s.exercises.map((e) => e.id)))];
  const animated = allIds.filter((id) => exAnim(id)).length;

  let cta: React.ReactNode;
  if (preview) cta = <p className="flex items-center justify-center gap-1.5 rounded-2xl bg-sky/10 p-3 text-center text-sm font-bold text-sky"><Eye weight="duotone" className="size-4" />{t("Vista previa: así lo ve alguien que no lo compró.")}</p>;
  else if (!owned) cta = (
    <>
      <BuyButton slug={c.id} label={t("Comprar por {price}", { price: usd(finalMinor) })} />
      <p className="mt-2 text-center text-xs text-muted">{finalMinor < listMinor ? `${t("Precio normal {price}. Tu nivel {level} te da {n} % de descuento.", { price: usd(listMinor), level: t(perks.level.n), n: perks.discountPct })} ` : ""}{t("Pago único con tarjeta en USD, pago seguro. Es tuyo para siempre.")}</p>
    </>
  );
  else if (!ent.app) cta = (
    <>
      <p className="rounded-2xl bg-cream p-3 text-center text-sm text-body">{t(t("El programa es tuyo y queda guardado. Para entrenarlo necesitas un plan activo."))}</p>
      <Link href="/app/suscripcion" className="btn-banana mt-2 h-12 w-full"><WebOnly app={t("Ver mi plan")}>{t("Ver planes")}</WebOnly></Link>
    </>
  );
  else if (st?.status === "activo") cta = (
    <div className="space-y-2">
      <p className="flex items-center justify-center gap-1.5 rounded-2xl bg-peel/10 p-3 text-sm font-extrabold text-peel"><CheckCircle weight="fill" className="size-5" />{t("Programa activo")}</p>
      <Link href="/app" className="btn-primary h-12 w-full">{t("Ir a la sesión de hoy")}<ArrowRight weight="bold" className="size-5" /></Link>
      <Link href={`/app/retos/${c.id}/progreso`} className="btn-ghost h-12 w-full">{t(t("Avance y opciones"))}</Link>
    </div>
  );
  else cta = (
    <>
      <StartProgramButton slug={c.id} title={tc(c.title)} label={st?.status === "pausado" ? t("Reanudar programa") : st ? t("Empezar de nuevo") : t("Empezar programa")} />
      <p className="mt-2 text-center text-xs text-muted">{st?.status === "pausado" ? t("Sigues donde lo dejaste.") : other ? t("Tu otro programa activo queda en pausa, con su avance guardado.") : byDays ? t("Empieza hoy: el día 1 es tu primera sesión.") : t("Empieza hoy: la semana 1 arranca con tu primera sesión.")}</p>
    </>
  );

  const n = meta.nutrition;
  const x = meta.experience;
  const changes: { icon: typeof Barbell; text: string }[] = [
    { icon: Barbell, text: t("Hoy y Entrenar te muestran la sesión del programa: {days}, de unos {n} minutos.", { days: days.toLowerCase(), n: meta.sessionMinutes }) },
    meta.adapt ? { icon: Lightning, text: t("Cada serie trae su carga exacta: sale de tu historial y sube cuando llegas al tope del rango.") }
      : { icon: Lightning, text: t("Cada ejercicio trae sus repeticiones o segundos exactos, y suben semana a semana.") },
    ...(meta.adapt ? [{ icon: Target, text: t("Si entrenas en casa, los ejercicios de máquina cambian por su versión con tu equipo.") }] : []),
    ...(n ? [{ icon: Info, text: ent.nutrition ? t(n.proteinPerKg ? "Tus calorías y tu proteína siguen el programa: {mode}, con {g} g de proteína por kg." : "Tus calorías y tu proteína siguen el programa: {mode}.", { mode: t(MODE_LABEL[n.mode ?? a.mode]).toLowerCase(), g: n.proteinPerKg ? fmtNumber(n.proteinPerKg, locale, 3) : "" }) : t("El programa ajusta calorías y proteína en {plan}. Con tu plan actual, el entreno cambia y tu nutrición no.", { plan: t(NUTRITION_PLAN_NAME) }) }] : []),
    { icon: CalendarCheck, text: byDays ? t("Hoy muestra en qué día de los {n} vas, tu avance y el próximo hito, con los colores del programa.", { n: totalDays }) : t("Hoy muestra tu semana del programa, tu avance y el próximo hito, con los colores del programa.") },
    ...(x ? [
      { icon: Sparkle, text: t("Toda la app entra en {mode}: la cinta del programa te acompaña en cada sección y {coach} responde con su enfoque.", { mode: tc(x.mode), coach: coach.name }) },
      ...(x.habits.length ? [{ icon: CheckCircle, text: t("Tus hábitos de cada día: {list}.", { list: x.habits.map((h) => tc(h.label).toLowerCase()).join(", ") }) }] : []),
      ...(x.tips.length ? [{ icon: Lightning, text: byDays ? t("Un consejo nuevo de {coach} cada semana, del día 1 al {n}.", { coach: coach.name, n: totalDays }) : t("Un consejo de {coach} para cada una de las {n} semanas.", { coach: coach.name, n: Math.min(x.tips.length, weeks) }) }] : []),
      ...(x.food.length ? [{ icon: ForkKnife, text: t("Cómo comer en este programa: {food}", { food: tc(x.food[0]).replace(/^./, (l) => l.toLowerCase()) }) }] : []),
    ] : []),
    { icon: TreePalm, text: t("Puedes pausarlo o dejarlo cuando quieras y volver a tu rutina normal. Tu avance queda guardado.") },
  ];
  let start = 1;
  const phases = meta.phases.map((p) => { const from = start; start += p.weeks; return { ...p, from, to: start - 1 }; });

  const priceCard = (
    <section className="card p-5" aria-label={t("Acceso y precio")}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-muted"><WebOnly app={t("Acceso")}>{t("Pago único")}</WebOnly></p>
        {owned ? <p className="inline-flex items-center gap-1 text-lg font-extrabold text-peel"><CheckCircle weight="fill" className="size-5" />{t("Ya es tuyo")}</p> : <p className="tabular-nums">{finalMinor < listMinor && <s className="mr-1.5 text-sm text-faint">{usd(listMinor)}</s>}<span className="text-2xl font-extrabold text-ink">{usd(finalMinor)}</span> <span className="text-xs font-semibold text-muted">USD</span></p>}
      </div>
      <div className="mt-3 hidden lg:block">{cta}</div>
      <WebOnly><PurchaseNote nutrition={!!meta.nutrition} t={t} /></WebOnly>
    </section>
  );

  return (
    <div className="space-y-6 pb-40 lg:pb-0 animate-enter">
      <div className="fixed inset-x-4 bottom-24 z-40 rounded-3xl border border-line bg-paper p-3 shadow-lift lg:hidden" aria-label={t("Acción del reto")}>{cta}</div>
      <Link href="/app/retos" className="tap inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Programas y retos")}</Link>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <div className="space-y-6">
          <header className="overflow-hidden rounded-[1.75rem] shadow-soft">
            <ChallengeCover c={c} className="flex min-h-48 flex-col justify-end sm:min-h-56">
              {/* pt-[4.5rem]: el ícono de arriba nunca tapa el texto, aunque el título ocupe tres líneas. */}
              <div className={`max-w-[72%] p-5 pt-[4.5rem] ${ink}`}>
                <p className="text-xs font-extrabold uppercase tracking-[.14em] opacity-85">{t("Programa Premium de {dur}", { dur })}</p>
                <h1 className="mt-1 text-3xl sm:text-4xl font-extrabold leading-tight tracking-tight text-balance">{tc(c.title)}</h1>
              </div>
            </ChallengeCover>
          </header>
          <div className="lg:hidden">{priceCard}</div>

          <ul className="flex flex-wrap gap-2 text-xs font-bold text-ink/85">
            <li className="chip h-8 border border-line bg-white"><CalendarCheck weight="duotone" className="size-4" />{dur}</li>
            <li className="chip h-8 border border-line bg-white"><Barbell weight="duotone" className="size-4" />{days}</li>
            <li className="chip h-8 border border-line bg-white"><Clock weight="duotone" className="size-4" />{t("{n} min por sesión", { n: meta.sessionMinutes })}</li>
            <li className="chip h-8 border border-line bg-white"><Target weight="duotone" className="size-4" />{t(LEVEL_LABEL[meta.level])}</li>
            <li className="chip h-8 border border-line bg-white">{tc(meta.equipment)}</li>
          </ul>

          <section aria-labelledby="para-quien" className="space-y-4">
            <div>
              <h2 id="para-quien" className="text-lg font-extrabold text-ink">{t(t("Para quién es"))}</h2>
              <p className="mt-1 text-[17px] leading-relaxed text-body">{tc(meta.who)}</p>
            </div>
            <div className="rounded-2xl border border-banana/60 bg-banana-soft/50 p-4">
              <h2 className="text-sm font-extrabold uppercase tracking-[.1em] text-banana-ink">{t(t("El objetivo"))}</h2>
              <p className="mt-1 font-semibold text-ink">{tc(meta.result)}</p>
            </div>
          </section>

          {coach.id !== "banana" && (
            <section aria-labelledby="tu-coach" className="flex items-center gap-4 overflow-hidden rounded-[1.5rem] bg-plat-soft p-4 sm:p-5">
              <CoachPic src={coach.hello} alt={t("{name} saludando", { name: coach.name })} size={128} className="size-28 shrink-0 rounded-2xl object-contain sm:size-32 !bg-transparent" iconClassName="size-14" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold uppercase tracking-[.12em] text-ink/70">{t(t("Tu coach en este programa"))}</p>
                <h2 id="tu-coach" className="text-xl font-extrabold text-ink">{coach.name}</h2>
                <p className="mt-1 text-sm text-body text-pretty">{t(t("Mientras dura el programa, ella te acompaña en lugar de Coach Banana: te da la bienvenida, un consejo cada semana, responde tus preguntas en el chat y aparece haciendo cada ejercicio contigo."))}</p>
              </div>
            </section>
          )}

          {c.safetyNote && <p className="flex gap-2.5 rounded-2xl border border-sky/25 bg-sky/5 p-4 text-sm text-body"><WarningCircle weight="duotone" className="mt-0.5 size-5 shrink-0 text-sky" /><span><b className="text-ink">{t("Antes de empezar.")}</b> {tc(c.safetyNote)}</span></p>}

          <section aria-labelledby="cambia" className="card p-5">
            <h2 id="cambia" className="text-lg font-extrabold text-ink">{t(t("Qué cambia en tu app al empezarlo"))}</h2>
            <ul className="mt-3 space-y-3">
              {changes.map((x) => <li key={x.text} className="flex gap-3 text-sm text-body"><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-banana-soft text-banana-ink"><x.icon weight="duotone" className="size-4.5" /></span><span className="pt-1">{x.text}</span></li>)}
            </ul>
          </section>

          <section aria-labelledby="semana1" className="space-y-3">
            <div>
              <h2 id="semana1" className="text-xl font-extrabold text-ink">{byDays ? t("Tus primeros 7 días, completos") : t("Tu semana 1, completa")}</h2>
              <p className="text-sm text-muted">{t("Fase {n}: {name}", { n: 1, name: tc(phaseAt(meta, 1).phase.name) })}. {owned ? "" : byDays ? t("El resto de los {n} días se abre al comprarlo.", { n: totalDays }) : t("El resto de las semanas se abre al comprarlo.")}</p>
            </div>
            {week1.length ? <ProgramWeek cta={false} current={1} label={byDays ? "Sesiones de los días 1 a 7" : "Sesiones de la semana 1"} dayLabel={byDays ? Object.fromEntries(week1.map((s) => [s.day, programDayOf({ meta, sessions }, 1, s.day)])) : undefined}
              sessions={sessionsIn(locale, sessionViews({ slug: c.id, title: c.title, meta }, c.icon, week1, 1, a.equipment, () => false, () => null))} /> : <p className="text-sm text-muted">{t(t("Las sesiones de este programa se están preparando."))}</p>}
          </section>

          {coach.id !== "banana" && allIds.some((id) => coachArt(coach, id)) ? (
            <section aria-labelledby="tecnica" className="card overflow-hidden p-5">
              <h2 id="tecnica" className="text-lg font-extrabold text-ink">{t("{name} te enseña cada movimiento", { name: coach.name })}</h2>
              <p className="mt-1 text-sm text-muted">{t("{a} de los {b} ejercicios traen su ilustración, para que veas la postura antes de hacerla.", { a: allIds.filter((id) => coachArt(coach, id)).length, b: allIds.length })}</p>
              <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {allIds.filter((id) => coachArt(coach, id)).slice(0, 6).map((id) => (
                  <li key={id} className="overflow-hidden rounded-2xl bg-plat-soft">
                    <CoachPic src={coachArt(coach, id)!} size={240} sizes="(min-width: 640px) 200px, 45vw" className="aspect-square w-full object-contain" iconClassName="size-12" />
                    <p className="px-2.5 pb-2.5 pt-1 text-sm font-bold leading-tight text-ink">{nameIn({ id, name: exInfo(id)?.name ?? id }, locale)}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : anim && animId && (
            <section aria-labelledby="tecnica" className="card overflow-hidden p-5">
              <h2 id="tecnica" className="text-lg font-extrabold text-ink">{t("Técnica guiada: {name}", { name: nameIn({ id: animId, name: exInfo(animId)?.name ?? animId }, locale) })}</h2>
              <p className="mt-1 text-sm text-muted">{t("En el reproductor, {a} de los {b} ejercicios de este programa traen su técnica animada, con la bajada al tempo de cada fase.", { a: animated, b: allIds.length })}</p>
              <ExerciseMotion anim={anim} mus={TECH[animId]?.mus ?? exInfo(animId)?.muscle} cues={TECH[animId]?.cues?.slice(0, 3)} className="mt-3 h-[300px] sm:h-[340px]" />
            </section>
          )}

          <section aria-labelledby="fases" className="space-y-3">
            <h2 id="fases" className="text-xl font-extrabold text-ink">{t(t("Cómo avanza"))}</h2>
            <ol className="relative space-y-3 border-l-2 border-line pl-5">
              {phases.map((p, i) => (
                <li key={i} className="relative">
                  <span aria-hidden className={`absolute -left-[27px] top-1 grid size-3.5 place-items-center rounded-full ring-4 ring-paper ${p.deload ? "bg-sky" : "bg-ember"}`} />
                  <p className="text-xs font-bold uppercase tracking-[.1em] text-muted">{byDays ? daysSpan((p.from - 1) * 7 + 1, Math.min(totalDays, p.to * 7), t) : p.from === p.to ? t("Semana {n}", { n: p.from }) : t("Semanas {a} a {b}", { a: p.from, b: p.to })}{p.deload ? t(", descarga") : ""}</p>
                  <p className="font-extrabold text-ink">{tc(p.name)}</p>
                  {p.focus && <p className="text-sm text-body">{tc(p.focus)}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <div className="hidden lg:block">{priceCard}</div>
          {meta.outcomes.length > 0 && (
            <section className="card p-5" aria-labelledby="incluye-t">
              <h2 id="incluye-t" className="font-extrabold text-ink">{t(t("Qué incluye"))}</h2>
              <ul className="mt-3 space-y-2.5 text-sm">{meta.outcomes.map((o) => <li key={o} className="flex gap-2"><CheckCircle weight="fill" className="mt-0.5 size-4 shrink-0 text-peel" /><span>{tc(o)}</span></li>)}</ul>
            </section>
          )}
          <section className="card p-5" aria-labelledby="premio-t">
            <h2 id="premio-t" className="flex items-center gap-2 font-extrabold text-ink"><BananaMedal className="size-6 text-banana-ink" />{t("Al terminar")}</h2>
            <p className="mt-2 text-sm text-body">{rich(t(c.rewardTitle ? "Medalla {badge} y certificado en tu perfil, más el título {title}. Comparas tu fuerza, tu peso y tus medidas con el día 1." : "Medalla {badge} y certificado en tu perfil. Comparas tu fuerza, tu peso y tus medidas con el día 1."), { badge: <b>{tc(c.badge)}</b>, title: <b>{tc(c.rewardTitle ?? "")}</b> })}</p>
          </section>
          <section className="card p-5" aria-labelledby="reglas-t">
            <h2 id="reglas-t" className="flex items-center gap-2 font-extrabold text-ink"><Shield weight="duotone" className="size-5 text-sky" />{t("Reglas")}</h2>
            <ul className="mt-3 space-y-2 text-sm text-body">
              <li>{t(t("Un programa activo a la vez. Si empiezas otro, el actual queda en pausa con su avance."))}</li>
              <li>{byDays ? t("Los días del programa no avanzan mientras está en pausa.") : t("La semana no avanza mientras está en pausa.")}</li>
              <li>{t(t("Necesita un plan activo para entrenarlo; si tu plan vence, el programa queda guardado."))}</li>
              <li>{t(t("Los retos de hábitos (agua, pasos, proteína) siguen funcionando junto con el programa."))}</li>
            </ul>
            {!owned && !preview && <p className="mt-3 flex gap-2 text-xs text-muted"><Info weight="duotone" className="size-4 shrink-0" />{t("El programa se activa en tu cuenta cuando tu banco confirma el pago, normalmente en segundos.")}</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
