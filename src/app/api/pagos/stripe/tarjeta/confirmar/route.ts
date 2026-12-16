import { NextResponse, after } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { clientIp, isSameOrigin, memoryRateLimit, singleFlight } from "@/lib/security";
import { BillingError } from "@/lib/billing";
import { ConsentMismatch } from "@/lib/trial-billing";
import { confirmStripeCard } from "@/lib/stripe-billing";
import { FAIL_MESSAGE } from "@/lib/pago-fallo";
import { sendStartTrial } from "@/lib/meta-capi";
import { SITE_URL } from "@/lib/env";
import { nativeAgentFrom } from "@/lib/platform-ua";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST { setupIntent } -> { outcome: "guardada", card, charge, result } | { outcome: "confirmando" | "rechazada", kind, error }
 * La tarjeta se lee en Stripe (el navegador solo manda el ID). Si el monto aceptado ya no es el que se cobraría (p. ej. la tarjeta
 * ya usó el 50 %), 409 con { consent } y no se guarda nada (#329).
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v || v.demo) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  if (!memoryRateLimit(`stripe:tarjeta-confirmar:${v.id}`, 20, 10 * 60_000)) return NextResponse.json({ ok: false, error: "Demasiados intentos." }, { status: 429 });
  const body = (await req.json().catch(() => ({}))) as { setupIntent?: unknown };
  if (typeof body.setupIntent !== "string") return NextResponse.json({ ok: false, error: "Tarjeta inválida." }, { status: 400 });
  const si = body.setupIntent;
  try {
    const r = await singleFlight(`stripe:tarjeta-confirmar:${v.id}`, () => confirmStripeCard(si, v));
    if (!r) return NextResponse.json({ ok: false, error: "Tarjeta inválida." }, { status: 400 });
    if (r.outcome !== "guardada") return NextResponse.json({ ok: false, outcome: r.outcome, kind: r.kind, error: FAIL_MESSAGE[r.kind] });
    const { card, charge, outcome, startTrial } = r.result;
    // #331: la tarjeta empezó la prueba: StartTrial a Meta desde el servidor, con el mismo event_id del píxel. Desde la app nativa, nada.
    const ua = req.headers.get("user-agent") ?? "";
    if (startTrial && !nativeAgentFrom(ua)) {
      const ip = clientIp(req);
      const send = () => sendStartTrial(startTrial, { ip: ip === "local" ? "" : ip, ua, cookies: req.headers.get("cookie"), origin: SITE_URL, path: refererPath(req) });
      // after() fuera de un request (pruebas) lanza: el evento a Meta nunca puede tumbar el guardado.
      try { after(send); } catch { void Promise.resolve().then(send).catch(() => null); }
    }
    return NextResponse.json({ ok: true, outcome: "guardada", result: outcome, card, charge, startTrial: startTrial ?? null });
  } catch (e) {
    if (e instanceof ConsentMismatch) return NextResponse.json({ ok: false, error: e.message, consent: e.terms }, { status: e.status });
    if (e instanceof BillingError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    logError("pagos", "stripe_card_confirm_failed", { kind: errCode(e) });
    return NextResponse.json({ ok: false, outcome: "confirmando", error: FAIL_MESSAGE.sin_confirmar }, { status: 502 });
  }
}

/** Pantalla donde se guardó la tarjeta (bienvenida, Mi plan…), sin parámetros, para event_source_url. */
function refererPath(req: Request): string {
  try { return new URL(req.headers.get("referer") ?? "/", SITE_URL).pathname.slice(0, 120); } catch { return "/"; }
}
