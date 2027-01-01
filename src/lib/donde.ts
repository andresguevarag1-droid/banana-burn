// "¿Dónde entrenas hoy?" (1 ene 2027): antes de cada entreno la persona dice si está en el gym, en casa o sin equipo (de
// viaje). Cambian solo los ejercicios de ESE entreno: el perfil, la plantilla que se guarda y los pesos del gym no se tocan.
// Lógica pura, sin servidor.
import { EX, estimateMinutes, type Equipment, type ExerciseId, type PlannedDay, type PlannedExercise, type ProgramPlannedExercise, type SlotCfg } from "@/lib/engine";

export const PLACES = ["gym", "casa", "nada"] as const;
export type Place = (typeof PLACES)[number];

export const parsePlace = (v: unknown): Place | null => (PLACES as readonly unknown[]).includes(v) ? (v as Place) : null;

/** El lugar de siempre según el perfil. */
export const usualPlace = (e: Equipment): Place => (e === "casa" ? "casa" : e === "ninguno" ? "nada" : "gym");

/** Equipo con el que se arma el entreno de hoy. "Gym y casa" sigue siendo mixto cuando hoy toca gym. */
export const equipmentAt = (place: Place | null, profile: Equipment): Equipment =>
  !place || place === usualPlace(profile) ? profile : place === "nada" ? "ninguno" : place;

/** El lugar de siempre va primero. */
export const placeOrder = (profile: Equipment): Place[] => { const u = usualPlace(profile); return [u, ...PLACES.filter((p) => p !== u)]; };

/** Misma dirección con el lugar elegido, sin el parámetro del correo (para no contar otro clic). */
export function placeHref(params: Record<string, string | string[] | undefined>, place: Place): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (typeof v === "string" && k !== "e" && k !== "donde") q.set(k, v);
  q.set("donde", place);
  return `/app/entreno?${q}`;
}

/**
 * Lo que de viaje no se puede: en un hotel no hay mesa firme para colgarse ni 30 metros para gatear. Y los ejercicios de la
 * biblioteca con mancuernas o banda que los programas no reemplazan solos.
 */
const TRAVEL: Record<string, ExerciseId> = {
  invrow: "ytw", bearcrawl: "mountain", bandpull: "ytw", pullup: "ytw", chinup: "ytw", dips: "pushupd",
  "ds:0318": "towelcurl", "ds:0372": "towelcurl", "ds:0430": "pushupd", "ds:0333": "pushupd", "ds:2292": "ytw",
  "ds:0381": "lunge", "ds:0431": "bulgarian", "ds:0979": "planktap",
};
const FILL: ExerciseId[] = ["glutebridge", "lunge", "plank", "bicycle", "bwsquat"];
const TIMED = new Set<string>(["plank", "planktap", "mountain"]);
const MIN_EX = 5;
export const TRAVEL_CARDIO = "Camina 10 a 15 min a paso rápido";

/**
 * Entreno del día sin equipo para quien normalmente sí tiene: sin barra ni pesas, las 4 a 8 repeticiones pesadas del plan
 * serían muy poco estímulo, y al quitar ejercicios repetidos algunos días quedaban en 3. Más repeticiones, descanso corto y
 * 5 ejercicios. Conserva plantilla y día, así cuenta como la sesión que tocaba. `needsGear`: los de la biblioteca que
 * siguen pidiendo equipo; sin reemplazo conocido, se quitan.
 */
export function travelDay(day: PlannedDay, minutes?: number, needsGear: (id: string) => boolean = () => false): PlannedDay {
  const from: ProgramPlannedExercise[] = day.program?.exercises ?? day.exercises;
  const sets = from.some((e) => e.cfg.sets > 2) ? 3 : 2;
  const make = (id: ExerciseId, cfg: SlotCfg): ProgramPlannedExercise => ({ id, name: EX[id].n, muscle: EX[id].m, cfg });
  const seen = new Set<string>();
  const out: ProgramPlannedExercise[] = [];
  const add = (e: ProgramPlannedExercise) => { if (!seen.has(e.id)) { seen.add(e.id); out.push(e); } };
  for (const e of from) {
    const to = TRAVEL[e.id], rest = Math.min(e.cfg.rest, 75);
    if (!to && needsGear(e.id)) continue;
    const id = to ?? e.id;
    if (TIMED.has(id) && e.cfg.unit !== "s") add(make(id as ExerciseId, { id: id as ExerciseId, sets: e.cfg.sets, lo: 30, hi: 40, rest: 45, unit: "s" }));
    else if (e.cfg.unit && !to) add({ ...e, cfg: { ...e.cfg, rest } });
    else {
      const cfg = { ...e.cfg, lo: Math.max(10, e.cfg.lo), hi: Math.max(15, e.cfg.hi), rest, unit: undefined };
      add(to ? make(to, cfg) : { ...e, cfg });
    }
  }
  for (const id of FILL) {
    if (out.length >= MIN_EX) break;
    add(make(id, TIMED.has(id) ? { id, sets, lo: 30, hi: 45, rest: 45, unit: "s" } : { id, sets, lo: 12, hi: 20, rest: 60 }));
  }
  while (minutes && out.length > 3 && estimateMinutes(out) > minutes) out.pop();
  const exercises = out as unknown as PlannedExercise[];
  return {
    // El gancho de abdomen habla de caminar en subida (la caminadora): sin equipo no aplica.
    ...day, ...(day.cardio ? { hook: undefined } : {}), exercises, cardio: day.cardio ? TRAVEL_CARDIO : undefined,
    mins: estimateMinutes(out) + (day.cardio ? 10 : 0), ...(day.program ? { program: { ...day.program, exercises: out } } : {}),
  };
}
