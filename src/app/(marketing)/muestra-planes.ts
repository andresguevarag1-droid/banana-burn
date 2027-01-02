// Entrenos de muestra de la portada: los calcula el mismo motor de la app en el servidor, para que el navegador no lo descargue.
import { planWeek, scheduleFor, type Equipment } from "@/lib/engine";
import { TECH } from "@/lib/engine/technique";

export const LUGARES: { id: Equipment; t: string; d: string }[] = [
  { id: "gym", t: "Gym", d: "con máquinas y barras" },
  { id: "casa", t: "Condominio o casa", d: "con mancuernas" },
  { id: "ninguno", t: "Sin equipo", d: "donde estés" },
];
export const MINUTOS = [15, 20, 30] as const;
/** A quién corresponde la muestra; se dice en la pantalla. */
export const PERSONA = { age: 30, level: "principiante", days: 3, goal: "recomp" } as const;

export type MuestraEjercicio = { id: string; name: string; muscle: string; series: number; reps: string; anim: string | null; cue: string | null };
export type Muestra = { mins: number; ejercicios: MuestraEjercicio[] };

export function muestras(): Record<string, Muestra> {
  const out: Record<string, Muestra> = {};
  for (const { id: equipment } of LUGARES) for (const minutes of MINUTOS) {
    const day = planWeek(0, scheduleFor(PERSONA.days), { equipment, minutes, level: PERSONA.level, goal: PERSONA.goal, age: PERSONA.age }).find((d) => d.tpl);
    if (!day) continue;
    out[`${equipment}-${minutes}`] = {
      mins: day.mins ?? minutes,
      ejercicios: day.exercises.map((e) => ({
        id: e.id, name: e.name, muscle: e.muscle, series: e.cfg.sets,
        reps: e.cfg.unit === "s" ? `${e.cfg.lo} a ${e.cfg.hi} s` : `${e.cfg.lo} a ${e.cfg.hi} repeticiones`,
        anim: TECH[e.id]?.anim ?? null, cue: TECH[e.id]?.cues?.[0] ?? null,
      })),
    };
  }
  return out;
}
