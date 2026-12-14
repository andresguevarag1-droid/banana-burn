"use client";
// Vista previa del primer entreno en la pantalla del plan (antes de pedir el correo y el pago): el mismo entreno que la
// app le va a dar (firstSessionDay según equipo y nivel). El ejercicio 1 se ve completo, con Coach Banana haciéndolo
// animado (fases, flechas, músculo y consejos); los demás se nombran pero sus series quedan cerradas. Muestra el producto
// por dentro sin regalar acceso. No inventa pesos: el primer entreno se calibra en la primera serie, y así lo dice.
import Image from "next/image";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { ExerciseMotion } from "@/components/exercise-motion";
import { ArrowRight, Barbell, Lock, Timer } from "@/components/icons";
import { firstSessionDay, planWeek, scheduleFor, type PlannedExercise } from "@/lib/engine";
import { TECH } from "@/lib/engine/technique";
import { tr } from "@/lib/i18n/t";
import type { Locale } from "@/lib/i18n/locale";
import type { Onboard } from "./actions";

const reps = (e: PlannedExercise) => (e.cfg.unit === "s" ? `${e.cfg.sets} × ${e.cfg.hi} s` : `${e.cfg.sets} × ${e.cfg.lo}–${e.cfg.hi}`);
const PLACE: Record<Onboard["equipment"], string> = { gym: "En el gym", mixto: "En el gym", casa: "En casa", ninguno: "Sin equipo" };

/** La frase ya va firmada por "Coach Banana": se le quita el nombre del inicio para no repetirlo. */
const sinNombre = (s: string) => { const r = s.replace(/^Coach Banana\s+/, ""); return r === s ? s : r.charAt(0).toUpperCase() + r.slice(1); };

/** La frase de Coach Banana viene con <b>…</b> (texto nuestro): se pinta en negrita sin usar HTML crudo. */
function CoachLine({ text }: { text: string }) {
  const parts = text.split(/<\/?b>/);
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i} className="font-extrabold text-ink">{p}</strong> : <Fragment key={i}>{p}</Fragment>))}</>;
}

export function FirstWorkoutPreview({ full, locale, href }: { full: Pick<Onboard, "days" | "equipment" | "level" | "minutes">; locale: Locale; href: string }) {
  const t = tr(locale);
  const opts = { equipment: full.equipment, level: full.level ?? "intermedio", minutes: full.minutes };
  const base = planWeek(0, scheduleFor(full.days), opts).find((d) => d.tpl);
  if (!base) return null;
  const day = firstSessionDay(base, opts);
  const [first, ...rest] = day.exercises;
  if (!first) return null;
  const tech = TECH[first.id];
  const total = day.exercises.length;

  return (
    <Reveal>
    <section aria-labelledby="primer-entreno" className="relative mt-4 overflow-hidden rounded-[1.75rem] bg-ink p-4 text-white shadow-[0_24px_50px_-28px_rgba(20,15,0,.75)]">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-banana/25 blur-3xl" />
      <div className="relative">
        <p className="text-xs font-bold uppercase tracking-[.14em] text-banana">{t("Tu día 1, hoy mismo")}</p>
        <h2 id="primer-entreno" className="mt-1 text-[26px] font-extrabold leading-[1.1] tracking-tight text-balance">{t("Así arranca tu primer entreno")}</h2>
        <p className="mt-1.5 text-sm text-white/65 text-pretty">{t("Lo que vas a hacer hoy, con Coach Banana a tu lado en cada serie.")}</p>
        <ul className="mt-3 flex flex-wrap gap-1.5 text-xs font-bold">
          <li className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15"><Timer weight="duotone" aria-hidden className="size-3.5 text-banana" />~{day.mins} min</li>
          <li className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15"><Barbell weight="duotone" aria-hidden className="size-3.5 text-banana" />{total} {t("ejercicios")}</li>
          <li className="rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15">{t(PLACE[full.equipment])}</li>
        </ul>

        <div className="mt-4 overflow-hidden rounded-[1.4rem] bg-[#FFFBEA] text-ink shadow-[0_16px_40px_-22px_rgba(255,200,0,.55)]">
          {tech?.anim && (
            <div className="relative bg-banana px-4 pb-2 pt-4 [&_.motion-hud]:gap-2 [&_.motion-label]:text-center [&_.motion-label]:text-[13px] [&_.motion-label]:leading-5 [&_.motion-label]:tracking-[.12em] [&_.motion-track]:h-1.5 [&_.motion-track]:gap-1 [&_.motion-seg]:bg-ink/15">
              <ExerciseMotion anim={tech.anim} mus={tech.mus} cues={tech.cues?.slice(0, 3)} className="h-[22rem] w-full" />
            </div>
          )}
          <div className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wide text-peel">{t("Ejercicio {i} de {n}", { i: 1, n: total })}</p>
                <p className="mt-0.5 text-xl font-extrabold leading-tight text-balance">{t(first.name)}</p>
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[
                [String(first.cfg.sets), t("series")],
                [first.cfg.unit === "s" ? `${first.cfg.hi} s` : `${first.cfg.lo}–${first.cfg.hi}`, first.cfg.unit === "s" ? t("por serie") : t("reps")],
                [`${first.cfg.rest} s`, t("descanso")],
              ].map(([v, k]) => (
                <div key={k} className="rounded-2xl bg-ink px-2 py-2.5 text-white">
                  <dd className="text-xl font-extrabold leading-none tabular-nums">{v}</dd>
                  <dt className="mt-1 text-[10px] font-bold uppercase tracking-wide text-white/60">{k}</dt>
                </div>
              ))}
            </dl>
            {tech?.mono && (
              <div className="mt-3 flex items-end gap-2">
                <Image src="/brand/mascota-sola.webp" alt="" width={40} height={40} className="size-10 shrink-0 rounded-full bg-banana object-cover object-top ring-2 ring-white" />
                <p className="relative flex-1 rounded-2xl rounded-bl-md bg-banana/30 px-3 py-2.5 text-sm leading-snug text-ink/80 text-pretty">
                  <span className="mb-0.5 block text-[11px] font-extrabold uppercase tracking-wide text-ink">Coach Banana</span>
                  <CoachLine text={sinNombre(tech.mono)} />
                </p>
              </div>
            )}
            <p className="mt-2.5 text-xs text-muted text-pretty">{t("El peso lo calibras en tu primera serie: la app te dice si subir o bajar.")}</p>
          </div>
        </div>

        {rest.length > 0 && (
          <ol className="mt-3 space-y-2" aria-label={t("Lo que sigue en tu entreno")}>
            {rest.map((e, i) => (
              <li key={e.id} className="flex items-center gap-3 rounded-2xl bg-white/[.06] px-3 py-2.5 ring-1 ring-white/10">
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white/10 text-sm font-extrabold tabular-nums">{i + 2}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{t(e.name)}</span>
                  <span className="block text-xs text-white/55">{t(e.muscle)}</span>
                </span>
                <span aria-hidden className="select-none rounded-lg bg-white/10 px-2 py-1 text-xs font-bold tabular-nums text-white/70 blur-[3px]">{reps(e)}</span>
                <Lock weight="bold" aria-hidden className="size-4 shrink-0 text-banana" />
              </li>
            ))}
          </ol>
        )}

        <p className="mt-4 text-center text-xs font-semibold text-white/60 text-pretty">{t("Al activar tu plan se abren los {n} ejercicios, tu semana completa y tus comidas.", { n: total })}</p>
        <Link href={href} data-cta="plan-listo-primer-entreno" className="btn-banana mt-2 w-full h-[52px] text-[15px] transition-transform duration-150 ease-out active:scale-[.97]">
          {t("Guardar mi plan y desbloquear el entreno")} <ArrowRight className="size-4" />
        </Link>
      </div>
    </section>
    </Reveal>
  );
}

/** Entra una sola vez al aparecer en pantalla (300 ms, opacidad y 12 px). Con "reducir movimiento" aparece directo. */
function Reveal({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { rootMargin: "0px 0px -15% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`transition-[opacity,transform] duration-300 ease-[cubic-bezier(.23,1,.32,1)] ${shown ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"}`}>{children}</div>;
}
