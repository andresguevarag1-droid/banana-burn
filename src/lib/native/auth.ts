// Login con Google y Apple dentro de la app nativa: el sistema muestra su propia hoja de login (Credential Manager en
// Android, Google Sign-In y "Continuar con Apple" en iPhone) y devuelve un id token que Supabase valida con
// signInWithIdToken. La sesión queda en las mismas cookies que la web. Solo se carga dentro de la app (import()).
//
// Nonce: el proveedor recibe el SHA-256 y Supabase el valor original; así un id token robado no sirve para otra sesión.
import { createClient } from "@/lib/supabase/client";
import { NATIVE_AUTH } from "./auth-options";

export type SocialProvider = "google" | "apple";
export type SocialResult = { ok: true } | { ok: false; canceled: boolean };

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

async function nonces() {
  const raw = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const hashed = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)));
  return { raw, hashed };
}

/** La persona cerró la hoja de login: no es un error que haya que mostrar. */
const isCancel = (e: unknown) => /cancel|canceled|cancelled|1001|12501|16:|user denied|dismiss/i.test(String((e as { message?: string })?.message ?? e));

let ready: Promise<typeof import("@capgo/capacitor-social-login")> | null = null;

function plugin() {
  ready ??= import("@capgo/capacitor-social-login").then(async (m) => {
    await m.SocialLogin.initialize({
      google: NATIVE_AUTH.googleWebClientId
        ? { webClientId: NATIVE_AUTH.googleWebClientId, iOSClientId: NATIVE_AUTH.googleIosClientId || undefined, iOSServerClientId: NATIVE_AUTH.googleWebClientId, mode: "online" }
        : undefined,
      // En iPhone, "Continuar con Apple" usa el sistema: sin redirección.
      apple: NATIVE_AUTH.apple ? { redirectUrl: "" } : undefined,
    });
    return m;
  });
  return ready;
}

/** El plugin entrega el código de un solo uso como `authorizationCode` o, en su modo por defecto, como `accessToken`. */
type AppleCode = { authorizationCode?: string; accessToken?: { token?: string } | null };

/** Deja lista la revocación por si algún día borra su cuenta. Nunca frena la entrada: máximo 4 s y sin errores a la vista. */
async function keepAppleCode(r: AppleCode) {
  const code = r.authorizationCode || r.accessToken?.token;
  if (!code) return;
  await fetch("/api/cuenta/apple", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }), signal: AbortSignal.timeout(4_000) }).catch(() => {});
}

/** Abre la hoja del sistema y devuelve el id token con su nonce. */
async function askToken(provider: SocialProvider) {
  const { SocialLogin } = await plugin();
  const { raw, hashed } = await nonces();
  const res =
    provider === "google"
      ? await SocialLogin.login({ provider: "google", options: { scopes: ["email", "profile"], nonce: hashed } })
      : await SocialLogin.login({ provider: "apple", options: { scopes: ["email", "name"], nonce: hashed } });
  return { token: (res.result as { idToken?: string | null }).idToken, nonce: raw, result: res.result };
}

export async function signInNative(provider: SocialProvider): Promise<SocialResult> {
  try {
    const { token, nonce, result } = await askToken(provider);
    if (!token) return { ok: false, canceled: false };
    const { error } = await createClient().auth.signInWithIdToken({ provider, token, nonce });
    if (error) return { ok: false, canceled: false };
    if (provider === "apple") await keepAppleCode(result as AppleCode);
    return { ok: true };
  } catch (e) {
    return { ok: false, canceled: isCancel(e) };
  }
}

const subOf = (idToken: string): string | null => {
  try { return (JSON.parse(atob(idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: string }).sub ?? null; } catch { return null; }
};

/**
 * Conecta Apple a la cuenta con la sesión abierta (/entrar/unir). Primero intenta conectar: solo si Supabase dice que ese Apple
 * ya es de otra cuenta, el servidor borra la cuenta nueva (si es suya y está vacía) y se conecta. Así, con "Manual linking"
 * apagado en Supabase no se borra nada.
 */
export async function linkApple(): Promise<SocialResult> {
  try {
    const { token, nonce, result } = await askToken("apple");
    if (!token) return { ok: false, canceled: false };
    const link = () => createClient().auth.linkIdentity({ provider: "apple", token, nonce });
    let { error } = await link();
    if (error?.code === "identity_already_exists") {
      const r = await fetch("/api/cuenta/unir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paso: "terminar", sub: subOf(token) }) });
      if (!r.ok) return { ok: false, canceled: false };
      ({ error } = await link());
    }
    if (error) return { ok: false, canceled: false };
    await keepAppleCode(result as AppleCode);
    return { ok: true };
  } catch (e) {
    return { ok: false, canceled: isCancel(e) };
  }
}
