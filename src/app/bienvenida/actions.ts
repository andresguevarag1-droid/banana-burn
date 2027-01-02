"use server";
import { createClient, getViewer } from "@/lib/supabase/server";
import { todayFor } from "@/lib/today";
import { isCountry } from "@/lib/countries";
import { sendPlanReadyEmail } from "@/lib/email";
import { ageOn, planDay, scheduleFor, targets } from "@/lib/engine";
import { goalError } from "./goal";
import { getEntitlements } from "@/lib/entitlements";
import { cookies } from "next/headers";
import { isVoice, type Voice } from "@/lib/voice";
import { UNITS_COOKIE } from "@/lib/i18n/server";
import { bodyOf, modeOf, needOf } from "./cuerpo";
import { DEMO_VOICE_COOKIE } from "@/lib/voice-server";
import { limitError } from "@/lib/security/limits";
import { isLocale, isUnits, type Locale, type Units } from "@/lib/i18n/locale";

export type Onboard = { name: string; goal: "grasa" | "recomp" | "fuerza"; sex: "m" | "f"; dob: string; heightCm: number; weight: number; goalWeight: number; goalDate: string; days: number; equipment: "gym" | "casa" | "mixto" | "ninguno"; level: "principiante" | "intermedio" | "avanzado"; minutes: number; consent: boolean; glp1: boolean; glp1Med: "semaglutida" | "tirzepatida" | "liraglutida" | "otro"; glp1Dow: number | null; country?: string; /** "Cómo te hablo" (0035): sale del nivel; se cambia después en Perfil (#255). */ voice?: Voice; /** #287: idioma de la bienvenida y unidades elegidas (0070). */ locale?: Locale; units?: Units };

export async function completeOnboarding(o: Onboard): Promise<{ ok: boolean; error?: string }> {
  const v = await getViewer();
  if (!v) return { ok: false, error: "Inicia sesión." };
  { const lim = v.demo ? null : await limitError("cuenta:perfil", v.id); if (lim) return { ok: false, error: lim }; }
  if (!o || typeof o !== "object") return { ok: false, error: "Revisa los datos ingresados." };
  if (!o.consent) return { ok: false, error: "Necesitamos tu consentimiento para procesar tus datos de salud." };
  const valid = typeof o.name === "string" && ["m", "f"].includes(o.sex) && ["grasa", "recomp", "fuerza"].includes(o.goal) && typeof o.glp1 === "boolean" && /^\d{4}-\d{2}-\d{2}$/.test(o.dob) && /^\d{4}-\d{2}-\d{2}$/.test(o.goalDate) && o.heightCm >= 120 && o.heightCm <= 230 && o.weight >= 35 && o.weight <= 300 && o.goalWeight >= 35 && o.goalWeight <= 300 && [3, 4, 5, 6].includes(o.days) && ["gym", "casa", "mixto", "ninguno"].includes(o.equipment) && ["principiante", "intermedio", "avanzado"].includes(o.level) && [15, 20, 30, 45, 60].includes(o.minutes) && ageOn(o.dob) >= 18 && goalError({ goal: o.goal, weight: o.weight, goalWeight: o.goalWeight, heightCm: o.heightCm }) === null && ["semaglutida", "tirzepatida", "liraglutida", "otro"].includes(o.glp1Med) && (o.glp1Dow == null || (o.glp1Dow >= 0 && o.glp1Dow <= 6));
  if (!valid) return { ok: false, error: goalError({ goal: o.goal, weight: o.weight, goalWeight: o.goalWeight, heightCm: o.heightCm }) ?? "Revisa los datos ingresados." };
  if (v.demo) {
    if (isVoice(o.voice)) (await cookies()).set(DEMO_VOICE_COOKIE, o.voice, { path: "/", sameSite: "lax", maxAge: 3600 });
    if (isUnits(o.units)) (await cookies()).set(UNITS_COOKIE, o.units, { path: "/", sameSite: "lax", maxAge: 3600 });
    return { ok: true };
  }
  const sb = await createClient();
  const { data: before } = await sb.from("profiles").select("onboarded").eq("id", v.id).maybeSingle();
  const p = await sb.from("profiles").update({
    full_name: o.name.slice(0, 60) || null, country: isCountry(o.country) ? o.country : null, dob: o.dob, sex: o.sex, height_cm: o.heightCm, train_days: o.days, equipment: o.equipment, goal_type: o.goal, level: o.level, session_minutes: o.minutes, glp1: o.glp1, glp1_med: o.glp1 ? o.glp1Med : null, glp1_injection_dow: o.glp1 ? o.glp1Dow : null, glp1_since: o.glp1 ? todayFor(v).iso : null,
    onboarded: true, health_consent_at: new Date().toISOString(),
  }).eq("id", v.id);
  if (p.error) return { ok: false, error: "No se pudo guardar tu perfil." };
  // Aparte: si 0035 todavía no corrió, el registro queda en intermedio y la bienvenida sigue sin error.
  if (isVoice(o.voice)) await sb.from("profiles").update({ lenguaje: o.voice }).eq("id", v.id).then(() => null, () => null);
  // #287: idioma y unidades, aparte por la misma razón (sin 0070 la bienvenida sigue sin error y todo queda en español).
  if (isLocale(o.locale) || isUnits(o.units)) await sb.from("profiles").update({ ...(isLocale(o.locale) ? { locale: o.locale } : {}), ...(isUnits(o.units) ? { units: o.units } : {}) }).eq("id", v.id).then(() => null, () => null);
  // #255: la hora del recordatorio ya no se pregunta aquí; Hoy la pide después del primer entreno (ReminderPrompt).
  await sb.from("goals").update({ active: false }).eq("user_id", v.id).eq("active", true);
  const g = await sb.from("goals").insert({ user_id: v.id, start_weight: o.weight, goal_weight: o.goalWeight, goal_date: o.goalDate, mode: o.goal === "grasa" ? "acelerada" : o.goal === "fuerza" ? "fuerza" : "recomp" });
  if (g.error) return { ok: false, error: "No se pudo guardar tu meta." };
  await sb.from("weights").upsert({ user_id: v.id, day: todayFor(v).iso, kg: o.weight }, { onConflict: "user_id,day" });
  if (!before?.onboarded) {
    await sb.from("xp_events").insert({ user_id: v.id, kind: "onboard", xp: 50 }); // una sola vez
    // Aviso al dueño (0059): el disparador ya dejó el registro en la bandeja; esto solo lo manda sin esperar al cron.
    await import("@/lib/admin-avisos-server").then((m) => m.kickAdminDispatch()).catch(() => undefined);
  }
  const t = targets({ kg: o.weight, heightCm: o.heightCm, age: ageOn(o.dob), sex: o.sex, mode: modeOf(o.goal), days: o.days, needPerWeek: needOf(o) });
  const today = planDay(new Date(todayFor(v).iso + "T12:00:00").getDay(), 0, scheduleFor(o.days), { equipment: o.equipment, level: o.level, minutes: o.minutes, ...bodyOf(o) });
  // Calorías y proteína en el correo solo si hoy tiene nutrición (Entreno + Nutrición, prueba o beta). #269: también si
  // su prueba empieza al dejar la tarjeta, en el paso que sigue.
  const ent = await getEntitlements(v);
  const nutrition = ent.nutrition || ent.cardStep === "card";
  await sendPlanReadyEmail({ userId: v.id, trainDays: o.days, todayRoutine: today.name, ...(nutrition ? { kcal: t.kcal, protein: t.protein } : {}), minutes: o.minutes, goalWeight: o.goalWeight, goalDate: o.goalDate }).catch(() => {});
  return { ok: true };
}

/**
 * 20 dic 2026: terminó "Tu primer minuto con Coach Banana" antes de pagar. Hoy cuenta como día activo (la racha lee
 * daily_logs), así que su racha de 1 día es real. No pisa nada: si ya había registro de hoy, lo deja igual.
 */
export async function markFirstMinute(): Promise<{ ok: boolean }> {
  const v = await getViewer();
  if (!v) return { ok: false };
  if (v.demo) return { ok: true };
  const sb = await createClient();
  const { error } = await sb.from("daily_logs").upsert({ user_id: v.id, day: todayFor(v).iso }, { onConflict: "user_id,day", ignoreDuplicates: true });
  return { ok: !error };
}
