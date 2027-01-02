"use server";
import { revalidatePath } from "next/cache";
import { createClient, getViewer } from "@/lib/supabase/server";
import { accessError } from "@/lib/entitlements";
import { todayFor } from "@/lib/today";
import { getPrefs } from "@/lib/i18n/server";
import { massText } from "@/lib/i18n/plan-text";
import { tr } from "@/lib/i18n/t";
import { limitError } from "@/lib/security/limits";

export type FormState = { ok?: string; error?: string };

export async function logWeight(_: FormState, fd: FormData): Promise<FormState> {
  const v = await getViewer();
  if (!v) return { error: "Inicia sesión." };
  { const lim = v.demo ? null : await limitError("progreso", v.id); if (lim) return { error: lim }; }
  const kg = Number(String(fd.get("kg")).replace(",", "."));
  if (!(kg >= 30 && kg <= 300)) return { error: "Peso inválido." };
  const { locale, units } = await getPrefs();
  const t = tr(locale), shown = { kg: massText(kg, units, locale) };
  if (v.demo) return { ok: t("Anotamos {kg} (demo, no se guarda).", shown) };
  const denied = await accessError(v, "app");
  if (denied) return { error: denied };
  const sb = await createClient();
  const day = todayFor(v).iso;
  const { data: had } = await sb.from("weights").select("day").eq("user_id", v.id).eq("day", day).maybeSingle();
  const { error } = await sb.from("weights").upsert({ user_id: v.id, day, kg }, { onConflict: "user_id,day" });
  if (error) return { error: "No pudimos guardar tu peso. Intenta de nuevo." };
  if (!had) await sb.from("xp_events").insert({ user_id: v.id, kind: "weigh", xp: 10 });
  revalidatePath("/app", "layout");
  return { ok: had ? t("Actualizado a {kg}.", shown) : t("Guardamos {kg} y ganaste 10 XP.", shown) };
}

export async function saveProfile(_: FormState, fd: FormData): Promise<FormState> {
  const v = await getViewer();
  if (!v) return { error: "Inicia sesión." };
  { const lim = v.demo ? null : await limitError("progreso", v.id); if (lim) return { error: lim }; }
  if (v.demo) return { ok: "Demo: perfil no guardado." };
  const g = (k: string) => String(fd.get(k) ?? "").trim();
  const start = Number(g("start_weight").replace(",", ".")), goal = Number(g("goal_weight").replace(",", "."));
  if (!g("dob") || !g("height_cm") || !start || !goal || !g("goal_date")) return { error: "Completa todos los campos." };
  const height = Number(g("height_cm").replace(",", "."));
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(g("dob")) || !iso.test(g("goal_date")) || !(height >= 120 && height <= 230) || !(start >= 35 && start <= 300) || !(goal >= 35 && goal <= 300) || !["", "m", "f"].includes(g("sex")) || g("full_name").length > 60)
    return { error: "Revisa los datos ingresados." };
  if (!fd.get("health_consent")) return { error: "Necesitamos tu consentimiento para procesar datos de salud." };
  const sb = await createClient();
  const p = await sb.from("profiles").update({ full_name: g("full_name") || null, dob: g("dob"), height_cm: height, sex: g("sex") || "m", onboarded: true, health_consent_at: new Date().toISOString() }).eq("id", v.id);
  if (p.error) return { error: "No se pudo guardar el perfil." };
  await sb.from("goals").update({ active: false }).eq("user_id", v.id).eq("active", true);
  const r = await sb.from("goals").insert({ user_id: v.id, start_weight: start, goal_weight: goal, goal_date: g("goal_date"), mode: g("mode") === "recomp" || g("mode") === "fuerza" ? g("mode") : "acelerada" });
  if (r.error) return { error: "No se pudo guardar la meta." };
  await sb.from("weights").upsert({ user_id: v.id, day: todayFor(v).iso, kg: start }, { onConflict: "user_id,day", ignoreDuplicates: true });
  revalidatePath("/app", "layout");
  return { ok: "Listo, tu plan ya está calculado." };
}
