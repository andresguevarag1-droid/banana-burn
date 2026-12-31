import { isNativeRequest } from "@/lib/platform-server";
import Link from "next/link";
import { getViewer } from "@/lib/supabase/server";
import { getXpSummary } from "@/lib/xp-server";
import { getEntitlements } from "@/lib/entitlements";
import { levelName, CHECKIN_XP, CHALLENGE_DAY_XP, FULL_BONUS, LEVELS, LEVEL_PERKS, MEAL_XP, MEAL_XP_DAILY_MAX, MILESTONE_XP, PR_XP, SET_XP, STREAK_BONUS_MAX, STREAK_TIERS, WEIGH_XP } from "@/lib/gamify";
import { LevelBadge } from "@/components/levels/level-badge";
import { ProgressBar } from "@/components/progress-bar";
import { ArrowRight, BananaFlame, BananaMedal, Barbell, BowlFood, CaretDown, Check, CheckCircle, CalendarCheck, Lock, Scales, Target } from "@/components/icons";
import { XpWeek } from "@/components/levels/xp-week";
import { HowToButton, PageTour } from "@/components/primeros-pasos/page-tour";
import { getLearnState } from "@/lib/primeros-pasos-server";
import { getSex } from "@/lib/athlete";

export const metadata = { title: "Niveles" };

const n = (x: number) => x.toLocaleString("es-419");
const mult = (m: number) => `x${m.toLocaleString("es-419", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

export default async function Niveles() {
  const v = (await getViewer())!;
  const native = await isNativeRequest();
  const [s, ent, sex, learn] = await Promise.all([getXpSummary(v), getEntitlements(v), getSex(v), getLearnState(v)]);
  // 13 dic: la pantalla deja de ser solo para leer. Arriba, lo siguiente que suma XP hoy con un botón; si la racha está en
  // riesgo, se dice; a tu ritmo, cuántos días activos faltan para el próximo nivel; la escalera y los 7 días se tocan.
  const activeDays = s.history.filter((d) => d.xp > 0);
  const perActiveDay = activeDays.length ? Math.round(activeDays.reduce((a, d) => a + d.xp, 0) / activeDays.length) : 0;
  const daysToNext = s.next && perActiveDay > 0 ? Math.max(1, Math.ceil(s.next.xpLeft / perActiveDay)) : null;
  const step = !s.sources.workout
    ? { title: "Entrena hoy", body: `Cada serie suma ${SET_XP} XP y completar todo el entreno, ${FULL_BONUS} más.`, href: "/app/entreno", cta: "Ir a entrenar", icon: Barbell }
    : !s.sources.checkin
      ? { title: "Haz tu registro del día", body: `+${CHECKIN_XP} XP con tu primer dato de hoy: agua, pasos o sueño.`, href: "/app", cta: "Registrar", icon: CalendarCheck }
      : !s.sources.weigh
        ? { title: "Regístrate en la báscula", body: `+${WEIGH_XP} XP, una vez al día.`, href: "/app/progreso", cta: "Registrar mi peso", icon: Scales }
        : null;
  const streakRisk = s.streak.days > 0 && !s.streak.todayDone;
  const tourSteps = [
    { target: "niveles-paso", title: "Tu próximo paso", body: "Lo siguiente que te suma XP hoy, con un botón para hacerlo de una vez." },
    { target: "niveles-racha", title: "Tu racha", body: "Mientras más días seguidos, más XP ganas por lo mismo. Cuenta cualquier entreno, registro o pesaje." },
    { target: "niveles-semana", title: "Toca cada día", body: "Ves cuánto ganaste y cuánto fue bono de racha." },
    { target: "niveles-escalera", title: "La escalera", body: "Toca un nivel para ver qué desbloqueas y cuánto te falta." },
  ];
  const sum7 = s.history.reduce((a, d) => a + d.xp, 0);
  const bonus7 = s.history.reduce((a, d) => a + d.bonus, 0);

  const ways = [
    { icon: Barbell, title: "Entrenar", xp: `+${SET_XP} por serie, +${FULL_BONUS} si completas todo, +${PR_XP} por récord`, done: s.sources.workout, href: "/app/entreno", status: s.sources.workout ? "Hecho hoy" : null },
    // Registrar comidas es de Entreno + Nutrición: en Entreno se muestra con candado y lleva a Mi plan.
    ent.nutrition
      ? { icon: BowlFood, title: "Registrar comidas", xp: `+${MEAL_XP} cada una, hasta ${MEAL_XP_DAILY_MAX} al día`, done: s.sources.meals >= MEAL_XP_DAILY_MAX, href: "/app/nutricion", status: `${s.sources.meals} de ${MEAL_XP_DAILY_MAX}` }
      : { icon: Lock, title: "Registrar comidas", xp: `+${MEAL_XP} cada una, incluido en Entreno + Nutrición`, done: false, href: "/app/suscripcion", status: null },
    { icon: CalendarCheck, title: "Registro del día", xp: `+${CHECKIN_XP} con el primer dato de hoy (agua, pasos o sueño)`, done: s.sources.checkin, href: "/app", status: s.sources.checkin ? "Hecho hoy" : null },
    { icon: Scales, title: "Pesarte", xp: `+${WEIGH_XP} una vez al día`, done: s.sources.weigh, href: "/app/progreso", status: s.sources.weigh ? "Hecho hoy" : null },
    { icon: Target, title: "Reto del día", xp: `+${CHALLENGE_DAY_XP} al marcar un reto manual, +${MILESTONE_XP} en los hitos de los días 7 y 14`, done: s.sources.challengeDays > 0, href: "/app/retos", status: s.sources.challengeDays ? `${s.sources.challengeDays} hoy` : null },
  ];

  return (
    <div className="space-y-6 animate-enter">
      <PageTour tour="niveles" steps={tourSteps} serverKeys={learn.keys} />
      <div className="-mb-3 flex justify-end"><HowToButton tour="niveles" /></div>
      <header className="relative overflow-hidden rounded-[1.75rem] bg-ink p-5 text-white sm:p-7">
        <div aria-hidden className="absolute inset-0 opacity-60" style={{ backgroundImage: "radial-gradient(rgb(255 214 10 / .14) 1.5px, transparent 1.6px)", backgroundSize: "16px 16px" }} />
        <div className="relative flex items-center gap-4">
          <LevelBadge idx={s.level.idx} size="xl" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-banana">Nivel {s.level.idx} de {LEVELS.length}</p>
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{s.level.n}</h1>
            <p className="mt-0.5 text-sm font-semibold text-white/75 tabular-nums">{n(s.total)} XP en total</p>
          </div>
        </div>
        <ProgressBar value={s.level.progress} min={0.03} className="relative mt-5 h-3" track="bg-white/15" fill="bg-banana" label={`Progreso al siguiente nivel`} />
        <p className="relative mt-2 text-sm font-semibold">
          {s.next ? <>Te faltan <b className="text-banana tabular-nums">{n(s.next.xpLeft)} XP</b> para {s.next.name}. Desbloqueas: {s.next.perk.text.charAt(0).toLowerCase() + s.next.perk.text.slice(1)}.</> : "Llegaste al nivel máximo. Sigue sumando para tu racha y la meta semanal."}
        </p>
        {s.next && daysToNext && <p className="relative mt-1 text-xs text-white/70 tabular-nums">A tu ritmo de esta semana ({n(perActiveDay)} XP por día activo), llegas en unos {daysToNext} {daysToNext === 1 ? "día activo" : "días activos"}.</p>}
        <div data-tour="niveles-paso" className="relative mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-white/10 p-3">
          {step ? (
            <>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-banana text-ink"><step.icon weight="duotone" className="size-5" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold">{step.title}</span><span className="block text-xs text-white/75">{step.body}</span></span>
              <Link href={step.href} className="pressable inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-banana px-4 text-sm font-bold text-ink">{step.cta}<ArrowRight weight="bold" className="size-4" /></Link>
            </>
          ) : (
            <>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-peel/30 text-white"><CheckCircle weight="fill" className="size-5" /></span>
              <span className="min-w-0 flex-1 text-sm font-semibold">Hoy ya sumaste lo principal. Vuelve mañana para que tu racha siga creciendo.</span>
            </>
          )}
        </div>
      </header>

      {streakRisk && (
        <Link href="/app" className="pressable flex items-center gap-3 rounded-2xl border border-ember/40 bg-ember/10 p-4">
          <BananaFlame weight="duotone" className="size-7 shrink-0 text-ember-ink" />
          <span className="min-w-0 flex-1 text-sm text-body"><b className="text-ember-ink">Tu racha de {s.streak.days} {s.streak.days === 1 ? "día" : "días"} se corta a medianoche.</b> Cualquier entreno, registro o pesaje de hoy la mantiene.</span>
          <ArrowRight weight="bold" className="size-5 shrink-0 text-ember-ink" />
        </Link>
      )}

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <section className="card p-5" aria-labelledby="ganar-t">
          <h2 id="ganar-t" className="font-extrabold text-ink">Cómo ganar XP hoy</h2>
          <p className="text-sm text-muted">Hoy llevas <b className="text-ink tabular-nums">+{n(s.today.xp)} XP</b>{s.today.bonus ? <>, de ellos {n(s.today.bonus)} de bono de racha</> : ""}.</p>
          <ul className="mt-3 divide-y divide-line">
            {ways.map((w) => (
              <li key={w.title}>
                <Link href={w.href} className="flex min-h-14 items-center gap-3 py-2.5 hover:bg-cream/60">
                  <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${w.done ? "bg-peel/10 text-peel" : "bg-banana-soft text-banana-ink"}`}>{w.done ? <CheckCircle weight="fill" className="size-5" /> : <w.icon weight="duotone" className="size-5" />}</span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold text-ink">{w.title}</span><span className="block text-xs text-muted">{w.xp}</span></span>
                  {w.status && <span className={`shrink-0 text-xs font-bold tabular-nums ${w.done ? "text-peel" : "text-muted"}`}>{w.status}</span>}
                </Link>
              </li>
            ))}
            <li className="flex min-h-14 items-center gap-3 py-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ember/10 text-ember-ink"><BananaFlame className="size-5" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold text-ink">Bono de racha</span><span className="block text-xs text-muted">{s.multiplier > 1 ? `${mult(s.multiplier)} sobre lo que ganes hoy` : "Desde 3 días seguidos, un extra sobre lo que ganes cada día"}</span></span>
              <span className="shrink-0 text-xs font-bold tabular-nums text-ember-ink">{s.bonusDue > 0 ? `+${n(s.bonusDue)} XP` : mult(s.multiplier)}</span>
            </li>
          </ul>
        </section>

        <div className="space-y-6">
          <section className="card p-5" aria-labelledby="semana-t">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="semana-t" className="font-extrabold text-ink">Meta de la semana</h2>
              <span className="text-sm font-bold tabular-nums text-ink">{n(s.week.xp)} / {n(s.week.goal)} XP</span>
            </div>
            <ProgressBar value={s.week.xp / s.week.goal} min={0.03} className="mt-3 h-3" fill={s.week.xp >= s.week.goal ? "bg-peel" : "bg-ink"} label="Meta semanal de XP" />
            <p className="mt-2 text-sm text-muted">{s.week.xp >= s.week.goal ? "Meta cumplida esta semana." : `Te faltan ${n(s.week.goal - s.week.xp)} XP de aquí al domingo. La meta crece con tu nivel.`}</p>
          </section>

          <section data-tour="niveles-racha" className="card p-5" aria-labelledby="racha-t">
            <div className="flex items-center justify-between gap-3">
              <h2 id="racha-t" className="flex items-center gap-2 font-extrabold text-ink"><BananaFlame weight={s.streak.todayDone ? "fill" : "duotone"} className="size-6 text-ember-ink" />Racha de {s.streak.days} {s.streak.days === 1 ? "día" : "días"}</h2>
              <span className="rounded-full bg-ink px-3 py-1 text-sm font-extrabold text-banana tabular-nums">{mult(s.multiplier)}</span>
            </div>
            <p className="mt-1 text-sm text-muted">{s.nextTier ? `${s.nextTier.left === 1 ? "1 día más" : `${s.nextTier.left} días más`} y tu XP diario sube a ${mult(s.nextTier.mult)}.` : "Estás en el multiplicador máximo."} El bono se suma aparte en tu historial, con un tope de {STREAK_BONUS_MAX} XP al día. Cuenta cualquier día con entreno, registro o pesaje.</p>
            <ol className="mt-3 grid grid-cols-4 gap-2 text-center">
              {[...STREAK_TIERS].reverse().map((tr) => {
                const on = s.streak.days >= tr.days;
                return <li key={tr.days} className={`rounded-xl px-1 py-2 ${on ? "bg-ember/10 text-ember-ink" : "bg-cream text-muted"}`}><p className="text-sm font-extrabold tabular-nums">{mult(tr.mult)}</p><p className="text-[11px] font-semibold">{tr.days} días</p></li>;
              })}
            </ol>
          </section>
        </div>
      </div>

      <section data-tour="niveles-semana" className="card p-5" aria-labelledby="hist-t">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="hist-t" className="font-extrabold text-ink">Últimos 7 días</h2>
          <p className="text-sm text-muted tabular-nums"><b className="text-ink">{n(sum7)} XP</b>{bonus7 ? `, ${n(bonus7)} de bono de racha` : ""}</p>
        </div>
        <XpWeek history={s.history} />
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"><span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-ink" />XP ganado</span><span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-banana" />Bono de racha</span><span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-ember" />Hoy</span></p>
      </section>

      <section data-tour="niveles-escalera" className="space-y-3" aria-labelledby="escalera-t">
        <h2 id="escalera-t" className="text-xl font-extrabold text-ink">La escalera</h2>
        <ol className="space-y-2">
          {LEVELS.map((lv, i) => {
            const idx = i + 1, cur = idx === s.level.idx, got = idx < s.level.idx;
            return (
              <li key={lv.n} aria-current={cur ? "step" : undefined}>
                <details className={`group rounded-2xl border ${cur ? "border-ember bg-ember/5 ring-2 ring-ember/20" : got ? "border-line bg-white" : "border-line bg-white/60"}`} open={cur}>
                  <summary className="flex cursor-pointer list-none items-center gap-3 p-3 [&::-webkit-details-marker]:hidden">
                    <LevelBadge idx={idx} locked={!got && !cur} sex={sex} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 text-sm font-extrabold text-ink">{levelName(lv, sex)}<span className="text-xs font-semibold text-muted tabular-nums">{n(lv.xp)} XP</span>{cur && <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-extrabold text-banana">Estás aquí</span>}</p>
                      <p className="text-xs text-muted">{LEVEL_PERKS[i].text}</p>
                    </div>
                    <span className="shrink-0" role="img" aria-label={got || cur ? "Desbloqueado" : "Bloqueado"}>{got || cur ? <Check weight="bold" className="size-5 text-peel" /> : <Lock weight="duotone" className="size-5 text-faint" />}</span>
                    <CaretDown weight="bold" aria-hidden className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" />
                  </summary>
                  <p className="border-t border-line px-3 py-2.5 text-sm text-body">
                    {got ? <>Lo desbloqueaste. {LEVEL_PERKS[i].text}.</>
                      : cur ? (s.next ? <>Estás aquí. Te faltan <b className="tabular-nums text-ink">{n(s.next.xpLeft)} XP</b> para el siguiente.</> : "Estás en el nivel máximo.")
                      : <>Te faltan <b className="tabular-nums text-ink">{n(lv.xp - s.total)} XP</b>{perActiveDay > 0 ? <>, unos {Math.max(1, Math.ceil((lv.xp - s.total) / perActiveDay))} días activos a tu ritmo</> : null}. Al llegar: {LEVEL_PERKS[i].text.charAt(0).toLowerCase() + LEVEL_PERKS[i].text.slice(1)}.</>}
                  </p>
                </details>
              </li>
            );
          })}
        </ol>
        <p className="flex items-start gap-2 text-xs text-muted"><BananaMedal className="size-4 shrink-0 text-banana-ink" />Los comodines extra se aplican a los retos que empieces después de subir{native ? "." : "; el descuento se aplica al comprar retos Premium."}</p>
      </section>
    </div>
  );
}
