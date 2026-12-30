// StartTrial a Meta desde el servidor cuando una tarjeta empieza la prueba: con el mismo event_id del píxel, después de
// responder, y nunca desde la app nativa. Lo usan las rutas que guardan tarjetas en Stripe.
import { after } from "next/server";
import { sendStartTrial } from "@/lib/meta-capi";
import type { StartTrial } from "@/lib/meta-pixel";
import { SITE_URL } from "@/lib/env";
import { clientIp } from "@/lib/security";
import { nativeAgentFrom } from "@/lib/platform-ua";

export function reportStartTrial(req: Request, startTrial: StartTrial | null | undefined): void {
  const ua = req.headers.get("user-agent") ?? "";
  if (!startTrial || nativeAgentFrom(ua)) return;
  const ip = clientIp(req);
  const send = () => sendStartTrial(startTrial, { ip: ip === "local" ? "" : ip, ua, cookies: req.headers.get("cookie"), origin: SITE_URL, path: refererPath(req) });
  // after() fuera de un request (pruebas) lanza: el evento a Meta nunca puede tumbar el guardado.
  try { after(send); } catch { void Promise.resolve().then(send).catch(() => null); }
}

/** Pantalla donde se guardó la tarjeta (bienvenida, Mi plan…), sin parámetros, para event_source_url. */
function refererPath(req: Request): string {
  try { return new URL(req.headers.get("referer") ?? "/", SITE_URL).pathname.slice(0, 120); } catch { return "/"; }
}
