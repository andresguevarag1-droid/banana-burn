import { createClient, getViewer } from "@/lib/supabase/server";
import { dashboard, getAthlete } from "@/lib/athlete";
import { isTrainingDay } from "@/lib/engine";
import { getDaily } from "@/lib/daily";
import { getMeals, sumMeals } from "@/lib/meals";
import { getEntitlements } from "@/lib/entitlements";
import { demoQuota, parseQuota, tierFromAccess, type CoachQuota } from "@/lib/coach-quota";
import { Chat } from "./chat";
import { coachOf } from "@/lib/coaches";
import { libExEn } from "@/lib/library";
import { todayLine } from "@/lib/coach";
import { coachPromptMessage } from "@/lib/coach-prompt";
import { getPrefs } from "@/lib/i18n/server";
import { tr } from "@/lib/i18n/t";
import { fmtWeight } from "@/lib/i18n/format";
import { exerciseName, routineName } from "@/lib/i18n/names";
import { translateContent } from "@/lib/i18n/content";

export const metadata = { title: "Coach Banana" };

export default async function Coach({ searchParams }: { searchParams: Promise<{ cuota?: string; nivel?: string; pregunta?: string }> }) {
  const v = (await getViewer())!;
  const { cuota, nivel, pregunta } = await searchParams;
  const [a, { locale, units }] = await Promise.all([getAthlete(v), getPrefs()]);
  const t = tr(locale);
  const routine = (n: string) => translateContent(locale, routineName(n, locale));
  // Sin llave de Anthropic, con cuentas reales el coach todavía no responde (la demo usa respuestas de ejemplo).
  const configured = v.demo || Boolean(process.env.ANTHROPIC_API_KEY);
  let initial: { role: "user" | "assistant"; content: string; at?: string }[] = [];
  // Cupo de preguntas (0032). Sin la migración no se muestra contador (el servidor sigue con el cupo de antes).
  let quota: CoachQuota | null = null;
  if (!v.demo) {
    const sb = await createClient();
    const [{ data }, q] = await Promise.all([
      sb.from("coach_messages").select("role,content,created_at").eq("user_id", v.id).order("id", { ascending: false }).limit(20),
      sb.rpc("coach_quota_status"),
    ]);
    initial = ((data ?? []) as { role: "user" | "assistant"; content: string; created_at: string }[]).reverse().map((m) => ({ role: m.role, content: m.content, at: m.created_at }));
    quota = q.error ? null : parseQuota(q.data);
  }
  const d = dashboard(a);
  const [g, meals, ent] = await Promise.all([getDaily(v, a.startWeight, a.currentWeight), getMeals(v), getEntitlements(v)]);
  // Modo demo: el contador se simula en el navegador; ?cuota=bajo | agotado | mes muestra esos estados.
  // &nivel=entreno muestra el cupo de Entreno (con la invitación a Entreno + Nutrición). Solo en demo.
  if (v.demo) quota = demoQuota(cuota, nivel === "entreno" ? "entreno" : tierFromAccess(ent));
  // Gramos de proteína solo con nutrición: en Entreno no hay meta personal de comida.
  const protLeft = ent.nutrition ? Math.max(0, Math.round(d.t.protein - g.log.protein - sumMeals(meals.today).protein)) : 0;
  const home = a.equipment === "casa" || a.equipment === "ninguno";
  const lines = [
    t("¡Hola, {name}!", { name: a.name.split(" ")[0] || a.name }),
    todayLine({ today: { name: routine(d.plan.name), exercises: d.plan.exercises.length, training: isTrainingDay(d.plan) }, yesterday: { name: routine(d.yesterday.name), training: isTrainingDay(d.yesterday) }, trainedToday: g.trainedToday }, t),
    ...(ent.nutrition ? [protLeft > 0 ? t("- Te faltan **{n} g de proteína** hoy.", { n: protLeft }) : t("- Proteína del día completa.")] : []),
    g.streak.days > 0 ? t(g.streak.todayDone ? "- Llevas **{n} {days} de racha**." : "- Llevas **{n} {days} de racha** (regístrate hoy para no perderla).", { n: g.streak.days, days: t(g.streak.days === 1 ? "día" : "días") }) : t("- Hoy empieza tu racha."),
    d.toGo > 0 ? t("- Te faltan **{w}** para tu meta.", { w: fmtWeight(d.toGo, units, locale) }) : t("- Ya llegaste a tu meta de peso."),
    t("¿En qué te ayudo?"),
  ];
  // Sugerencias según dónde entrena: en casa (Pilates, sin equipo) nada de "equipo libre" ni press banca.
  const e0 = d.plan.exercises[0];
  const first = e0 && exerciseName(e0.id, e0.name, locale, libExEn(e0.id)).toLowerCase();
  const suggest = [
    isTrainingDay(d.plan) && first ? (home ? t("¿Cómo sé si hago bien {ex}?", { ex: first }) : t("No hay equipo libre para {ex}, ¿qué hago?", { ex: first })) : t("¿Qué hago en mi día de descanso?"),
    ent.nutrition ? (protLeft > 20 ? t("Me faltan {n} g de proteína, ¿qué ceno?", { n: protLeft }) : t("¿Qué como antes de entrenar?")) : t(home ? "¿Cómo activo bien el abdomen sin forzar el cuello?" : "¿Cómo mejoro mi técnica en sentadilla?"),
    t("Siento que me estanqué, ¿qué ajusto?"),
    t(home ? "Me molesta la espalda baja en los abdominales" : "Me duele el hombro en press banca"),
  ];
  // Temporada Running: preguntas de corredor.
  if (d.program?.season?.sport === "running") suggest.splice(0, 3, t("¿A qué ritmo hago mi carrera larga?"), t("¿Qué como la noche antes de mi carrera?"), t("Me molesta la pantorrilla al correr, ¿qué ajusto?"));
  // Programa activo con su propia coach (Coach Platanita): ella responde, con su retrato y su saludo.
  const coach = d.program ? coachOf(d.program.meta.experience) : null;
  const persona = coach && coach.id !== "banana" ? { name: coach.name, avatar: coach.avatar } : null;
  if (persona && d.program) lines.splice(1, 0, t("Soy {name}, tu coach en **{program}**.", { name: persona.name, program: translateContent(locale, d.program.title) }));
  return <Chat initial={initial} opener={lines.join("\n")} suggest={suggest} name={a.name} configured={configured} quota={quota} demo={v.demo} persona={persona} ask={coachPromptMessage(pregunta, t)} />;
}
