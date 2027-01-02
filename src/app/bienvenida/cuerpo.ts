// De las respuestas de la bienvenida a lo que usa el motor: el resumen, el correo y la app dicen los mismos números.
import { ageOn, bmiOf, goalPace, type Body, type Mode } from "@/lib/engine";

type Answers = { goal: "grasa" | "recomp" | "fuerza"; dob: string; heightCm: number; weight: number; goalWeight: number; goalDate: string; glp1?: boolean };
export const modeOf = (g: Answers["goal"]): Mode => (g === "grasa" ? "acelerada" : g === "fuerza" ? "fuerza" : "recomp");
export const needOf = (o: Answers, today = new Date()) => goalPace(o.goalDate, today, Math.max(0, o.goal === "fuerza" ? o.goalWeight - o.weight : o.weight - o.goalWeight)).needPerWeek;
export const bodyOf = (o: Answers): Body => ({ age: ageOn(o.dob), bmi: bmiOf(o.weight, o.heightCm), goal: o.glp1 ? "recomp" : modeOf(o.goal) });
