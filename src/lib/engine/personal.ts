// 2 ene 2027: el plan según la persona. Antes el entreno solo miraba días, equipo, nivel y minutos; la edad, el peso y la meta
// solo movían las calorías. Puro y probado (personal.test.ts). Orden: equipo y nivel (data.ts) → cuidado → meta → minutos.
//
//   - Edad: desde 50, sin peso muerto pesado y con 8 repeticiones o más. Desde 60, mancuernas y máquinas en vez de barra, y menos series.
//   - Peso: con un IMC de 30 o más, jalón en vez de dominadas, sin fondos ni colgarse y apoyos más estables. La pantalla nunca lo dice así.
//   - Meta: fuerza (menos repeticiones y más descanso), bajar grasa (más repeticiones en lo accesorio y una caminata si cabe).
// Son reglas generales de entrenamiento, no consejo médico.
import { EX, type ExerciseId, type Level, type SlotCfg } from "./data";

export type Body = { age?: number | null; bmi?: number | null; goal?: "acelerada" | "recomp" | "fuerza" | null };
type Ex = { id: ExerciseId; name: string; muscle: string; cfg: SlotCfg };

export const AGE_CARE = 50, AGE_GENTLE = 60, BMI_CARE = 30;
/** Caminata al final para bajar grasa, si cabe en su tiempo. */
export const FAT_CARDIO = "10 min de caminata a ritmo de conversación", FAT_CARDIO_MIN = 10;

const NO_HANG: Partial<Record<ExerciseId, ExerciseId>> = { kneeraise: "legraisef", legraise: "legraisef", twistraise: "bicycle" };
const STEADY: Partial<Record<ExerciseId, ExerciseId>> = { bulgarian: "bwsquat", pushupe: "pushup", pushupd: "pushup", pikepush: "ytw" };
const AGE50: Partial<Record<ExerciseId, ExerciseId>> = { deadlift: "rdl", dipsw: "closebench", dips: "closebench" };
const AGE60: Partial<Record<ExerciseId, ExerciseId>> = { ...AGE50, ...NO_HANG, ...STEADY, squat: "goblet", frontsquat: "goblet", bench: "floorpress", ohp: "dbpress", row: "dbrow", pullup: "lat", chinup: "lat", slrdl: "glutebridge" };
const HEAVY: Partial<Record<ExerciseId, ExerciseId>> = { ...NO_HANG, ...STEADY, pullup: "lat", chinup: "lat", dips: "closebench", dipsw: "closebench" };
/** Quien empieza, sin equipo: apoyo en las dos piernas antes que en una. */
const NEW_STEADY: Partial<Record<ExerciseId, ExerciseId>> = { bulgarian: "bwsquat", slrdl: "glutebridge" };

export function careFor(id: ExerciseId, b: Body, level?: Level): ExerciseId {
  let x = id;
  if (level === "principiante") x = NEW_STEADY[x] ?? x;
  if ((b.age ?? 0) >= AGE_GENTLE) x = AGE60[x] ?? x;
  else if ((b.age ?? 0) >= AGE_CARE) x = AGE50[x] ?? x;
  if ((b.bmi ?? 0) >= BMI_CARE) x = HEAVY[x] ?? x;
  return x;
}

/** Repeticiones, series y descansos según la edad y la meta. Solo ejercicios por repeticiones. */
export function shapeFor(exs: Ex[], b: Body, level: Level = "intermedio"): Ex[] {
  const age = b.age ?? 0;
  return exs.map((e, i) => {
    if (e.cfg.unit) return e;
    const c = { ...e.cfg };
    if (b.goal === "fuerza" && i < 2 && EX[e.id].inc > 0 && level !== "principiante" && age < AGE_CARE) { c.lo = 4; c.hi = 6; c.rest = Math.max(c.rest, 150); }
    if (b.goal === "acelerada" && i >= 2) { c.lo = Math.max(c.lo, 10); c.hi = Math.max(c.hi, 15); c.rest = Math.min(c.rest, 75); }
    if (age >= AGE_CARE) { c.lo = Math.max(c.lo, 8); c.hi = Math.max(c.hi, 12); }
    if (age >= AGE_GENTLE) c.sets = Math.min(c.sets, 3);
    return { ...e, cfg: c };
  });
}

/** Ejercicios de apoyo si al adaptar quedaron menos de 3: no piden equipo. */
const FILL: ExerciseId[] = ["glutebridge", "ytw", "bicycle", "bwsquat"];
export function atLeastThree(exs: Ex[]): Ex[] {
  const out = [...exs];
  for (const id of FILL) { if (out.length >= 3) break; if (!out.some((e) => e.id === id)) out.push({ id, name: EX[id].n, muscle: EX[id].m, cfg: { id, sets: 3, lo: 10, hi: 15, rest: 60 } }); }
  return out;
}

export const bmiOf = (kg: number, heightCm: number) => (kg > 0 && heightCm > 0 ? kg / (heightCm / 100) ** 2 : 0);
