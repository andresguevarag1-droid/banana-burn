import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clean } from "@/lib/env";
import { errCode, logError } from "@/lib/log";
import { jwt } from "@/lib/push-native";

// "Continuar con Apple" (App Store 5.1.1(v)): al borrar la cuenta hay que revocar el acceso en Apple. Al entrar en la app,
// el código de un solo uso se cambia aquí por un refresh token (0090) y al borrar se revoca con él.
//
// Variables (solo servidor, .env.example): APPLE_TEAM_ID, APPLE_SIGNIN_KEY_ID, APPLE_SIGNIN_PRIVATE_KEY (.p8).
// Sin ellas no se guarda ni se revoca nada.

const APP_ID = "app.bananaburn";
const APPLE = "https://appleid.apple.com";

export type AppleSignInConfig = { teamId: string; keyId: string; key: string };

export function appleSignInConfigFrom(env: Record<string, string | undefined>): AppleSignInConfig | null {
  const teamId = clean(env.APPLE_TEAM_ID).toUpperCase(), keyId = clean(env.APPLE_SIGNIN_KEY_ID).toUpperCase();
  const key = clean(env.APPLE_SIGNIN_PRIVATE_KEY).replace(/\\n/g, "\n");
  return /^[A-Z0-9]{10}$/.test(teamId) && /^[A-Z0-9]{10}$/.test(keyId) && key.includes("PRIVATE KEY") ? { teamId, keyId, key } : null;
}

/** El "client secret" de Apple: un JWT ES256 de 5 minutos firmado con la llave .p8. */
export function appleClientSecret(c: AppleSignInConfig, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  return jwt({ alg: "ES256", kid: c.keyId, typ: "JWT" }, { iss: c.teamId, iat, exp: iat + 300, aud: APPLE, sub: APP_ID }, c.key, "ES256");
}

const post = (path: string, c: AppleSignInConfig, body: Record<string, string>) => fetch(`${APPLE}${path}`, {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, cache: "no-store", signal: AbortSignal.timeout(8_000),
  body: new URLSearchParams({ client_id: APP_ID, client_secret: appleClientSecret(c), ...body }),
});

/** `sub` del id token que Apple devuelve en la misma respuesta (llega directo de Apple por TLS: no hace falta validar la firma). */
function subOf(idToken: unknown): string | null {
  try { return (JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString("utf8")) as { sub?: string }).sub ?? null; } catch { return null; }
}

/** Cambia el código por el refresh token y lo guarda. `appleSub`: el Apple de esta cuenta; si no coincide, no se guarda. */
export async function saveAppleToken(admin: SupabaseClient, userId: string, appleSub: string, code: string, cfg = appleSignInConfigFrom(process.env)): Promise<boolean> {
  if (!cfg) return false;
  try {
    const res = await post("/auth/token", cfg, { grant_type: "authorization_code", code });
    if (!res.ok) { logError("apple", "token_failed", { status: res.status }); return false; }
    const j = (await res.json()) as { refresh_token?: string; id_token?: string };
    if (!j.refresh_token || subOf(j.id_token) !== appleSub) { logError("apple", "token_mismatch", {}); return false; }
    const { error } = await admin.from("apple_tokens").upsert({ user_id: userId, refresh_token: j.refresh_token, updated_at: new Date().toISOString() });
    if (error) logError("apple", "token_save_failed", { code: error.code });
    return !error;
  } catch (e) { logError("apple", "token_failed", { kind: errCode(e) }); return false; }
}

/**
 * Revoca el acceso en Apple antes de borrar la cuenta. Nunca detiene el borrado: si Apple no responde queda en el
 * registro, y la persona siempre puede quitarlo en Ajustes, su nombre, "Iniciar sesión con Apple".
 */
export async function revokeApple(admin: SupabaseClient, userId: string, cfg = appleSignInConfigFrom(process.env)): Promise<"revoked" | "none" | "failed"> {
  if (!cfg) return "none";
  try {
    const { data } = await admin.from("apple_tokens").select("refresh_token").eq("user_id", userId).maybeSingle();
    const token = (data as { refresh_token?: string } | null)?.refresh_token;
    if (!token) return "none";
    const res = await post("/auth/revoke", cfg, { token, token_type_hint: "refresh_token" });
    if (res.ok) return "revoked";
    logError("apple", "revoke_failed", { status: res.status });
  } catch (e) { logError("apple", "revoke_failed", { kind: errCode(e) }); }
  return "failed";
}
