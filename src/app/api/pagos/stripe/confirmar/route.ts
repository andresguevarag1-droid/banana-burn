import { NextResponse } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, memoryRateLimit } from "@/lib/security";
import { BillingError } from "@/lib/billing";
import { confirmStripePayment } from "@/lib/stripe-billing";
import { FAIL_MESSAGE } from "@/lib/pago-fallo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST { paymentIntent } -> { outcome: "pago_ok" | "confirmando" | "rechazada", error? }
 * Después de que el formulario de Stripe confirmó el pago: lo CONSULTA en Stripe (el navegador no da acceso) y activa el plan.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  if (!memoryRateLimit(`stripe:confirmar:${v.id}`, 20, 10 * 60_000)) return NextResponse.json({ ok: false, error: "Demasiados intentos." }, { status: 429 });
  const body = (await req.json().catch(() => ({}))) as { paymentIntent?: unknown };
  if (typeof body.paymentIntent !== "string") return NextResponse.json({ ok: false, error: "Pago inválido." }, { status: 400 });
  try {
    const r = await confirmStripePayment(body.paymentIntent, v.id);
    // 25 dic 2026: queda en los registros por qué no se cobró (sin datos de la persona), sin entrar a Stripe.
    if (r.outcome !== "pago_ok") logError("pagos", "stripe_no_cobrado", { kind: r.kind ?? r.outcome });
    return NextResponse.json({ ok: r.outcome === "pago_ok", outcome: r.outcome, ...(r.kind ? { kind: r.kind, error: FAIL_MESSAGE[r.kind] } : {}) });
  } catch (e) {
    if (e instanceof BillingError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    logError("pagos", "stripe_confirm_failed", { kind: errCode(e) });
    return NextResponse.json({ ok: false, outcome: "confirmando", error: FAIL_MESSAGE.sin_confirmar }, { status: 502 });
  }
}
