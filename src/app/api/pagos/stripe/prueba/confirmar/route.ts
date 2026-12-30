import { NextResponse } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, memoryRateLimit } from "@/lib/security";
import { BillingError } from "@/lib/billing";
import { confirmStripeTrial } from "@/lib/stripe-billing";
import { FAIL_MESSAGE } from "@/lib/pago-fallo";
import { reportStartTrial } from "@/lib/meta-start-trial";
import { TRIAL_BLOCK_MESSAGE } from "@/lib/socios";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST { setupIntent } -> { outcome: "prueba_ok" | "confirmando" | "rechazada" | "tarjeta_usada", chargeAt?, error? }
 * Después de que el formulario de Stripe guardó la tarjeta: la CONSULTA en Stripe (el navegador no da acceso) y empieza la prueba.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  if (!memoryRateLimit(`stripe:prueba-confirmar:${v.id}`, 20, 10 * 60_000)) return NextResponse.json({ ok: false, error: "Demasiados intentos." }, { status: 429 });
  const body = (await req.json().catch(() => ({}))) as { setupIntent?: unknown };
  if (typeof body.setupIntent !== "string") return NextResponse.json({ ok: false, error: "Tarjeta inválida." }, { status: 400 });
  try {
    const r = await confirmStripeTrial(body.setupIntent, v.id);
    reportStartTrial(req, r.startTrial);
    const error = r.outcome === "tarjeta_usada" ? TRIAL_BLOCK_MESSAGE.tarjeta_usada : r.kind ? FAIL_MESSAGE[r.kind] : undefined;
    return NextResponse.json({ ok: r.outcome === "prueba_ok", outcome: r.outcome, ...(r.chargeAt ? { chargeAt: r.chargeAt } : {}), ...(r.startTrial ? { startTrial: r.startTrial } : {}), ...(r.kind ? { kind: r.kind } : {}), ...(error ? { error } : {}) });
  } catch (e) {
    if (e instanceof BillingError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    logError("pagos", "stripe_trial_confirm_failed", { kind: errCode(e) });
    return NextResponse.json({ ok: false, outcome: "confirmando", error: FAIL_MESSAGE.sin_confirmar }, { status: 502 });
  }
}
