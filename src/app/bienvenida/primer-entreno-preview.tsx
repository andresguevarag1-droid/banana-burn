"use client";
// Vista previa del primer entreno en la pantalla del plan (antes de pedir el correo y el pago): el mismo entreno que la
// app le va a dar (firstSessionDay según equipo y nivel). El ejercicio 1 se ve completo, con Coach Banana haciéndolo
// animado (fases, flechas, músculo y consejos); los demás se nombran pero sus series quedan cerradas. Muestra el producto
// por dentro sin regalar acceso. No inventa pesos: el primer entreno se calibra en la primera serie, y así lo dice.
import Image from "next/image";
import Link from "next/link";
import { Fragment } from "react";
import { ExerciseMotion } from "@/components/exercise-motion";
import { ArrowRight, Barbell, Lock, Timer } from "@/components/icons";
import { firstSessionDay, planWeek, scheduleFor, type PlannedExercise } from "@/lib/engine";
import { TECH } from "@/lib/engine/technique";
import { tr } from "@/lib/i18n/t";
import type { Locale } from "@/lib/i18n/locale";
import type { Onboard } from "./actions";

const reps = (e: PlannedExercise) => (e.cfg.unit === "s" ? `${e.cfg.sets} × ${e.cfg.hi} s` : `${e.cfg.sets} × ${e.cfg.lo}–${e.cfg.hi}`);
const PLACE: Record<Onboard["equipment"], string> = { gym: "En el gym", mixto: "En el gym", casa: "En casa", ninguno: "Sin equipo" };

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
    <section aria-labelledby="primer-entreno" className="relative mt-4 overflow-hidden rounded-[1.75rem] bg-ink p-4 text-white shadow-[0_24px_50px_-28px_rgba(20,15,0,.75)]">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-banana/25 blur-3xl" />
      <div className="relative">
        <p className="text-xs font-bold uppercase tracking-[.14em] text-banana">{t("Tu día 1, hoy mismo")}</p>
        <h2 id="primer-entreno" className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-balance">{t("Así arranca tu primer entreno")}</h2>
        <ul className="mt-3 flex flex-wrap gap-1.5 text-xs font-bold">
          <li className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15"><Timer weight="duotone" aria-hidden className="size-3.5 text-banana" />~{day.mins} min</li>
          <li className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15"><Barbell weight="duotone" aria-hidden className="size-3.5 text-banana" />{total} {t("ejercicios")}</li>
          <li className="rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15">{t(PLACE[full.equipment])}</li>
        </ul>

        <div className="mt-4 overflow-hidden rounded-[1.4rem] bg-[#FFFBEA] text-ink">
          {tech?.anim && <div className="px-4 pt-4 [&_.motion-hud]:gap-2 [&_.motion-label]:text-center [&_.motion-label]:text-[13px] [&_.motion-label]:leading-5 [&_.motion-label]:tracking-[.12em] [&_.motion-track]:h-1.5 [&_.motion-track]:gap-1"><ExerciseMotion anim={tech.anim} mus={tech.mus} cues={tech.cues?.slice(0, 3)} className="h-[22rem] w-full" /></div>}
          <div className="p-4 pt-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wide text-peel">{t("Ejercicio {i} de {n}", { i: 1, n: total })}</p>
                <p className="mt-0.5 text-xl font-extrabold leading-tight text-balance">{t(first.name)}</p>
              </div>
              <span className="shrink-0 rounded-2xl bg-ink px-3 py-2 text-center text-white">
                <span className="block text-lg font-extrabold leading-none tabular-nums">{reps(first)}</span>
                <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-wide text-white/60">{t("series × reps")}</span>
              </span>
            </div>
            {tech?.mono && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl bg-banana/25 px-3 py-2.5 text-sm leading-snug text-ink/80 text-pretty">
                <Image src="/brand/mascota-sola.webp" alt="" width={32} height={32} className="size-8 shrink-0 rounded-full bg-banana object-cover object-top" />
                <span><CoachLine text={tech.mono} /></span>
              </p>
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

        <Link href={href} data-cta="plan-listo-primer-entreno" className="btn-banana mt-4 w-full h-12 text-sm">
          {t("Guardar mi plan y desbloquear el entreno")} <ArrowRight className="size-4" />
        </Link>
      </div>
    </section>
  );
}
