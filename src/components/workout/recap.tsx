"use client";
import { CoachPic } from "@/components/coach-pic";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BananaCoin, BananaFlame, BananaTrophy, Barbell, BrandIcon, DownloadSimple, LevelIcon, Monkey, ShareNetwork, Timer } from "@/components/icons";
import { levelOf, workoutsToNext } from "@/lib/gamify";
import { Confetti } from "@/components/confetti";
import { ProgressBar } from "@/components/progress-bar";
import { Sheet, SheetTitle } from "@/components/sheet";
import { cap, clock, plural, volumeText } from "./logic";
import { DEFAULT_VOICE, t as byVoice, type Voice } from "@/lib/voice";
import { drawStory, downloadBlob, shareStory } from "./story-card";
import { useReducedMotion } from "./device";
import { GoldBanana } from "./ui";
import { WeeklyNutritionUpsell } from "@/components/nutrition-upsell-weekly";
import type { NutritionUpsellGoal } from "@/lib/plan-access";
import { RecapNext } from "./recap-next";
import type { WeekPlan } from "./recap-next-day";
import { FirstWorkoutOffer } from "./first-workout-offer";
import { CondoWorkoutOffer, type CondoNudge } from "./condo-offer";
import { CoachPrompt } from "@/components/coach-prompt";
import { ReportAnswer } from "@/components/report-answer";
import { TestimonialAsk } from "./testimonial-card";
import { useLang } from "./use-lang";
import { wUnit } from "./lang";

/** Número que sube hasta su valor (momento raro: el cierre del entreno). */
function useCountUp(to: number, ms = 800) {
  const reduce = useReducedMotion();
  const [v, setV] = useState(reduce ? to : 0);
  useEffect(() => {
    if (reduce) { setV(to); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => { const p = Math.min(1, (t - t0) / ms); setV(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms, reduce]);
  return v;
}

export function Recap({ week = null, progress = [], condoNudge, firstOffer, testimonial = false, nutritionUpsell, next = [], sex = null, title, icon, xpBefore, xp, rushed, streak, seconds, done, total, unit = "series", volume, perWorkout = 0, prs, bananas, repeat = false, saveMsg, feedback, voice = DEFAULT_VOICE, coach = null, coachPrompt = null }: {
  /** Primer entreno (#198): la burbuja del coach con respuestas de un toque. `home`: entrenó en casa (sin máquinas). */
  coachPrompt?: { home: boolean } | null;
  /** Tercer entreno guardado y sin opinión todavía (#238): pide 1 a 5 estrellas con permiso para publicarla. */
  testimonial?: boolean;
  nutritionUpsell?: { account: string; goal: NutritionUpsellGoal };
  /** Id de la cuenta si este es su primer entreno guardado en la prueba sin tarjeta (#199): muestra la oferta del plan. */
  firstOffer?: string;
  /** 0066: residente de un condominio con tarjeta que todavía prueba sin tarjeta. */
  condoNudge?: CondoNudge;
  sex?: string | null;
  voice?: Voice;
  /** Lo que la app hará la próxima vez con cada ejercicio (así se ve al coach ajustando el plan). */
  next?: { name: string; line: string }[];
  /** Plan de la semana (#288): la meta semanal y los próximos días sugeridos, con "Recuérdame esos días" si no tiene hora. */
  week?: WeekPlan | null;
  /** Lo que cambió en cada ejercicio repetido desde la vez pasada (#288, progressLines). */
  progress?: { name: string; line: string; up: boolean }[];
  /** Coach del programa (Coach Platanita) que firma el feedback; sin ella, Coach Banana. */
  coach?: { name: string; avatar: string } | null;
  title: string; icon: string; xpBefore: number; xp: number; rushed: boolean; streak: number; seconds: number; done: number; total: number; unit?: string; volume: number;
  /** XP de un entreno completo como este (para estimar cuántos faltan al próximo nivel) */
  perWorkout?: number;
  prs: string[]; bananas: { got: number; total: number }; repeat?: boolean; saveMsg: string | null; feedback: string | null;
}) {
  const L = useLang(), { t } = L;
  // La tarjeta y el título no mienten: "completado" solo si hiciste todo.
  const full = total > 0 && done >= total;
  const status = full ? t("Entreno completado") : t("Sesión parcial");
  const units = t(unit);
  const before = levelOf(xpBefore, sex), after = levelOf(xpBefore + xp, sex);
  const leveled = after.idx > before.idx;
  const shownXp = useCountUp(xp);
  const reduce = useReducedMotion();
  // La barra de nivel arranca en el XP previo y avanza con lo ganado hoy. Si subiste, primero llena el nivel
  // anterior, luego cambia al nivel nuevo y avanza desde cero (la barra se vuelve a montar: nunca retrocede).
  const [view, setView] = useState<{ lv: "before" | "after"; v: number; k: number }>({ lv: "before", v: before.progress, k: 0 });
  useEffect(() => {
    if (reduce) { setView({ lv: "after", v: after.progress, k: 1 }); return; }
    const ts: ReturnType<typeof setTimeout>[] = [];
    if (leveled) {
      ts.push(setTimeout(() => setView({ lv: "before", v: 1, k: 0 }), 450));
      ts.push(setTimeout(() => setView({ lv: "after", v: 0, k: 1 }), 1000));
      ts.push(setTimeout(() => setView({ lv: "after", v: after.progress, k: 1 }), 1060));
    } else ts.push(setTimeout(() => setView({ lv: "after", v: after.progress, k: 0 }), 450));
    return () => ts.forEach(clearTimeout);
  }, [reduce, leveled, after.progress]);
  const lv = view.lv === "after" ? after : before;
  const nextIn = repeat ? null : workoutsToNext(xpBefore + xp, perWorkout);

  const [story, setStory] = useState<{ url: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  useEffect(() => () => { if (story) URL.revokeObjectURL(story.url); }, [story]);

  async function makeStory() {
    setBusy(true); setShareMsg(null);
    try {
      const blob = await drawStory({
        title, status, date: new Date(), time: clock(seconds), sets: full ? String(done) : `${done}/${total}`, setsLabel: cap(units), volume: volumeText(volume > 0 ? volume : 0, L), xp: `+${xp}`,
        streak, level: t("{n} (nivel {idx})", { n: t(after.n), idx: after.idx }), prs: rushed ? [] : prs, bananas,
      }, L);
      setStory({ blob, url: URL.createObjectURL(blob) });
    } catch { setShareMsg(t("No pudimos crear la imagen en este teléfono.")); }
    setBusy(false);
  }
  async function share() {
    if (!story) return;
    const r = await shareStory(story.blob, title, L);
    setShareMsg(r === "downloaded" ? t("Imagen descargada. Súbela a tu historia.") : r === "shared" ? t("Listo, compartido.") : null);
  }

  const stats: { icon: React.ReactNode; big: string; small: string }[] = [
    { icon: <Timer weight="duotone" className="size-5 text-ink/70" />, big: clock(seconds), small: t("tiempo") },
    { icon: <Barbell weight="duotone" className="size-5 text-ink/70" />, big: `${done}/${total}`, small: units },
    { icon: <BananaCoin className="size-5 text-banana-ink" />, big: `+${shownXp}`, small: repeat ? t("XP (repetición)") : t("XP ganados") },
    { icon: <BananaFlame className="size-5 text-ember-ink" />, big: String(streak), small: streak === 1 ? t("día de racha") : t("días de racha") },
  ];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-paper">
      <Confetti />
      <div tabIndex={0} role="region" aria-label={t("Resumen del entreno")} className="flex-1 overflow-y-auto overflow-x-hidden px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-6 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-banana/60">
        <div className="mx-auto w-full max-w-sm stagger text-center">
          <div><span className="mx-auto grid place-items-center size-28 rounded-[2.25rem] bg-banana shadow-lift animate-pop">
            {leveled ? <LevelIcon idx={after.idx} className="size-16" title={t(after.n)} /> : <BananaFlame weight="fill" className="size-16 text-ember-ink" />}
          </span></div>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-ink">{leveled ? t("Subiste a {n}", { n: t(after.n) }) : full ? t("Entreno completado") : t("Entreno guardado")}</h1>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-lg font-semibold text-muted"><BrandIcon name={icon} className="size-5 text-banana-ink" />{title}</p>
          {!full && <p className="mt-1 text-sm font-semibold text-muted tabular-nums">{t("Sesión parcial: {done} de {total} {unit}. Cuenta igual para tu racha.", { done, total, unit: units })}</p>}

          <div className="mt-6 card text-left">
            <ul role="list" className="grid grid-cols-2">
              {stats.map((s, i) => (
                <li key={s.small} className={`flex items-center gap-3 p-4 ${i % 2 ? "border-l border-line" : ""} ${i > 1 ? "border-t border-line" : ""}`}>
                  <span aria-hidden className="grid place-items-center size-10 shrink-0 rounded-xl bg-cream">{s.icon}</span>
                  <p className="min-w-0 flex flex-col"><span className="text-xl font-extrabold text-ink tabular-nums leading-tight">{s.big}</span><span className="text-xs font-semibold text-muted">{s.small}</span></p>
                </li>
              ))}
            </ul>
            <div className="border-t border-line p-4">
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold text-ink">{t("Bananas del día")}</p>
                <p className="ml-auto text-sm font-bold text-muted tabular-nums">{t("{got} de {total}", { got: bananas.got, total: bananas.total })}</p>
              </div>
              <div className="mt-2 flex gap-1.5" role="img" aria-label={t("{got} de {total} ejercicios completos", { got: bananas.got, total: bananas.total })}>
                {Array.from({ length: bananas.total }, (_, i) => i < bananas.got ? <GoldBanana key={i} className="size-8" pop /> : <span key={i} aria-hidden className="inline-grid size-8 opacity-30"><GoldBanana className="size-8" /></span>)}
              </div>
              {volume > 0 && <p className="mt-2 text-sm text-muted">{t(byVoice(voice, { basico: "Sumando todas tus repeticiones, levantaste", intermedio: "Moviste", tecnico: "Volumen total ({u} × reps):" }), { u: wUnit(L) })} <span className="font-bold text-ink tabular-nums">{volumeText(volume, L)}</span>{t(byVoice(voice, { basico: " en total.", intermedio: " en total.", tecnico: "." }))}</p>}
            </div>
            {progress.length > 0 && (
              <div className="border-t border-line p-4">
                <p className="text-sm font-bold text-ink">{t("Desde la vez pasada")}</p>
                <ul className="mt-2 space-y-1.5">{progress.map((p) => <li key={p.name} className="text-sm tabular-nums"><span className="font-bold text-ink">{p.name}:</span> <span className={p.up ? "font-semibold text-ink" : "text-body"}>{p.line}</span></li>)}</ul>
              </div>
            )}
            {next.length > 0 && (
              <div className="border-t border-line p-4">
                <p className="text-sm font-bold text-ink">{t("Lo que cambia la próxima vez")}</p>
                <p className="mt-0.5 text-xs text-muted">{t("Con lo que anotaste hoy, tu plan ya se ajustó:")}</p>
                <ul className="mt-2 space-y-1.5">{next.map((n) => <li key={n.name} className="text-sm"><span className="font-bold text-ink">{n.name}:</span> <span className="text-body">{n.line}</span></li>)}</ul>
              </div>
            )}
            <div className={`border-t border-line p-4 ${leveled ? "bg-banana-soft/70" : ""}`}>
              {leveled && <p className="mb-2 text-xs font-extrabold text-banana-ink">{t("Nivel nuevo desbloqueado")}</p>}
              <div className="flex items-center gap-2.5">
                <span key={view.lv} className={`grid place-items-center shrink-0 rounded-xl ${leveled ? "size-11 bg-banana" : "size-7"} ${view.lv === "after" && leveled ? "animate-pop" : ""}`}>
                  <LevelIcon idx={lv.idx} className={leveled ? "size-7 text-ink!" : "size-7"} />
                </span>
                <div className="min-w-0">
                  <p className="font-extrabold leading-tight text-ink">{t(lv.n)} <span className="font-bold text-muted">{t("(nivel {idx})", { idx: lv.idx })}</span></p>
                  <p className="text-xs font-semibold text-muted tabular-nums">{view.lv === "before" && leveled ? t("Subiendo a {n}", { n: t(after.n) }) : after.next ? t("{xp} XP para {n}", { xp: after.toNext, n: t(after.next.n) }) : t("Nivel máximo")}</p>
                </div>
              </div>
              <ProgressBar key={view.k} value={view.v} min={0.04} className="mt-3 h-2.5" fill="bg-ember" label={t("Progreso del nivel {idx}", { idx: lv.idx })} />
              {after.next && nextIn != null && (
                <p className="mt-2 text-xs font-semibold text-muted">{nextIn === 1 ? t("Con entrenos completos como este, llegas a {level} en tu próximo entreno.", { level: t(after.next.n) }) : t("Con entrenos completos como este, llegas a {level} en unos {n} entrenos.", { level: t(after.next.n), n: nextIn })}</p>
              )}
            </div>
          </div>

          {repeat && <p className="mt-3 flex gap-2.5 rounded-2xl bg-cream p-3 text-left text-sm text-ink"><BananaCoin className="size-5 shrink-0 text-banana-ink" /><span>{t("Ya habías hecho este entreno hoy: queda en tu historial, pero no suma XP.")}</span></p>}
          {rushed && <p className="mt-3 flex gap-2.5 rounded-2xl bg-cream p-3 text-left text-sm text-ink"><Timer weight="duotone" className="size-5 shrink-0 text-ink/70" /><span>{t("Registraste las series muy rápido. El día cuenta para tu racha, pero los XP y los récords se ganan cuando cada serie lleva su tiempo real.")}</span></p>}
          {prs.length > 0 && !rushed && (
            <div className="mt-3 rounded-[1.5rem] bg-banana p-4 text-left">
              <p className="font-extrabold text-ink flex items-center gap-2"><BananaTrophy weight="fill" className="size-6" /> {prs.length === 1 ? t("Récord personal") : t("{n} récords personales", { n: prs.length })}</p>
              <p className="text-sm text-ink/80">{prs.join(", ")}</p>
            </div>
          )}
          {saveMsg && <p className="mt-3 text-sm text-banana-ink">{saveMsg}</p>}
          {/* Una sola oferta a la vez: en el primer entreno, la del plan (debajo del logro). */}
          {condoNudge ? <CondoWorkoutOffer nudge={condoNudge} /> : firstOffer && <FirstWorkoutOffer userId={firstOffer} />}
          {!firstOffer && !condoNudge && full && !repeat && nutritionUpsell && <WeeklyNutritionUpsell {...nutritionUpsell} />}
          {testimonial && <TestimonialAsk />}
          {!repeat && <RecapNext week={week} />}

          <div className="mt-3 card p-4 text-left" aria-live="polite">
            <p className="flex items-center gap-1.5 text-sm font-bold text-ink">{coach ? <CoachPic src={coach.avatar} size={24} className="size-6 rounded-lg object-cover" iconClassName="size-4" /> : <Monkey className="size-5 text-banana-ink" />}{coach?.name ?? "Coach Banana"}</p>
            {feedback ? <><p className="mt-1 text-[15px] text-ink leading-relaxed animate-enter">{feedback}</p><ReportAnswer source="entreno" text={feedback} /></> : <p className="mt-2 flex gap-1" aria-label={t("Analizando tu entreno")}>{[0, 1, 2].map((d) => <span key={d} className="size-2 rounded-full bg-faint animate-bounce" style={{ animationDelay: `${d * 120}ms` }} />)}</p>}
          </div>
          {coachPrompt && !repeat && <CoachPrompt where="resumen" home={coachPrompt.home} coach={coach} className="mt-4" />}
        </div>
      </div>
      <footer className="px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-line bg-white/95">
        <div className="mx-auto flex max-w-sm gap-2">
          <button type="button" onClick={makeStory} disabled={busy} className="btn-ghost h-14 flex-1 text-base"><ShareNetwork weight="bold" className="size-5" />{busy ? t("Creando…") : t("Compartir")}</button>
          <Link href="/app" className="btn-primary h-14 flex-1 text-base">{t("Listo")}</Link>
        </div>
      </footer>

      <Sheet open={!!story} onClose={() => setStory(null)} className="max-h-[92dvh] overflow-y-auto">
        <div className="px-5">
          <SheetTitle className="text-2xl font-extrabold text-ink">{t("Tu historia")}</SheetTitle>
          <p className="text-sm text-muted">{t("Lista para Instagram o WhatsApp.")}</p>
          {story && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={story.url} alt={t("Tarjeta del entreno {title}, {status}: {time}, {sets}, racha de {streak}", { title, status: status.toLowerCase(), time: clock(seconds), sets: full ? plural(done, t("serie"), t("series")) : t("{done} de {total} {unit}", { done, total, unit: units }), streak })} className="mx-auto mt-4 aspect-[9/16] w-full max-w-[240px] rounded-2xl shadow-lift" />
          )}
          {shareMsg && <p role="status" className="mt-3 text-center text-sm font-semibold text-ink">{shareMsg}</p>}
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => story && downloadBlob(story.blob)} className="btn-ghost h-13 flex-1"><DownloadSimple weight="bold" className="size-5" />{t("Descargar")}</button>
            <button type="button" onClick={share} data-autofocus className="btn-banana h-13 flex-1"><ShareNetwork weight="bold" className="size-5" />{t("Compartir")}</button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
