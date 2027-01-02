// Diccionario en-US (#287): la clave es la frase en español tal como está en el código. Un archivo por zona del camino
// de conversión; lo que no está aquí sale en español.
import { ACCOUNT } from "./account";
import { AUTH } from "./auth";
import { CHALLENGES } from "./challenges";
import { CHALLENGE_TASKS } from "./challenge-tasks";
import { COACH } from "./coach";
import { COMMUNITY } from "./community";
import { EX } from "@/lib/engine/data";
import { EXERCISE_NAMES } from "./exercise-names";
import { EMAIL } from "./email";
import { ENGINE } from "./engine";
import { FOOD } from "./food";
import { FOOD_LOG } from "./food-log";
import { GUIDE } from "./guide";
import { LANDING } from "./landing";
import { LIBRARY } from "./library";
import { MOTION } from "./motion";
import { OFFER } from "./offer";
import { MI_PLAN } from "./mi-plan";
import { PLAN } from "./plan";
import PLAN_PERSONAL from "./plan-personal";
import { PROFILE } from "./profile";
import { PROGRAM_CONTENT } from "./program-content";
import { PROGRAMS } from "./programs";
import { PROGRESS } from "./progress";
import { RECIPES_EN } from "./recipes";
import { REPORT } from "./report";
import { RUNNING } from "./running";
import { TODAY } from "./today";
import { WIZARD } from "./wizard";
import { WORKOUT } from "./workout";

/** Ejercicios por su nombre en español: las publicaciones y los récords guardan el nombre, no el slug. */
const EXERCISES_ES = Object.fromEntries(Object.entries(EXERCISE_NAMES).map(([id, en]) => [EX[id as keyof typeof EXERCISE_NAMES].n, en]));

// Primero los ejercicios: si una frase de pantalla se escribe igual, manda la de la pantalla.
export const EN_PARTS = { EXERCISES_ES, MOTION, LIBRARY, OFFER, AUTH, ENGINE, WIZARD, TODAY, CHALLENGES, FOOD, WORKOUT, PLAN, PLAN_PERSONAL, EMAIL, LANDING, PROFILE, MI_PLAN, RECIPES_EN, FOOD_LOG, ACCOUNT, COMMUNITY, PROGRESS, CHALLENGE_TASKS, PROGRAM_CONTENT, PROGRAMS, RUNNING, COACH, GUIDE, REPORT };
export const EN: Readonly<Record<string, string>> = Object.assign({}, ...Object.values(EN_PARTS));
