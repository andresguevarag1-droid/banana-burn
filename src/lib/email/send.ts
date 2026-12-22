import "server-only";
import { SITE_URL } from "@/lib/env";
import { errCode, logError } from "@/lib/log";
import { signUnsubToken, unsubSecret, type UnsubScope } from "./token";
import { isSuppressed } from "./suppression";

const DEFAULT_FROM = "Banana Burn <hola@bananaburn.app>";
/**
 * Remitente. Solo se acepta EMAIL_FROM si es del dominio verificado en Resend (bananaburn.app): con otro dominio Resend
 * rechaza cada envío con 403. Pasó en producción: EMAIL_FROM tenía el valor de ejemplo (hola@tudominio.com) y no salía
 * ningún correo (nov 2026).
 */
export function emailFrom(v = process.env.EMAIL_FROM): string {
  const at = /@([a-z0-9.-]+)>?\s*$/i.exec(v?.trim() ?? "");
  return at && at[1].toLowerCase() === "bananaburn.app" ? v!.trim() : DEFAULT_FROM;
}
export const EMAIL_FROM = emailFrom();
export const isEmailConfigured = () => Boolean(process.env.RESEND_API_KEY);

/**
 * 22 dic 2026: Resend acepta unas 2 llamadas por segundo. El cron de recordatorios manda varios correos a la vez y Resend
 * respondía 429: ese correo se perdía (el aviso ya quedaba marcado como enviado). Ahora los envíos de esta instancia salen
 * en fila, uno cada SEND_GAP_MS, y un 429 se reintenta hasta 3 veces respetando lo que pide Resend.
 */
export const SEND_GAP_MS = 600;
const MAX_429_RETRIES = 3;
let nextSlot = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Turno en la fila de envíos: espera lo justo para no pasar de ~1,7 correos por segundo. */
async function sendSlot(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + SEND_GAP_MS;
  if (at > now) await sleep(at - now);
}
/** Cuánto esperar antes de reintentar un 429: el Retry-After de Resend (en segundos) o 1,5 s, 3 s, 4,5 s. */
export function retryWaitMs(retryAfter: string | null, attempt: number): number {
  const s = Number(retryAfter);
  return Number.isFinite(s) && s > 0 ? Math.min(10_000, Math.ceil(s * 1000)) : 1500 * attempt;
}
/** Solo para pruebas. */
export function resetSendQueue() { nextSlot = 0; }

export type EmailMessage = { subject: string; html: string; text: string };
export type SendResult = { ok: boolean; id?: string; skipped?: boolean; error?: string };

/** Enlace de baja firmado. Sin EMAIL_UNSUB_SECRET manda a la sección de avisos del perfil. */
export function unsubscribeUrl(userId: string | undefined, scope: UnsubScope): string {
  const secret = unsubSecret();
  if (!userId || !secret) return `${SITE_URL}/app/perfil#notificaciones`;
  return `${SITE_URL}/api/email/baja?token=${encodeURIComponent(signUnsubToken(userId, scope, secret))}`;
}

/**
 * Envía con la API REST de Resend. Sin RESEND_API_KEY no hace nada (modo demo) y devuelve skipped.
 * `idempotencyKey` evita duplicados si la misma tarea se reintenta (Resend la recuerda 24 h).
 * `from`: otro nombre de remitente (solo del dominio verificado, si no va el de siempre). `replyTo`: a dónde llegan las
 * respuestas. Con `html` vacío sale solo el texto plano (el correo de Andrés del regreso, #320).
 */
export async function sendEmail(to: string, msg: EmailMessage, opts: { idempotencyKey?: string; unsubscribe?: string; tags?: Record<string, string>; from?: string; replyTo?: string } = {}): Promise<SendResult> {
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { ok: false, error: "correo inválido" };
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV !== "production") console.info(`[email:demo] -> ${to}: ${msg.subject}`);
    return { ok: false, skipped: true };
  }
  // Rebotó o marcó spam (0072): no se le vuelve a escribir.
  if (await isSuppressed(to)) return { ok: false, skipped: true, error: "suprimido" };
  const headers: Record<string, string> = {};
  if (opts.unsubscribe) {
    headers["List-Unsubscribe"] = `<${opts.unsubscribe}>`;
    if (opts.unsubscribe.includes("/api/email/baja")) headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  try {
    const post = () => fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey.slice(0, 256) } : {}),
      },
      body: JSON.stringify({
        from: opts.from ? emailFrom(opts.from) : EMAIL_FROM,
        to: [to],
        ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
        subject: msg.subject,
        ...(msg.html ? { html: msg.html } : {}),
        text: msg.text,
        headers,
        tags: Object.entries(opts.tags ?? {}).map(([name, value]) => ({ name, value: value.replace(/[^a-zA-Z0-9_-]/g, "_") })),
      }),
      // Sin tiempo límite, un Resend lento dejaría colgado el cron o la acción que manda el correo.
      // Solo se reintenta un 429 (abajo); lo demás lo reintenta la próxima corrida con la misma Idempotency-Key.
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    await sendSlot();
    let res = await post();
    // Resend limita los envíos por segundo: ante 429 se espera lo que pide y se reintenta (la Idempotency-Key evita duplicados).
    for (let attempt = 1; res.status === 429 && attempt <= MAX_429_RETRIES; attempt++) {
      await sleep(retryWaitMs(res.headers.get("retry-after"), attempt));
      await sendSlot();
      res = await post();
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) { logError("email", `resend_${res.status}`); return { ok: false, error: `HTTP ${res.status}` }; }
    return { ok: true, id: data.id };
  } catch (e) {
    logError("email", errCode(e) === "TimeoutError" ? "resend_timeout" : "resend_network", { kind: errCode(e) });
    return { ok: false, error: "error de red" };
  }
}
