"use client";
// "Tu primer minuto con Coach Banana" (20 dic 2026). Antes de la tarjeta, la persona hace 8 sentadillas guiadas por
// Coach Banana (voz de Julian, animación al mismo compás, contador grande, vibración en Android). Al terminar: confeti,
// su racha en 1 día (se guarda de verdad: daily_logs de hoy cuenta como día activo) y su Nivel 1. Después la tarjeta
// aparece como el paso que desbloquea el resto de su primer entreno.
//
// No es una prueba gratis: es un minuto de muestra, y el pago sigue siendo primero para todo lo demás. Nada es inventado.
// La voz necesita un toque (los navegadores no dejan sonar audio sin él), por eso empieza con un botón grande.
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { track } from "@/components/analytics";
import { Confetti } from "@/components/confetti";
import { ExerciseMotion } from "@/components/exercise-motion";
import { Check, Fire, Lock, Play, SpeakerHigh, SpeakerSlash } from "@/components/icons";
import { LevelBadge } from "@/components/levels/level-badge";
import { levelAt } from "@/lib/gamify";
import type { SheetPhase } from "@/lib/exercise-frames";
import { tr } from "@/lib/i18n/t";
import type { Locale } from "@/lib/i18n/locale";
import { markFirstMinute } from "./actions";

/** Voz de Coach Banana (Julian, ElevenLabs vía Higgsfield, 20 dic 2026). */
const VOZ = "https://d8j0ntlcm91z4.cloudfront.net/user_3KlOTMXim7g88SAyF4A03SG6JZ6/";
const CLIPS = {
  intro: "hf_20261220_145748_b4e94289-da5a-490f-823c-2be555a184ed.mp3",
  vamos: "hf_20261220_145801_ba643dc6-8def-42b0-a50b-485abf8c63e6.mp3",
  fin: "hf_20261220_145805_8b444bc1-e468-48b3-b47b-bcf21b8aec83.mp3",
  reps: [
    "hf_20261220_145801_04f8d948-938b-4605-8ea4-c713290bd1d3.mp3",
    "hf_20261220_145749_b063ddeb-5107-4f9c-ab4e-356181bc858d.mp3",
    "hf_20261220_145801_71d3234b-ddfb-48e1-9cd5-6bad8f97e42d.mp3",
    "hf_20261220_145748_462febc6-76c5-4dd2-b1b3-8592ef85604e.mp3",
    "hf_20261220_145749_62c06f6f-5e2c-4efb-bf47-652790b4bb30.mp3",
    "hf_20261220_145801_a5792e85-c091-47a5-86bf-9724c9bd9708.mp3",
    "hf_20261220_145749_0c0c01cb-6804-494d-8287-cae5c3f4bcc2.mp3",
    "hf_20261220_145748_87203032-ca6e-43dd-aeb0-c7db83250e5d.mp3",
  ],
};
export const FIRST_MINUTE_REPS = CLIPS.reps.length;
/** Una sentadilla: baja 1.6 s, abajo 0.3 s, sube 0.9 s, arriba 0.4 s. La animación y el contador van con este compás. */
const REP_MS = 3200;
const PHASES: SheetPhase[] = [["B", 1.6, "Baja", "ecc"], ["B", 0.3, "Abajo", "hold"], ["A", 0.9, "Sube", "con"], ["A", 0.4, "Arriba", "hold"]];
/** La intro espera a que Coach Banana termine de hablar (mínimo 4 s, máximo 9 s si el audio no llega o no suena). */
const INTRO_MIN_MS = 4000, INTRO_MAX_MS = 9000;
const COUNT_MS = 3000;
const LS = "bb.primerMinuto";

export const firstMinuteDone = () => { try { return localStorage.getItem(LS) === "hecho"; } catch { return false; } };

type Stage = "ready" | "intro" | "count" | "reps" | "done";

export function PrimerMinuto({ name, sex, remaining, locale, onFinish, onSkip }: {
  name: string; sex: string | null; remaining: number; locale: Locale;
  onFinish: () => void; onSkip: () => void;
}) {
  const t = tr(locale);
  const first = name.trim().split(/\s+/)[0] ?? "";
  const [stage, setStage] = useState<Stage>("ready");
  const [rep, setRep] = useState(0);
  const [count, setCount] = useState(3);
  const [muted, setMuted] = useState(false);
  const [reduced, setReduced] = useState(false);
  const timers = useRef<number[]>([]);
  const audio = useRef<Record<string, HTMLAudioElement>>({});
  const mutedRef = useRef(false);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    track("first_minute", { stage: "view" });
    const ts = timers.current, au = audio.current;
    return () => { ts.forEach((x) => window.clearTimeout(x)); Object.values(au).forEach((a) => a.pause()); };
  }, []);

  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)); };
  const play = (file: string) => {
    if (mutedRef.current) return;
    try {
      const a = audio.current[file] ?? new Audio(VOZ + file);
      audio.current[file] = a;
      a.currentTime = 0;
      void a.play().catch(() => { /* sin audio: el texto y el contador guían igual */ });
    } catch { /* navegador sin audio */ }
  };
  const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms); } catch { /* iPhone no vibra desde la web */ } };

  const start = useCallback(() => {
    track("first_minute", { stage: "start" });
    // Precarga en el toque (iOS solo deja sonar audio creado en un gesto).
    // En iPhone (y el navegador de Instagram) cada audio se "desbloquea" sonándolo en silencio dentro del toque; si no, los
    // números no suenan después.
    for (const f of [CLIPS.intro, CLIPS.vamos, CLIPS.fin, ...CLIPS.reps]) {
      const a = new Audio(VOZ + f); a.preload = "auto"; audio.current[f] = a;
      if (f !== CLIPS.intro) { a.muted = true; void a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; }); }
    }
    setStage("intro");
    const t0 = Date.now();
    let went = false;
    const afterIntro = (f: () => void) => {
      const go = () => { if (went) return; went = true; f(); };
      const a = audio.current[CLIPS.intro];
      a?.addEventListener("ended", () => later(Math.max(300, INTRO_MIN_MS - (Date.now() - t0)), go), { once: true });
      later(INTRO_MAX_MS, go);
    };
    play(CLIPS.intro);
    afterIntro(() => {
      setStage("count"); setCount(3); play(CLIPS.vamos); buzz(30);
      later(1000, () => { setCount(2); buzz(30); });
      later(2000, () => { setCount(1); buzz(30); });
      later(COUNT_MS, () => {
        setStage("reps");
        CLIPS.reps.forEach((f, i) => later(i * REP_MS + REP_MS * 0.6, () => { setRep(i + 1); play(f); buzz(45); }));
        later(CLIPS.reps.length * REP_MS + 400, () => {
          setStage("done"); play(CLIPS.fin); buzz([60, 80, 120]);
          try { localStorage.setItem(LS, "hecho"); } catch { /* modo privado */ }
          track("first_minute", { stage: "done" });
          void markFirstMinute().catch(() => null);
        });
      });
    });
  }, []);

  const toggleMute = () => { mutedRef.current = !mutedRef.current; setMuted(mutedRef.current); if (mutedRef.current) Object.values(audio.current).forEach((a) => a.pause()); };
  const skip = () => { timers.current.forEach((x) => window.clearTimeout(x)); Object.values(audio.current).forEach((a) => a.pause()); track("first_minute", { stage: "skip" }); onSkip(); };
  const lv = levelAt(1, sex);

  if (stage === "done") {
    return (
      <section aria-labelledby="pm-hecho" className="relative space-y-4">
        {!reduced && <Confetti n={56} />}
        <div className="pm-pop flex flex-col items-center text-center">
          <span className="grid size-20 place-items-center rounded-full bg-peel text-white shadow-lg"><Check weight="bold" className="size-10" aria-hidden /></span>
          <h1 id="pm-hecho" className="mt-4 text-[28px] font-extrabold leading-tight tracking-tight text-ink text-balance">{t("¡Primer ejercicio hecho!")}</h1>
          <p className="mt-2 text-lg font-bold text-ink text-pretty">{first ? t("{name}, ya empezaste. Hoy eres alguien que entrena.", { name: first }) : t("Ya empezaste. Hoy eres alguien que entrena.")}</p>
        </div>
        <ul className="grid grid-cols-2 gap-2.5">
          <li className="pm-rise flex items-center gap-3 rounded-3xl bg-ink p-3.5 text-white" style={{ animationDelay: "250ms" }}>
            <Fire weight="fill" className="size-8 shrink-0 text-banana" aria-hidden />
            <span><span className="block text-2xl font-extrabold leading-none tabular-nums">1</span><span className="text-xs font-bold text-white/80">{t("día de racha")}</span></span>
          </li>
          <li className="pm-rise flex items-center gap-3 rounded-3xl bg-banana-soft p-3.5" style={{ animationDelay: "400ms" }}>
            <LevelBadge idx={1} size="sm" sex={sex} />
            <span className="min-w-0"><span className="block text-xs font-bold text-banana-ink">{t("Nivel 1")}</span><span className="block truncate text-sm font-extrabold text-ink">{t(lv.n)}</span></span>
          </li>
        </ul>
        {remaining > 0 && (
          <div className="pm-rise rounded-3xl border border-line bg-white p-4" style={{ animationDelay: "550ms" }}>
            <p className="text-sm font-extrabold text-ink">{t("Tu primer entreno")}</p>
            <div className="mt-2 flex gap-1" aria-hidden>
              <span className="h-2 flex-1 rounded-full bg-peel" />
              {Array.from({ length: remaining }, (_, i) => <span key={i} className="h-2 flex-1 rounded-full bg-line" />)}
            </div>
            <p className="mt-2.5 flex items-center gap-1.5 text-sm font-semibold text-ink"><Check weight="bold" className="size-4 text-peel" aria-hidden />{t("Calentamiento hecho")}</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-body"><Lock weight="bold" className="size-4 text-muted" aria-hidden />{t("{n} ejercicios más te esperan hoy", { n: remaining })}</p>
          </div>
        )}
        <button type="button" onClick={onFinish} data-cta="primer-minuto-desbloquear" className="btn-banana h-14 w-full text-lg">{t("Desbloquear mi entreno completo")}</button>
      </section>
    );
  }

  if (stage === "ready") {
    return (
      <section aria-labelledby="pm-titulo" className="space-y-4">
        <div className="relative overflow-hidden rounded-[2rem] bg-banana p-5">
          <p className="text-xs font-extrabold uppercase tracking-[.14em] text-banana-ink">{t("Antes de pagar nada")}</p>
          <h1 id="pm-titulo" className="mt-1 max-w-[16rem] text-[28px] font-extrabold leading-[1.05] tracking-tight text-ink text-balance">{first ? t("{name}, hagamos tu primer ejercicio juntos", { name: first }) : t("Hagamos tu primer ejercicio juntos")}</h1>
          <p className="mt-2 max-w-[15rem] text-[15px] font-semibold text-ink/80 text-pretty">{t("8 sentadillas, menos de un minuto. Yo te cuento cada una.")}</p>
          <span aria-hidden className="absolute -bottom-3 -right-4 block size-36">
            <Image src="/brand/mascota-sola.webp" alt="" fill sizes="160px" className="object-contain drop-shadow-xl" />
          </span>
        </div>
        <ul className="space-y-2 text-[15px] text-body">
          {[t("Sube el volumen: Coach Banana te habla"), t("Ponte de pie, con espacio para bajar"), t("Sin equipo: lo puedes hacer donde estás")].map((l) => (
            <li key={l} className="flex items-center gap-2"><Check weight="bold" className="size-4 shrink-0 text-peel" aria-hidden />{l}</li>
          ))}
        </ul>
        <button type="button" onClick={start} data-cta="primer-minuto-empezar" className="btn-banana pm-breathe h-16 w-full text-lg"><Play weight="fill" className="size-5" aria-hidden />{t("Empezar mi primer ejercicio")}</button>
        <button type="button" onClick={skip} className="tap mx-auto block min-h-11 text-sm font-semibold text-muted underline underline-offset-4">{t("Ahora no, ir a mi plan")}</button>
      </section>
    );
  }

  // intro / count / reps
  const cue = stage === "intro" ? t("Pies al ancho de los hombros y el pecho arriba.") : stage === "count" ? t("¡Prepárate!") : rep >= FIRST_MINUTE_REPS - 1 ? t("¡Una más!") : t("Baja como si te sentaras en una silla.");
  return (
    <section aria-label={t("Tu primer ejercicio con Coach Banana")} className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-extrabold text-ink">{t("Sentadillas")}</p>
        <button type="button" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? t("Activar la voz") : t("Silenciar la voz")} className="tap grid size-11 place-items-center rounded-full bg-cream text-ink">
          {muted ? <SpeakerSlash weight="bold" className="size-5" aria-hidden /> : <SpeakerHigh weight="bold" className="size-5" aria-hidden />}
        </button>
      </div>
      <div className="relative overflow-hidden rounded-[2rem] bg-cream">
        <ExerciseMotion key={stage === "reps" ? "reps" : "pre"} anim="squat_bw" label={false} phases={PHASES} className="aspect-square w-full" />
        {/* El número va en la esquina: Coach Banana se ve completo haciendo el movimiento. */}
        <div className="pointer-events-none absolute right-3 top-3" aria-live="polite">
          {stage === "count" ? (
            <span key={count} className="pm-count grid size-20 place-items-center rounded-full bg-ink text-5xl font-extrabold text-banana tabular-nums shadow-xl">{count}</span>
          ) : stage === "reps" && rep > 0 ? (
            <span key={rep} className="pm-count flex items-baseline rounded-3xl bg-ink px-4 py-2 font-extrabold tabular-nums text-white shadow-xl"><span className="text-5xl">{rep}</span><span className="ml-0.5 text-lg text-white/60">/{FIRST_MINUTE_REPS}</span></span>
          ) : null}
        </div>
      </div>
      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: FIRST_MINUTE_REPS }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-full transition-colors duration-300 ${i < rep ? "bg-peel" : "bg-line"}`} />)}
      </div>
      <div className="flex items-start gap-3 rounded-2xl bg-ink p-3 pr-4 text-white">
        <span aria-hidden className="relative size-10 shrink-0 overflow-hidden rounded-xl bg-banana">
          <Image src="/brand/mascota-sola.webp" alt="" fill sizes="96px" className="origin-[52%_4%] scale-[2.5] object-cover" />
        </span>
        <p className="min-w-0 self-center text-[15px] font-bold leading-snug text-pretty" aria-live="polite">{cue}</p>
      </div>
      <button type="button" onClick={skip} className="tap mx-auto block min-h-11 text-sm font-semibold text-muted underline underline-offset-4">{t("Saltar")}</button>
    </section>
  );
}
