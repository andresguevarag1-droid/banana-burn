import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isNativeRequest } from "@/lib/platform-server";
import { AI_KINDS, needsAiConsent, stateOfRow, type AiKind, type AiState, type AiStates } from "@/lib/permiso-ia";

/** Sin la migración 0088 (o en demo) el permiso vive en esta cookie del dispositivo. */
const cookieName = (k: AiKind) => `bb_permiso_${k}`;
const MISSING = new Set(["42P01", "PGRST205", "PGRST202", "42883"]);
type V = { id: string; demo: boolean };

async function fromCookies(): Promise<AiStates> {
  const jar = await cookies();
  const read = (k: AiKind): AiState => { const c = jar.get(cookieName(k))?.value; return c === "si" || c === "no" ? c : "sin"; };
  return { coach: read("coach"), foto: read("foto") };
}

/** Si la base falla, "sin": en la app se vuelve a preguntar antes que enviar algo sin permiso. */
export async function getAiStates(v: V): Promise<AiStates> {
  if (v.demo) return fromCookies();
  const { data, error } = await (await createClient()).from("ai_consents").select("kind,granted_at,revoked_at").eq("user_id", v.id);
  if (error) {
    if (MISSING.has(error.code ?? "")) return fromCookies();
    console.error("[permiso-datos] leer", error.code);
    return { coach: "sin", foto: "sin" };
  }
  const rows = (data ?? []) as { kind: string; granted_at: string | null; revoked_at: string | null }[];
  return { coach: stateOfRow(rows.find((r) => r.kind === "coach")), foto: stateOfRow(rows.find((r) => r.kind === "foto")) };
}

/** Qué permisos faltan en esta petición. Es lo que decide el servidor antes de cada envío al proveedor. */
export async function missingAiConsents(v: V): Promise<AiKind[]> {
  const [states, native] = await Promise.all([getAiStates(v), isNativeRequest()]);
  return AI_KINDS.filter((k) => needsAiConsent(states[k], native));
}
export const aiConsentMissing = async (v: V, kind: AiKind) => (await missingAiConsents(v)).includes(kind);

export async function setAiConsent(v: V, kind: AiKind, ok: boolean): Promise<boolean> {
  if (!v.demo) {
    const { error } = await (await createClient()).rpc("set_ai_consent", { p_kind: kind, p_ok: ok });
    if (!error) return true;
    if (!MISSING.has(error.code ?? "")) { console.error("[permiso-datos] guardar", error.code); return false; }
  }
  (await cookies()).set(cookieName(kind), ok ? "si" : "no", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 86400 });
  return true;
}
