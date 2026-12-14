"use client";
// Vista previa del primer entreno en la pantalla del plan (antes de pedir el correo y el pago): el mismo entreno que la
// app le va a dar (firstSessionDay), con el primer ejercicio completo (animación del mono, series y técnica) y el resto
// a la vista pero cerrado. Muestra el producto por dentro sin regalar acceso. No inventa pesos: el primer entreno se
// calibra en la primera serie, y así lo dice.
import { ExerciseMotion } from "@/components/exercise-motion";
import { Lock } from "@/components/icons";
import { firstSessionDay, planWeek, scheduleFor, type PlannedExercise } from "@/lib/engine";
import { TECH } from "@/lib/engine/technique";
import { tr } from "@/lib/i18n/t";
import type { Locale } from "@/lib/i18n/locale";
import type { Onboard } from "./actions";

const reps = (e: PlannedExercise) => (e.cfg.unit === "s" ? `${e.cfg.sets} × ${e.cfg.lo}–${e.cfg.hi} s` : `${e.cfg.sets} × ${e.cfg.lo}–${e.cfg.hi}`);

export function FirstWorkoutPreview({ full, locale }: { full: Pick<Onboard, "days" | "equipment" | "level" | "minutes">; locale: Locale }) {
  const t = tr(locale);
  const opts = { equipment: full.equipment, level: full.level ?? "intermedio", minutes: full.minutes };
  const base = planWeek(0, scheduleFor(full.days), opts).find((d) => d.tpl);
  if (!base) return null;
  const day = firstSessionDay(base, opts);
  const [first, ...rest] = day.exercises;
  if (!first) return null;
  const tech = TECH[first.id];
  return (
    <section aria-labelledby="primer-entreno" className="card mt-3 overflow-hidden p-0">
      <div className="flex items-baseline justify-between gap-3 px-4 pt-4">
        <h2 id="primer-entreno" className="text-sm font-bold text-ink">{t("Tu primer entreno, por dentro")}</h2>
        <span className="text-xs font-semibold text-muted tabular-nums">~{day.mins} min · {day.exercises.length} {t("ejercicios")}</span>
      </div>

      <div className="mt-3 px-4">
        {tech?.anim && <ExerciseMotion anim={tech.anim} label={false} className="h-48 w-full rounded-2xl bg-cream" />}
        <div className="mt-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-peel">{t("Ejercicio 1")} · {t(first.muscle)}</p>
            <p className="mt-0.5 text-lg font-extrabold leading-tight text-ink text-balance">{t(first.name)}</p>
          </div>
          <span className="shrink-0 rounded-xl bg-ink px-2.5 py-1.5 text-sm font-extrabold text-white tabular-nums">{reps(first)}</span>
        </div>
        {tech?.cues?.length ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {tech.cues.slice(0, 3).map((c) => <li key={c} className="rounded-full bg-cream px-2.5 py-1 text-xs font-semibold text-ink">{t(c)}</li>)}
          </ul>
        ) : null}
        <p className="mt-2 text-xs text-muted text-pretty">{t("El peso lo calibras en tu primera serie: la app te dice si subir o bajar.")}</p>
      </div>

      <div className="relative mt-4 border-t border-line">
        <ul aria-hidden className="select-none px-4 py-2 blur-[3px]">
          {rest.map((e, i) => (
            <li key={e.id} className="flex items-center justify-between gap-3 border-b border-line/70 py-2.5 last:border-0">
              <span className="text-sm font-bold text-ink">{i + 2}. {t(e.name)}</span>
              <span className="text-xs font-semibold text-muted tabular-nums">{reps(e)}</span>
            </li>
          ))}
        </ul>
        <p className="sr-only">{t("Los otros {n} ejercicios se abren al activar tu plan.", { n: rest.length })}</p>
        <div aria-hidden className="absolute inset-0 grid place-items-center bg-gradient-to-b from-white/30 to-white/80">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-white shadow-sm">
            <Lock weight="bold" className="size-3.5" />{t("+{n} ejercicios · se abren al activar tu plan", { n: rest.length })}
          </span>
        </div>
      </div>
    </section>
  );
}
