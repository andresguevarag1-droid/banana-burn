// ¿Responden Resend y Stripe? Para /api/salud. Solo servidor. Cada revisión es una llamada mínima, de solo
// lectura y con tiempo límite corto, que confirma que el servicio está arriba Y que nuestra llave sirve. Nunca devuelve
// valores de llaves ni respuestas del proveedor: solo el estado, el tiempo y un código corto (http_401, TimeoutError).
import "server-only";
import { errCode } from "@/lib/log";
import { STRIPE_API, STRIPE_API_VERSION, isStripeConfigured } from "@/lib/stripe";

/** up: responde y la llave sirve. down: no responde o rechaza la llave. off: no está configurado (no cuenta). */
export type DepState = "up" | "down" | "off";
export type DepCheck = { state: DepState; ms: number | null; code?: string };
export type DepName = "resend" | "stripe";

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;
const TIMEOUT_MS = 3_000;

async function probe(f: Fetch, url: string, init: RequestInit, isUp: (r: Response) => Promise<boolean> | boolean): Promise<DepCheck> {
  const t0 = Date.now();
  try {
    const r = await f(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const up = await isUp(r);
    return up ? { state: "up", ms: Date.now() - t0 } : { state: "down", ms: Date.now() - t0, code: `http_${r.status}` };
  } catch (e) {
    return { state: "down", ms: null, code: errCode(e) };
  }
}

/**
 * Resend: GET /domains. Una llave "solo para enviar" (la que recomienda Resend) responde 401 restricted_api_key: la
 * llave es válida y la API responde, así que cuenta como arriba.
 */
export function checkResend(env: Env = process.env, f: Fetch = fetch): Promise<DepCheck> {
  const key = env.RESEND_API_KEY?.trim();
  if (!key) return Promise.resolve({ state: "off", ms: null });
  return probe(f, "https://api.resend.com/domains", { headers: { Authorization: `Bearer ${key}` } }, async (r) => {
    if (r.ok) return true;
    if (r.status !== 401) return false;
    const j = (await r.json().catch(() => null)) as { name?: unknown } | null;
    return j?.name === "restricted_api_key";
  });
}

/** Stripe: GET /v1/balance. Responde = API arriba y llave válida; 401/403 = llave mala. No crea ni cambia nada. */
export function checkStripe(env: Env = process.env, f: Fetch = fetch): Promise<DepCheck> {
  if (!isStripeConfigured(env as NodeJS.ProcessEnv)) return Promise.resolve({ state: "off", ms: null });
  return probe(f, `${STRIPE_API}/v1/balance`, { headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY?.trim()}`, "Stripe-Version": STRIPE_API_VERSION } }, (r) => r.ok);
}

/** Las dos a la vez (cada una con su tiempo límite: la respuesta tarda como mucho ~3 s). */
export async function checkDeps(env: Env = process.env, f: Fetch = fetch): Promise<Record<DepName, DepCheck>> {
  const [resend, stripe] = await Promise.all([checkResend(env, f), checkStripe(env, f)]);
  return { resend, stripe };
}
