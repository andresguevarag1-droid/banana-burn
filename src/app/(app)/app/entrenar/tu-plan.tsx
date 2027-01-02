// 2 ene 2027: "Por qué tu plan es así". Dice con sus datos qué se adaptó y deja cambiarlo. Andrés: "no entiendo mi plan".
import Link from "next/link";
import { ArrowRight, Barbell, Heart, Target, Timer } from "@/components/icons";
import { AGE_CARE, AGE_GENTLE, BMI_CARE, goalSlack, type Equipment, type Level, type Mode } from "@/lib/engine";
import type { T } from "@/lib/i18n/t";

export type PlanFacts = {
  mode: Mode; days: number; minutes: number | null; level: Level; equipment: Equipment; age: number; bmi: number;
  /** Ya en la unidad de la persona. */
  now: string; goal: string; pace: string | null;
  toGo: number; goalPassed: boolean; goalDate: string; eta: string | null;
};
const PLACE: Record<Equipment, string> = { gym: "en el gym", mixto: "en el gym y en casa", casa: "en casa", ninguno: "sin equipo" };

/** Las razones del plan, en orden. Puro y probado (tu-plan.test.tsx). Nunca nombra el peso como problema. */
export function planReasons(f: PlanFacts, t: T, day: (iso: string) => string): { icon: "goal" | "week" | "time" | "care"; title: string; body: string }[] {
  const out: ReturnType<typeof planReasons> = [];
  const title = f.mode === "fuerza" ? t("Ganar fuerza") : f.mode === "recomp" ? t("Bajar grasa y ganar músculo") : t("Bajar grasa");
  const style = f.mode === "fuerza" ? t("Más peso y menos repeticiones en los ejercicios grandes.") : f.mode === "recomp" ? t("Fuerza y repeticiones medias, para cuidar y ganar músculo.") : t("Fuerza para cuidar tu músculo y más repeticiones al final.");
  const goal = f.toGo <= 0 ? t("Ya estás en tu meta de {goal}.", { goal: f.goal })
    : f.goalPassed ? t("De {now} a {goal}. Tu fecha meta ya pasó: pon una nueva y recalculamos tu ritmo.", { now: f.now, goal: f.goal })
    : f.eta && goalSlack(f.goalDate, f.eta) > 21 ? t("De {now} a {goal}. Tu fecha es muy justa: a un ritmo sano llegarías cerca del {date}.", { now: f.now, goal: f.goal, date: day(f.eta) })
    : f.pace ? t("De {now} a {goal}, a unos {pace} por semana. Es aproximado: cada cuerpo avanza a su ritmo.", { now: f.now, goal: f.goal, pace: f.pace }) : t("De {now} a {goal}.", { now: f.now, goal: f.goal });
  out.push({ icon: "goal", title, body: `${goal} ${style}` });
  out.push({ icon: "week", title: t("{n} días por semana", { n: f.days }), body: f.days <= 3 ? t("Trabajas todo el cuerpo cada día: con pocos días, así rinde más.") : t("Repartimos los músculos en la semana para que descansen entre un día y otro.") });
  out.push({ icon: "time", title: f.minutes ? t("{n} min por sesión", { n: f.minutes }) : t("Sin límite de tiempo"), body: t("Entrenas {place}, en nivel {level}. Los pesos suben cuando completas tus repeticiones.", { place: t(PLACE[f.equipment]), level: t(f.level) }) });
  if (f.age >= AGE_GENTLE) out.push({ icon: "care", title: t("Cuidado con tus articulaciones"), body: t("Por tu edad usamos mancuernas y máquinas, más repeticiones y menos series. Si algo te duele, para y consulta a tu médico.") });
  else if (f.age >= AGE_CARE) out.push({ icon: "care", title: t("Cuidado con tus articulaciones"), body: t("Por tu edad usamos 8 repeticiones o más y evitamos el peso muerto pesado. Si algo te duele, para y consulta a tu médico.") });
  else if (f.bmi >= BMI_CARE) out.push({ icon: "care", title: t("Movimientos estables"), body: t("Empezamos con ejercicios bien apoyados, para que avances con buena técnica y sin molestias.") });
  return out;
}
const ICON = { goal: Target, week: Barbell, time: Timer, care: Heart } as const;

export function TuPlan({ facts, t, day }: { facts: PlanFacts; t: T; day: (iso: string) => string }) {
  return (
    <section data-tour="ent-plan" aria-labelledby="tu-plan" className="card p-5">
      <h2 id="tu-plan" className="text-xl font-extrabold text-ink">{t("Por qué tu plan es así")}</h2>
      <ul className="mt-3 space-y-3">
        {planReasons(facts, t, day).map((r) => { const Icon = ICON[r.icon]; return (
          <li key={r.icon} className="flex gap-3"><span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-banana-soft text-banana-ink"><Icon weight="duotone" className="size-5" /></span>
            <p className="min-w-0 text-sm text-body text-pretty"><b className="block text-ink">{r.title}</b>{r.body}</p></li>); })}
      </ul>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Link href="/app/perfil#mi-entreno" className="btn-ghost h-12">{t("Cambiar mi entreno")}<ArrowRight weight="bold" className="size-4" aria-hidden /></Link>
        <Link href="/app/progreso?editar=meta#meta" className="btn-ghost h-12">{t("Cambiar mi meta")}<ArrowRight weight="bold" className="size-4" aria-hidden /></Link>
      </div>
    </section>
  );
}
