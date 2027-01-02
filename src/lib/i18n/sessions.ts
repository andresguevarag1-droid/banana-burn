// Sesiones de un programa en el idioma de la cuenta (servidor): título, foco, nota y nombre de cada ejercicio. Las series,
// los descansos y los músculos los arma ProgramWeek con el registro de la persona (voice.ts).
import { nameIn } from "@/components/hoy/exercise-tiles";
import type { WeekSessionView } from "@/components/programas/program-week";
import { translateContent } from "./content";
import { DEFAULT_LOCALE, type Locale } from "./locale";

export function sessionsIn(locale: Locale, list: WeekSessionView[]): WeekSessionView[] {
  if (locale === DEFAULT_LOCALE) return list;
  const tc = (s: string) => translateContent(locale, s);
  return list.map((s) => ({ ...s, title: tc(s.title), focus: tc(s.focus), exercises: s.exercises.map((e) => ({ ...e, name: nameIn(e, locale), ...(e.note ? { note: tc(e.note) } : {}) })) }));
}
