import { webPayBlocked } from "@/lib/native-pay";
import { NextResponse } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, memoryRateLimit, singleFlight } from "@/lib/security";
import { parseIntent as parsePlanBilling } from "@/lib/checkout-intent";
import { BillingError } from "@/lib/billing";
import { ConsentMismatch } from "@/lib/trial-billing";
import { StripeError } from "@/lib/stripe";
import { startStripePayToday } from "@/lib/stripe-billing";
import { adminClient } from "@/lib/supabase/admin";
import { dbRateLimit } from "@/lib/security/db-rate-limit";
import { recordPaymentFailed } from "@/lib/pago-fallo-server";
import { consentAccepted as accepted } from "@/lib/billing-consent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Pagar un plan hoy, en cualquier país: POST { plan, billing, consent } -> { clientSecret, publishableKey, amountMinor, order, test }
 * El formulario de Stripe confirma el pago en el navegador (el número nunca pasa por aquí) y luego /api/pagos/stripe/confirmar lo
 * verifica con Stripe antes de activar el plan.
 */
export async function POST(req: Request) {
  const native = webPayBlocked(req);
  if (native) return native;
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  if (v.demo) return NextResponse.json({ ok: false, demo: true, error: "Modo demo: no se cobra de verdad." }, { status: 409 });
  const body = (await req.json().catch(() => ({}))) as { plan?: unknown; billing?: unknown; consent?: unknown };
  const pb = parsePlanBilling(body.plan, body.billing);
  if (!pb) return NextResponse.json({ ok: false, error: "Plan o periodo inválido." }, { status: 400 });
  if (!memoryRateLimit(`stripe:pago:${v.id}`, 8, 10 * 60_000) || !(await dbRateLimit(adminClient(), `stripe:pago:${v.id}`, 3600, 15)))
    return NextResponse.json({ ok: false, error: "Demasiados intentos. Espera un rato e intenta de nuevo." }, { status: 429, headers: { "Retry-After": "600" } });
  try {
    const r = await singleFlight(`stripe:pago:${v.id}`, () => startStripePayToday(v, pb.plan, pb.billing, accepted(body.consent, req.headers)));
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ConsentMismatch) return NextResponse.json({ ok: false, error: e.message, consent: e.terms }, { status: e.status });
    if (e instanceof BillingError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    logError("pagos", "stripe_start_failed", { kind: errCode(e) });
    await recordPaymentFailed(adminClient(), { userId: v.id, provider: "stripe", stage: "checkout", code: e instanceof StripeError ? `stripe_${e.status}` : errCode(e), plan: pb.plan, billing: pb.billing });
    return NextResponse.json({ ok: false, error: "No pudimos abrir el pago. Intenta de nuevo en un momento." }, { status: 502 });
  }
}
