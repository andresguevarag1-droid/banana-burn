import { cache } from "react";
import { bmiOf, goalEta, ageOn, firstSessionDay, offersHomeFirst, goalPace, nextTrainingDow, planDay, planWeek, scheduleFor, targets, weekIndex, isDeloadWeek, type Mode, type PlanOpts, type Sex, type Equipment, type Level } from "@/lib/engine";
import { mondayOf, todayFor } from "@/lib/today";
import { addDaysIso } from "@/lib/challenges";
import { DEMO_NOW_KG, DEMO_START_KG, demoStartDate } from "@/lib/demo-story";
import { glp1Targets, injectionPhase, type Glp1, type Glp1Med } from "@/lib/glp1";
import { createClient, type Viewer } from "@/lib/supabase/server";
import { getEntitlements } from "@/lib/entitlements";
import { programNutrition, withProgramProtein, type ProgramNutrition } from "@/lib/programs";
import { getActiveProgram, programContext, type AthleteProgram } from "@/lib/programs-server";
import { getVoice } from "@/lib/voice-server";
import type { Voice } from "@/lib/voice";
import { DEMO_GIRL, demoState } from "@/lib/demo-persona";
import { monIdx, smartWeek, type DoneSession } from "@/lib/smart-week";

export type Athlete = {
  name: string; dob: string; heightCm: number; startWeight: number; currentWeight: number; goalWeight: number; goalDate: string; startDate: string; mode: Mode; complete: boolean; trainDays: number; sex: Sex; equipment: Equipment; level: Level; minutes: number | null; glp1: Glp1;
  /** Zona horaria del usuario para calcular "hoy". */
  tz?: string;
  /** País del usuario (ISO 2 letras). */
  country?: string | null;
  /** Programa activo (0024): reemplaza la rutina del motor. Solo con acceso a la app (`ent.app`). */
  program?: AthleteProgram | null;
  /** Ajuste de nutrición del programa: solo si la persona tiene nutrición (`ent.nutrition`). Un programa nunca la da. */
  programNutrition?: ProgramNutrition | null;
  /** "Cómo te hablo" (0035): registro del lenguaje del entreno y del coach. */
  voice?: Voice;
  /** Cuándo terminó la bienvenida (ISO): de noche, el primer entreno en casa va primero. */
  registeredAt?: string | null;
  /** Cuándo se creó la cuenta (ISO, profiles.created_at): no cambia al editar el perfil, a diferencia de registeredAt. */
  createdAt?: string | null;
  /** Entrenos del motor guardados esta semana (lunes a hoy): mueven la semana inteligente (smart-week.ts). */
  weekDone?: DoneSession[];
};

/** Sin meta guardada (perfil a medias) o en la demo: 10 semanas desde hoy. Una fecha fija se vence y la app pediría elegir otra. */
export const defaultGoalDate = (today: string) => addDaysIso(today, 70);

const DEMO: Athlete = { name: "Andrés", dob: "1999-01-27", heightCm: 182, startWeight: 94.9, currentWeight: 93.1, goalWeight: 85, goalDate: "2026-12-31", startDate: "2026-10-19", mode: "acelerada", complete: true, trainDays: 6, sex: "m", equipment: "gym", level: "intermedio", minutes: null, glp1: { on: false, med: "semaglutida", injectionDow: null, since: null } };

/** Solo el sexo de la persona (para ordenar la tienda o el texto en femenino) sin cargar todo el atleta. */
export const getSex = cache(async (v: Viewer): Promise<Sex> => {
  if (v.demo) return (await demoState()).girl ? "f" : "m";
  const { data } = await (await createClient()).from("profiles").select("sex").eq("id", v.id).maybeSingle();
  return data?.sex === "f" ? "f" : "m";
});

/** Una lectura por request (React cache): página, layout y componentes comparten el resultado. */
export const getAthlete = cache(async function getAthlete(v: Viewer): Promise<Athlete> {
  if (v.demo) {
    // Demo de chica (?programa=pilates-casa-30 o ?persona=chica): Sofía, mujer; en Pilates entrena en casa.
    const ds = await demoState();
    const girl: Partial<Athlete> = ds.girl ? { name: DEMO_GIRL.name, sex: "f", heightCm: DEMO_GIRL.heightCm, goalWeight: DEMO_GIRL.goalWeight, trainDays: 5, ...(ds.program === "pilates-casa-30" ? { equipment: "casa" as Equipment, level: "principiante" as Level } : {}) } : {};
    const td = todayFor(v);
    const days = girl.trainDays ?? DEMO.trainDays;
    // Demo: la semana hasta ayer, entrenada como dice el calendario (así Hoy muestra la semana inteligente con datos).
    const weekDone = [1, 2, 3, 4, 5, 6, 0].filter((d) => monIdx(d) < monIdx(td.dow)).flatMap((d): DoneSession[] => { const tpl = scheduleFor(days)[d]; return tpl ? [{ dow: d, tpl }] : []; });
    return withProgram(v, { ...DEMO, ...girl, weekDone, voice: await getVoice(v), tz: v.tz, country: v.country, startWeight: DEMO_START_KG, currentWeight: DEMO_NOW_KG, startDate: demoStartDate(todayFor(v).iso), goalDate: defaultGoalDate(todayFor(v).iso) });
  }
  const sb = await createClient();
  const monday = mondayOf(todayFor(v).iso);
  const [{ data: p }, { data: g }, { data: w }, ent, voice, { data: wk }] = await Promise.all([
    sb.from("profiles").select("full_name,dob,height_cm,train_days,sex,onboarded,equipment,level,session_minutes,glp1,glp1_med,glp1_injection_dow,glp1_since,health_consent_at,created_at").eq("id", v.id).maybeSingle(),
    sb.from("goals").select("*").eq("user_id", v.id).eq("active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("weights").select("kg").eq("user_id", v.id).order("day", { ascending: false }).limit(1).maybeSingle(),
    getEntitlements(v),
    getVoice(v),
    sb.from("workouts").select("day,template").eq("user_id", v.id).gte("day", monday).order("day", { ascending: true }).limit(40),
  ]);
  const complete = Boolean(p?.onboarded && p?.dob && p?.height_cm && g);
  return withProgram(v, {
    name: p?.full_name?.split(" ")[0] || v.name,
    dob: p?.dob ?? "1995-01-01", heightCm: Number(p?.height_cm ?? 170),
    startWeight: Number(g?.start_weight ?? 80), currentWeight: Number(w?.kg ?? g?.start_weight ?? 80),
    goalWeight: Number(g?.goal_weight ?? 75), goalDate: g?.goal_date ?? defaultGoalDate(todayFor(v).iso),
    startDate: g?.start_date ?? mondayOf(todayFor(v).iso), mode: (g?.mode as Mode) ?? "acelerada", complete, trainDays: Number(p?.train_days ?? 6), sex: (p?.sex as Sex) ?? "m", equipment: (p?.equipment as Equipment) ?? "gym", level: (p?.level as Level) ?? "intermedio", minutes: p?.session_minutes ?? null,
    tz: v.tz, country: v.country, voice, registeredAt: p?.health_consent_at ?? null, createdAt: p?.created_at ?? null,
    weekDone: weekDoneOf(wk),
    // Banana Shield es de Entreno + Nutrición: sin nutrición se apaga en todas las pantallas (el perfil guarda la configuración).
    glp1: { on: Boolean(p?.glp1) && ent.nutrition, med: ((p?.glp1_med as Glp1Med) ?? "otro"), injectionDow: p?.glp1_injection_dow ?? null, since: p?.glp1_since ?? null },
  });
});

/** Entrenos de esta semana como { dow, plantilla }. Si la lectura falla, undefined: Hoy usa el calendario normal. */
export function weekDoneOf(rows: { day: string; template: string | null }[] | null | undefined): DoneSession[] | undefined {
  if (!rows) return undefined;
  return rows.filter((r) => r.template).map((r) => ({ dow: new Date(r.day + "T12:00:00Z").getUTCDay(), tpl: String(r.template) }));
}

/**
 * Programa activo (0024): toma el control del entreno del día y, si hay nutrición, puede ajustar calorías y proteína.
 * Sin acceso a la app no se aplica (queda guardado y vuelve al renovar). Nunca bloquea la pantalla si falla.
 */
async function withProgram(v: Viewer, a: Athlete): Promise<Athlete> {
  try {
    const [ent, p] = await Promise.all([getEntitlements(v), getActiveProgram(v)]);
    if (!p || !ent.app) return { ...a, program: null, programNutrition: null };
    return { ...a, program: programContext(p, a.equipment, todayFor(a)), programNutrition: programNutrition(p.c.program, ent) };
  } catch (e) {
    console.warn("[programas] no se pudo cargar el programa activo", e instanceof Error ? e.message : e);
    return { ...a, program: null, programNutrition: null };
  }
}

/** La semana del cambio (2 ene 2027): con 3 días, lo que ya hizo con la rutina anterior cuenta como su sesión nueva. */
const LEGACY_3: Record<string, string> = { pushA: "fullA", pullA: "fullB", pushB: "fullC" };

export function dashboard(a: Athlete) {
  const today = todayFor(a);
  const week = weekIndex(mondayOf(a.startDate), today.date);
  const age = ageOn(a.dob, today.date);
  // El programa puede pedir otro modo de calorías y otra proteína (solo llega si la persona tiene nutrición).
  const pn = a.programNutrition ?? null;
  const toGo = a.mode === "fuerza" ? Math.max(0, a.goalWeight - a.currentWeight) : Math.max(0, a.currentWeight - a.goalWeight);
  const { daysLeft, needPerWeek, goalPassed } = goalPace(a.goalDate, today.date, toGo);
  const own = targets({ kg: a.currentWeight, heightCm: a.heightCm, age, mode: pn?.mode ?? a.mode, sex: a.sex, days: a.trainDays, needPerWeek });
  const base = withProgramProtein(own, pn, a.currentWeight);
  const g = a.glp1.on ? glp1Targets({ kg: a.currentWeight, goalKg: a.goalWeight, heightCm: a.heightCm, age, sex: a.sex }) : null;
  const t = g ? { ...base, kcal: g.kcal, protein: g.protein, fat: g.fat, carbs: g.carbs, steps: 8000 } : base;
  const baseSched = scheduleFor(a.trainDays);
  // Semana inteligente (19 dic 2026): sin programa, las sesiones se deslizan según lo entrenado de verdad esta semana.
  const smart = !a.program && a.weekDone ? smartWeek(baseSched, today.dow, a.trainDays <= 3 ? a.weekDone.map((w) => ({ ...w, tpl: LEGACY_3[w.tpl] ?? w.tpl })) : a.weekDone) : null;
  const sched = smart?.sched ?? baseSched;
  // El lunes, "ayer" es el domingo de la semana pasada: se lee del calendario normal.
  const ySched = monIdx(today.dow) === 0 ? baseSched : sched;
  const opts: PlanOpts & { equipment: Equipment; level: Level } = { equipment: a.equipment, level: a.level, minutes: a.minutes ?? undefined, sex: a.sex, age, bmi: bmiOf(a.currentWeight, a.heightCm), goal: a.glp1.on ? "recomp" : a.mode };
  const pr = a.program ?? null;
  const total = Math.max(0.1, a.startWeight - a.goalWeight);
  return {
    glp1: g ? { ...g, phase: injectionPhase(a.glp1.injectionDow, today.dow) } : null,
    today, week, deload: pr ? pr.run.phase.phase.deload === true : isDeloadWeek(week), t,
    plan: pr ? pr.plan : planDay(today.dow, week, sched, opts),
    yesterday: pr ? pr.yesterday : planDay((today.dow + 6) % 7, monIdx(today.dow) === 0 ? Math.max(0, week - 1) : week, ySched, opts),
    tomorrow: pr ? pr.tomorrow : planDay((today.dow + 1) % 7, week, sched, opts),
    /** Días con entreno por día de la semana (0 = domingo). Con programa: su calendario de esta semana. */
    sched: (pr ? pr.sched : sched) as Record<number, unknown>, engineSched: baseSched, smart, equipment: a.equipment, opts,
    weekPlan: pr ? pr.weekPlan : planWeek(week, sched, opts), daysLeft, toGo, needPerWeek, goalPassed,
    /** Edad de hoy y cuándo llegaría a su meta al ritmo de su plan (aproximado). */
    age, kgPerWeek: own.kgPerWeek, eta: goalEta(toGo, own.kgPerWeek, today.date),
    program: pr, mode: pn?.mode ?? a.mode,
    progress: Math.min(1, Math.max(0, (a.startWeight - a.currentWeight) / total)),
  };
}

/**
 * La próxima sesión de la rutina (sin programa) para hacerla hoy: en un día de descanso, la del siguiente día con entreno.
 * La semana del plan empieza el lunes: si la próxima sesión cae en la semana siguiente, sus ejercicios rotan como tal.
 */
export function nextSessionPlan(d: Pick<ReturnType<typeof dashboard>, "engineSched" | "today" | "week" | "opts"> & { smart?: ReturnType<typeof dashboard>["smart"] }) {
  // Con la semana inteligente, la sesión que se adelanta es la siguiente pendiente de esta semana.
  if (d.smart?.advance) return planDay(d.today.dow, d.week, { ...d.engineSched, [d.today.dow]: d.smart.advance.tpl }, d.opts);
  const nd = nextTrainingDow(d.engineSched, d.today.dow);
  if (nd == null) return null;
  const mon = (x: number) => (x + 6) % 7;
  return planDay(nd, mon(nd) > mon(d.today.dow) ? d.week : d.week + 1, d.engineSched, d.opts);
}

/**
 * Primer entreno corto y estable (10 a 15 min) de quien nunca ha entrenado, o null. `savedWorkouts` sale de los entrenos guardados
 * en el servidor, nunca de un dato del cliente. Con un programa activo manda el programa. Desde el segundo entreno, null.
 * `home`: la variante en casa sin equipo (solo con gym o mixto); se guarda con la misma plantilla y no cambia el perfil.
 */
export function firstSessionPlan(d: Pick<ReturnType<typeof dashboard>, "program" | "plan" | "engineSched" | "today" | "week" | "opts">, savedWorkouts: number, home = false) {
  if (d.program || savedWorkouts > 0) return null;
  // Punto fijo: la primera sesión del calendario, sin rotar al cambiar de día o semana.
  const dow = nextTrainingDow(d.engineSched, 0);
  const base = dow == null ? null : planDay(dow, 0, d.engineSched, d.opts);
  return base ? firstSessionDay(base, d.opts, home && offersHomeFirst(d.opts.equipment)) : null;
}
