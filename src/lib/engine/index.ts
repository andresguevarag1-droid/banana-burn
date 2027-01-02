import { DEFAULT_WEEK, EX, EXPRESS_POOL, SLOTS, TPL, forEquipment, type Equipment, type ExerciseId, type Level, type SlotCfg, type TemplateId } from "./data";

import { FAT_CARDIO, FAT_CARDIO_MIN, atLeastThree, careFor, shapeFor, type Body } from "./personal";

export * from "./data";
export * from "./personal";

export type Sex = "m" | "f";
export type Mode = "acelerada" | "recomp" | "fuerza";
export type SetLog = { kg: number | null; reps: number; rir?: number | null };

export function ageOn(dob: string, on = new Date()): number {
  const d = new Date(dob + "T00:00:00");
  let a = on.getFullYear() - d.getFullYear();
  if (on < new Date(on.getFullYear(), d.getMonth(), d.getDate())) a--;
  return a;
}

/** Gasto según los días que entrena de verdad. Antes era 1.55 para todos: con 3 días se sobrestimaba y el déficit casi desaparecía. */
export const activityFor = (days?: number | null) => (days == null ? 1.55 : days <= 3 ? 1.45 : days === 4 ? 1.5 : days === 5 ? 1.55 : 1.6);

/** Piso de calorías diario (kcal) que la app y el coach nunca recomiendan bajar. */
export const KCAL_FLOOR = { f: 1300, m: 1600 } as const;
/** Energía aproximada de un kilo de peso perdido o ganado. */
const KCAL_PER_KG = 7700;

/** Mifflin-St Jeor × actividad (sin días: 1.55, moderada). */
export function energy({ kg, heightCm, age, sex = "m", days }: { kg: number; heightCm: number; age: number; sex?: Sex; days?: number | null }) {
  const bmr = 10 * kg + 6.25 * heightCm - 5 * age + (sex === "m" ? 5 : -161);
  return { bmr: Math.round(bmr), tdee: Math.round(bmr * activityFor(days)) };
}

/**
 * Calorías y macros. El déficit sigue el ritmo que pide su meta (`needPerWeek`, kg por semana), con topes: nunca más del 25 % de su
 * gasto ni de 1 % de su peso por semana, y nunca por debajo del piso ni de lo que su cuerpo gasta en reposo.
 * La proteína y la grasa salen de un peso de referencia: con sobrepeso, el peso total pedía cantidades imposibles (240 g).
 */
export function targets(p: { kg: number; heightCm: number; age: number; sex?: Sex; mode?: Mode; days?: number | null; needPerWeek?: number | null }) {
  const { bmr, tdee } = energy(p);
  const need = Math.max(0, p.needPerWeek ?? 0) * (KCAL_PER_KG / 7);
  const clamp = (n: number, a: number, b: number) => Math.min(Math.max(n, a), b);
  const top = Math.min(tdee * 0.25, p.kg * 0.01 * (KCAL_PER_KG / 7));
  const delta = p.mode === "fuerza" ? 250 : p.mode === "recomp" ? -(need ? clamp(need, 200, Math.min(400, tdee * 0.15)) : 200) : -(need ? clamp(need, Math.min(300, top), top) : Math.min(500, top));
  const floor = Math.max(KCAL_FLOOR[p.sex === "f" ? "f" : "m"], Math.ceil(bmr / 50) * 50);
  const kcal = Math.max(floor, Math.round((tdee + delta) / 50) * 50);
  const ideal = 25 * (p.heightCm / 100) ** 2;
  const ref = p.kg > ideal * 1.1 ? ideal * 1.1 + 0.25 * (p.kg - ideal * 1.1) : p.kg;
  const protein = Math.round(((p.mode === "fuerza" ? 1.8 : 2.0) * ref) / 5) * 5; // 1.6-2.2 g/kg
  const fat = Math.round((0.75 * ref) / 5) * 5;
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  /** Kilos por semana que dan estas calorías, en promedio (negativo = baja). Es una estimación. */
  const kgPerWeek = Math.round(((kcal - tdee) / (KCAL_PER_KG / 7)) * 100) / 100;
  return { kcal, protein, fat, carbs, steps: 10000, sleep: 8, bmr, tdee, kgPerWeek };
}

/** Días que la fecha estimada se pasa de la fecha meta (negativo = llega antes). */
export const goalSlack = (goalDate: string, eta: string) => Math.round((Date.parse(eta + "T12:00:00Z") - Date.parse(goalDate + "T12:00:00Z")) / 864e5);

/** Fecha aproximada (AAAA-MM-DD) para recorrer `toGo` kilos a ese ritmo, o null si no hay nada que recorrer o va al revés. */
export function goalEta(toGo: number, kgPerWeek: number, today: Date): string | null {
  if (!(toGo > 0) || !(Math.abs(kgPerWeek) >= 0.05)) return null;
  const weeks = Math.ceil(toGo / Math.abs(kgPerWeek));
  if (weeks > 260) return null;
  return new Date(today.getTime() + weeks * 7 * 864e5).toISOString().slice(0, 10);
}

export const e1rm = (kg: number, reps: number) => Math.round(kg * (1 + reps / 30) * 10) / 10;

const roundTo = (kg: number, step: number) => Math.round(kg / step) * step;

export type Prescription = { sets: number; kg: number | null; reps: number[]; type: "cal" | "up" | "reps" | "hold" | "reset" | "deload"; note: string };

/**
 * Doble progresión + reinicio −10 % tras 2 sesiones flojas + descarga. `history` = sesiones previas (de antigua a reciente).
 * RIR por serie: 4 = fácil, 2 = justo, 0 = al límite (null = sin respuesta, se asume 2).
 */
export function prescribe(id: ExerciseId | string, cfg: SlotCfg, history: SetLog[][], opts: { deload?: boolean; inc?: number } = {}): Prescription {
  const ex = { inc: opts.inc ?? EX[id as ExerciseId]?.inc ?? 0 };
  const step = ex.inc >= 2.5 ? 2.5 : ex.inc || 1;
  const sets = opts.deload ? Math.max(2, cfg.sets - 1) : cfg.sets;
  // Intervalos (exprés): trabajo por tiempo con descanso corto; no hay reps que anotar.
  if (cfg.unit === "s" && cfg.rest <= 30) return { sets, kg: null, reps: Array(sets).fill(cfg.hi), type: "reps", note: `Intervalos: ${cfg.hi} s de trabajo y ${cfg.rest} s de descanso. Ritmo firme y técnica limpia; si se rompe la forma, baja la velocidad.` };
  if (!history.length) return { sets, kg: null, reps: Array(sets).fill(cfg.lo), type: "cal", note: ex.inc ? `Calibración: elige un peso con el que llegues a ${cfg.lo}-${cfg.hi} reps dejando 2 en reserva.` : `Calibración: haz ${cfg.lo}-${cfg.hi} ${cfg.unit === "s" ? "segundos" : cfg.unit === "m" ? "metros" : "reps"} limpias dejando 1 a 2 en reserva. Anota lo que hiciste en cada serie.` };
  const last = history[history.length - 1];
  const prev = history.length > 1 ? history[history.length - 2] : null;
  const kg = Math.max(...last.map((s) => s.kg || 0));
  const work = last.filter((s) => (s.kg || 0) === kg);
  const allTop = work.length >= Math.min(cfg.sets, last.length) && work.every((s) => s.reps >= cfg.hi);
  const easy = work.some((s) => (s.rir ?? 2) >= 4) && work.every((s) => s.reps >= cfg.lo);
  const lowN = last.filter((s) => s.reps < cfg.lo).length;
  const prevLow = prev ? prev.filter((s) => s.reps < cfg.lo).length >= 2 : false;
  if (opts.deload) return { sets, kg: roundTo(kg * 0.9, step), reps: Array(sets).fill(cfg.lo), type: "deload", note: "Semana de descarga: −10 % de carga, una serie menos, 3 reps en reserva." };
  if ((allTop || easy) && !ex.inc) { const r = Math.round(cfg.hi * 1.1); return { sets, kg, reps: Array(sets).fill(r), type: "up", note: `Dominaste el rango: busca ${r} reps hoy.` }; }
  if (allTop || easy) { const nk = roundTo(kg + ex.inc, step); return { sets, kg: nk, reps: Array(sets).fill(cfg.lo), type: "up", note: `Llegaste a ${cfg.hi} reps: sube a ${nk} kg y vuelve a ${cfg.lo}.` }; }
  if (lowN >= 2 && prevLow) { const nk = roundTo(kg * 0.9, step); return { sets, kg: nk, reps: Array(sets).fill(cfg.lo + 1), type: "reset", note: `Dos sesiones bajo ${cfg.lo} reps: reinicia a ${nk} kg (−10 %).` }; }
  // Al límite (RIR 0) en todas las series de trabajo: consolidar antes de pedir más.
  if (work.length && work.every((s) => s.rir === 0)) {
    const reps = Array.from({ length: sets }, (_, i) => { const s = last[i] || last[last.length - 1]; return Math.min(cfg.hi, Math.max(cfg.lo, s.reps || cfg.lo)); });
    return { sets, kg, reps, type: "hold", note: "La vez pasada llegaste al límite: mismo peso y mismas reps, con técnica más limpia." };
  }
  const reps = Array.from({ length: sets }, (_, i) => { const s = last[i] || last[last.length - 1]; return Math.min(cfg.hi, Math.max(cfg.lo, (s.reps || cfg.lo) + 1)); });
  return { sets, kg, reps, type: "reps", note: "Mismo peso, +1 rep por serie." };
}

/** Pendiente semanal (kg/sem) por regresión lineal de ≥4 pesajes en ≥6 días. */
export function weeklyTrend(weights: { d: string; kg: number }[]): number | null {
  const ws = [...weights].sort((a, b) => (a.d < b.d ? -1 : 1));
  if (ws.length < 4) return null;
  const day = (s: string) => new Date(s + "T00:00:00").getTime() / 864e5;
  const x0 = day(ws[0].d);
  const xs = ws.map((w) => day(w.d) - x0), ys = ws.map((w) => w.kg);
  if (xs[xs.length - 1] < 6) return null;
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  return den ? Math.round((num / den) * 7 * 100) / 100 : null;
}

/** Ajuste calórico semanal según tendencia vs ritmo necesario. */
/**
 * Días a la meta y ritmo necesario, sin valores absurdos: con la fecha meta vencida (o inválida) no se pide
 * "35 kg por semana"; se marca `goalPassed` y el ritmo necesario queda en 0. Nunca NaN ni Infinity.
 */
export function goalPace(goalDate: string, today: Date, toGo: number): { daysLeft: number; needPerWeek: number; goalPassed: boolean } {
  const raw = Math.round((new Date(goalDate + "T12:00:00").getTime() - today.getTime()) / 864e5);
  const goalPassed = !Number.isFinite(raw) || raw <= 0;
  const daysLeft = goalPassed ? 0 : raw;
  const need = goalPassed || !(toGo > 0) ? 0 : toGo / (daysLeft / 7);
  return { daysLeft, needPerWeek: Number.isFinite(need) ? Math.round(need * 100) / 100 : 0, goalPassed };
}

export function kcalAdjustment(rate: number | null, needPerWeek: number): number {
  if (rate == null) return 0;
  const lost = -rate;
  if (lost < needPerWeek * 0.6) return -150;
  if (lost < needPerWeek * 0.85) return -75; // un poco por debajo: ajuste suave
  if (lost > Math.max(1.2, needPerWeek * 1.6)) return +150;
  return 0;
}

export function weekIndex(startMonday: string, on: Date): number {
  const s = new Date(startMonday + "T00:00:00").getTime();
  return Math.max(0, Math.floor((on.getTime() - s) / (7 * 864e5)));
}

export const isDeloadWeek = (week: number) => week > 0 && (week + 1) % 6 === 0;

export type PlannedExercise = { id: ExerciseId; name: string; muscle: string; cfg: SlotCfg; tempo?: string; note?: string };
/** Ejercicio de un programa: del motor o de la biblioteca ("ds:0739"). */
export type ProgramPlannedExercise = Omit<PlannedExercise, "id"> & { id: ExerciseId | `ds:${string}` };
export type PlannedDay = {
  dow: number; tpl: TemplateId | null; name: string; tag: string; icon: string; exercises: PlannedExercise[]; cardio?: string; mins?: number;
  /** Una línea que da ganas de entrenar (Hoy, Entrenar, reproductor y recordatorios). Sin minutos: se agregan con `hookLine`. */
  hook?: string;
  /** Sesión de un programa (0024): plantilla con la que se guarda (p:slug:semana.día) y sus ejercicios tal cual. */
  key?: string;
  program?: { slug: string; title: string; week: number; day: number; weeks: number; deload: boolean; exercises: ProgramPlannedExercise[] };
};

/** ¿Es un día de entreno? (plantilla del motor o sesión de un programa). */
export const isTrainingDay = (p: Pick<PlannedDay, "tpl" | "key">) => !!p.tpl || !!p.key;

/** Rutina de un día: las variantes rotan cada semana, así nada se repite. */
/** `sex`: "f" usa los nombres para ella de las rutinas (Template.nf). */
export type PlanOpts = { equipment?: Equipment; level?: Level; minutes?: number; sex?: string | null } & Body;

/** Minutos estimados de una sesión: ~40 s por serie + descansos + 5 min de calentamiento. */
export function estimateMinutes(ex: { cfg: SlotCfg }[]) {
  const secs = ex.reduce((a, e) => a + e.cfg.sets * (40 + e.cfg.rest), 0);
  return Math.round(secs / 60 + 5);
}

/** Ajusta volumen por nivel y recorta para caber en los minutos disponibles. */
export function personalize(exs: PlannedExercise[], level: Level = "intermedio", minutes?: number): PlannedExercise[] {
  let out = exs.map((e, i) => {
    const c = { ...e.cfg };
    if (level === "principiante") { c.sets = Math.max(2, c.sets - 1); if (!c.unit) { c.lo += 2; c.hi += 2; } c.rest = Math.min(c.rest, 150); }
    if (level === "avanzado" && i < 2) c.sets += 1;
    return { ...e, cfg: c };
  });
  if (minutes) {
    // 0) pasa de 4 ejercicios y no cabe: se quita desde el último, 1) recorta descansos largos, 2) quita series de accesorios, 3) quita el último ejercicio (mínimo 2)
    if (estimateMinutes(out) > minutes) out = out.map((e) => ({ ...e, cfg: { ...e.cfg, rest: Math.min(e.cfg.rest, 90) } }));
    while (out.length > 4 && estimateMinutes(out) > minutes) out = out.slice(0, -1);
    let guard = 0;
    while (estimateMinutes(out) > minutes && guard++ < 30) {
      const j = [...out].reverse().findIndex((e) => e.cfg.sets > 2);
      if (j >= 0) { const k = out.length - 1 - j; out = out.map((e, i) => (i === k ? { ...e, cfg: { ...e.cfg, sets: e.cfg.sets - 1 } } : e)); }
      else if (out.length > 2) out = out.slice(0, -1);
      else break;
    }
  }
  return out;
}

export function planDay(dow: number, week: number, schedule = DEFAULT_WEEK, opts: PlanOpts | Equipment = {}): PlannedDay {
  const o: PlanOpts = typeof opts === "string" ? { equipment: opts } : opts;
  const tplId = schedule[dow];
  if (!tplId) return { dow, tpl: null, name: "Descanso activo", tag: "Recuperación", icon: "palm", exercises: [], cardio: "Camina 8-12k pasos y estira 10 min", hook: "Hoy tu músculo crece: camina, estira y recupérate" };
  const t = TPL[tplId];
  const raw = t.ex.map((cfg) => {
    const base = (cfg.id ?? SLOTS[cfg.slot!][week % SLOTS[cfg.slot!].length]) as ExerciseId;
    const id = careFor(forEquipment(base, o.equipment ?? "gym", o.level ?? "intermedio"), o, o.level);
    return { id, name: EX[id].n, muscle: EX[id].m, cfg };
  });
  // evita repetir el mismo ejercicio dentro del día tras los reemplazos
  const seen = new Set<string>();
  const unique = raw.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
  const exercises = personalize(shapeFor(atLeastThree(unique), o, o.level), o.level, o.minutes);
  // Bajar grasa: una caminata corta al final, solo si cabe en los minutos que eligió.
  const walk = !t.cardio && o.goal === "acelerada" && (o.minutes == null || estimateMinutes(exercises) + FAT_CARDIO_MIN <= o.minutes);
  const cardio = t.cardio ?? (walk ? FAT_CARDIO : undefined);
  const mins = estimateMinutes(exercises) + (cardio ? 10 : 0);
  const her = o.sex === "f";
  return { dow, tpl: tplId, name: her && t.nf ? t.nf : t.n, hook: her && t.hookF ? t.hookF : t.hook, tag: t.tag, icon: t.icon, exercises, cardio, mins };
}

/**
 * Próximo día con entreno después de `dow` (mañana en adelante, dando la vuelta a la semana). Sirve para adelantar la
 * sesión en un día de descanso: la primera vez nadie debería quedarse sin entrenar porque se registró un domingo.
 */
export function nextTrainingDow(schedule: Record<number, TemplateId | null>, dow: number): number | null {
  for (let k = 1; k <= 7; k++) { const d = (dow + k) % 7; if (schedule[d]) return d; }
  return null;
}

/** Entreno exprés de 10/20/30 min sin equipo: series por tiempo, descansos cortos, cuerpo completo. */
export function expressDay(minutes: number, seed = 0): PlannedDay {
  const m = [10, 20, 30].includes(minutes) ? minutes : 20;
  const nEx = m === 10 ? 4 : m === 20 ? 5 : 6;
  const kinds = ["piernas", "empuje", "core", "cardio", "tiron", "piernas", "empuje", "core"];
  const picked: ExerciseId[] = [];
  for (let i = 0; picked.length < nEx && i < 40; i++) {
    const kind = kinds[i % kinds.length];
    const pool = EXPRESS_POOL.filter((x) => x.kind === kind && !picked.includes(x.id));
    if (pool.length) picked.push(pool[(seed + i) % pool.length].id);
  }
  const work = 40, rest = 20;
  const sets = Math.max(2, Math.floor(((m - 2) * 60) / (nEx * (work + rest))));
  const exercises = picked.map((id) => ({ id, name: EX[id].n, muscle: EX[id].m, cfg: { id, sets, lo: work - 10, hi: work, rest, unit: "s" as const } }));
  return { dow: -1, tpl: null, name: `Exprés ${m} min`, hook: "Hoy sudas cuerpo completo en 2 × 2 m, sin equipo, y sumas a tu racha", tag: "Sin equipo", icon: "bolt", exercises, mins: m, cardio: undefined };
}

/** Ejercicios básicos del primer entreno por equipo: piernas, empuje, tirón (o glúteos) y core, en ese orden. */
const FIRST_EX: Record<Equipment, ExerciseId[]> = {
  gym: ["goblet", "incline", "lat", "plank"],
  mixto: ["goblet", "incline", "lat", "plank"],
  casa: ["goblet", "floorpress", "dbrow", "plank"],
  ninguno: ["bwsquat", "pushup", "glutebridge", "plank"],
};
/** Tope del primer entreno, en minutos (con el calentamiento). */
export const FIRST_MAX_MIN = 15;
/** Tope de la variante en casa sin equipo: el botón de Hoy promete 12 minutos. */
export const FIRST_HOME_MIN = 12;

/** Con equipo de gimnasio, el primer entreno también se ofrece en casa y sin equipo (quien llega desde el sillón). */
export const offersHomeFirst = (equipment?: Equipment) => equipment === "gym" || equipment === "mixto";
/** El registro terminó de noche (6 p.m. a 5 a.m., hora local): la opción en casa va primero. Sin hora, el gym primero. */
export const homeFirstAt = (hour: number | null | undefined) => hour != null && (hour >= 18 || hour < 5);

/**
 * Primer entreno de quien nunca ha entrenado: 10 a 15 minutos, 3 o 4 ejercicios básicos de su equipo, 2 series con
 * descanso corto y sin cardio. Conserva el día y la plantilla de `base` (así se guarda y la rutina sigue igual desde
 * el segundo entreno). Quién es "primera vez" lo decide el servidor con los entrenos guardados, nunca el cliente.
 * `home`: la variante en casa sin equipo para quien tiene gym; cambia solo los ejercicios, no el equipo del perfil.
 */
export function firstSessionDay(base: PlannedDay, opts: PlanOpts = {}, home = false): PlannedDay {
  let exercises: PlannedExercise[] = FIRST_EX[home ? "ninguno" : opts.equipment ?? "gym"].map((id) => {
    // En casa, con el peso del cuerpo, basta un descanso corto: así cabe en los 12 minutos que promete Hoy.
    const cfg: SlotCfg = EX[id].m === "Core" ? { id, sets: 2, lo: 20, hi: 30, rest: home ? 30 : 45, unit: "s" } : { id, sets: 2, lo: 8, hi: 12, rest: home ? 30 : 60 };
    return { id, name: EX[id].n, muscle: EX[id].m, cfg };
  });
  const max = home ? FIRST_HOME_MIN : FIRST_MAX_MIN;
  while (estimateMinutes(exercises) > max && exercises.length > 3) exercises = exercises.slice(0, -1);
  return {
    ...base, name: "Cuerpo completo para empezar", tag: "Ligero", icon: "bolt", exercises, cardio: undefined, mins: estimateMinutes(exercises),
    hook: home ? "Hoy aprendes los movimientos básicos en casa, sin equipo y a tu ritmo" : "Hoy aprendes los movimientos básicos a tu ritmo, sin prisa", key: undefined, program: undefined,
  };
}

/** "Hoy construyes la fuerza base de piernas, pecho y hombros: 52 minutos." */
export function hookLine(hook: string | undefined, mins?: number | null, locale: string = "es-419"): string | null {
  if (!hook) return null;
  return mins ? `${hook}: ${mins} ${locale === "es-419" ? "minutos" : "minutes"}.` : `${hook}.`;
}

export function planWeek(week: number, schedule = DEFAULT_WEEK, opts: PlanOpts | Equipment = {}): PlannedDay[] {
  return [1, 2, 3, 4, 5, 6, 0].map((d) => planDay(d, week, schedule, opts));
}

/** Semana según días disponibles (3–6). Nunca repite plantilla en días seguidos. */
export function scheduleFor(days: number): Record<number, TemplateId | null> {
  const n = Math.max(3, Math.min(6, Math.round(days || 6)));
  if (n === 6) return DEFAULT_WEEK;
  if (n === 5) return { 0: null, 1: "pushA", 2: "pullA", 3: "core", 4: "pushB", 5: "pullB", 6: null };
  if (n === 4) return { 0: null, 1: "pushA", 2: "pullA", 3: null, 4: "pushB", 5: "pullB", 6: null };
  return { 0: null, 1: "fullA", 2: null, 3: "fullB", 4: null, 5: "fullC", 6: null };
}
