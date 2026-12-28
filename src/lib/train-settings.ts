// Cómo entrena la persona (de su perfil), para mostrarle su primer entreno en la pantalla de pago (27 dic 2026).
import type { SupabaseClient } from "@supabase/supabase-js";

export type TrainSettings = { days: number; equipment: "gym" | "casa" | "mixto" | "ninguno"; level: "principiante" | "intermedio" | "avanzado"; minutes: number };

/** Fila de profiles a TrainSettings, o null si le falta algo: sin sus datos no se muestra un entreno inventado. */
export function toTrainSettings(r: { train_days?: unknown; equipment?: unknown; level?: unknown; session_minutes?: unknown } | null | undefined): TrainSettings | null {
  if (!r) return null;
  const { train_days: days, equipment, level, session_minutes: minutes } = r;
  if (typeof days !== "number" || typeof minutes !== "number") return null;
  if (!["gym", "casa", "mixto", "ninguno"].includes(equipment as string) || !["principiante", "intermedio", "avanzado"].includes(level as string)) return null;
  return { days, equipment: equipment as TrainSettings["equipment"], level: level as TrainSettings["level"], minutes };
}

/** Para quien vuelve a pagar: su configuración, solo si todavía no terminó ningún entreno (si ya entrenó, no es "el primero"). */
export async function firstWorkoutSettings(sb: SupabaseClient, userId: string): Promise<TrainSettings | null> {
  try {
    const [p, w] = await Promise.all([
      sb.from("profiles").select("train_days,equipment,level,session_minutes").eq("id", userId).maybeSingle(),
      sb.from("workouts").select("id").eq("user_id", userId).not("finished_at", "is", null).limit(1),
    ]);
    if (p.error || w.error || w.data?.length) return null;
    return toTrainSettings(p.data);
  } catch { return null; }
}
