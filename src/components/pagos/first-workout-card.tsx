"use client";
// Pantalla de pago (27 dic 2026): lo que la persona recibe hoy, justo antes de la tarjeta. En diciembre 51 personas llegaron a la
// tarjeta y 4 la tocaron: la pantalla pedía pagar sin mostrar nada de su plan. Es el primer entreno que la app le va a dar de
// verdad (firstSessionDay, con su equipo, nivel y minutos). Compacto a propósito: el formulario tiene que seguir a la vista.
import { ExerciseStill } from "@/components/exercise-motion";
import { firstSessionDay, planWeek, scheduleFor, type PlannedDay } from "@/lib/engine";
import { TECH } from "@/lib/engine/technique";
import type { TrainSettings } from "@/lib/train-settings";
import { tr, type T } from "@/lib/i18n/t";
import type { Locale } from "@/lib/i18n/locale";

const PLACE: Record<TrainSettings["equipment"], string> = { gym: "en el gym", mixto: "en el gym", casa: "en casa", ninguno: "sin equipo" };

export function firstWorkoutOf(s: TrainSettings): PlannedDay | null {
  const opts = { equipment: s.equipment, level: s.level, minutes: s.minutes };
  const base = planWeek(0, scheduleFor(s.days), opts).find((d) => d.tpl);
  return base ? firstSessionDay(base, opts) : null;
}

/** "Sentadilla goblet, press inclinado y plancha": solo la primera va con mayúscula. */
export function exerciseList(names: string[], t: T): string {
  const low = names.map((n, i) => (i ? n.charAt(0).toLowerCase() + n.slice(1) : n));
  return low.length > 1 ? `${low.slice(0, -1).join(", ")} ${t("y")} ${low[low.length - 1]}` : low[0] ?? "";
}

export function FirstWorkoutCard({ settings, locale }: { settings: TrainSettings; locale: Locale }) {
  const t = tr(locale);
  const day = firstWorkoutOf(settings);
  if (!day?.exercises.length) return null;
  return (
    <section data-first-workout aria-labelledby="pago-entreno" className="rounded-2xl border border-line bg-white px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="pago-entreno" className="font-extrabold text-ink">{t("Esto entrenas hoy")}</h2>
        <p className="text-xs font-semibold text-muted tabular-nums">{t("Unos {n} min", { n: day.mins ?? settings.minutes })}, {t(PLACE[settings.equipment])}</p>
      </div>
      <ul className="mt-2 grid grid-cols-3 gap-2">
        {day.exercises.slice(0, 3).map((e) => (
          <li key={e.id} className="min-w-0">
            <span aria-hidden className="grid h-18 place-items-center overflow-hidden rounded-xl bg-banana"><span className="relative block size-18"><ExerciseStill anim={TECH[e.id]?.anim ?? ""} /></span></span>
            <span className="mt-1 line-clamp-3 text-xs font-semibold leading-tight text-ink text-balance">{t(e.name)}</span>
          </li>
        ))}
      </ul>
      {day.exercises.length > 3 && <p className="mt-1.5 text-xs text-muted text-pretty">{t("Y además: {lista}.", { lista: exerciseList(day.exercises.slice(3).map((e) => t(e.name)), t) })}</p>}
    </section>
  );
}
