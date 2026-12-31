import { webPayBlocked } from "@/lib/native-pay";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, memoryRateLimit, singleFlight } from "@/lib/security";
import { parseIntent as parsePlanBilling } from "@/lib/checkout-intent";
import { BillingError } from "@/lib/billing";
import { ConsentMismatch } from "@/lib/trial-billing";
import { StripeError } from "@/lib/stripe";
import { startStripeTrial } from "@/lib/stripe-billing";
import { adminClient } from "@/lib/supabase/admin";
import { dbRateLimit } from "@/lib/security/db-rate-limit";
import { recordPaymentFailed } from "@/lib/pago-fallo-server";
import { consentAccepted as accepted } from "@/lib/billing-consent";
import { SOCIO_COOKIE } from "@/lib/socios";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Prueba de un socio (0082, H2U): POST { plan, billing, consent } -> { clientSecret, chargeAt, firstMinor, test }
 * Guarda la tarjeta sin cobrar (SetupIntent). El socio sale de la cookie que dejó su enlace (/h2u), nunca del cuerpo.
 * El formulario de Stripe la confirma en el navegador y /api/pagos/stripe/prueba/confirmar la verifica con Stripe.
 */
export async function POST(req: Request) {
  const native = webPayBlocked(req);
  if (native) return native;
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  if (v.demo) return NextResponse.json({ ok: false, demo: true, error: "Modo demo: no se guarda ninguna tarjeta." }, { status: 409 });
  const body = (await req.json().catch(() => ({}))) as { plan?: unknown; billing?: unknown; consent?: unknown };
  const pb = parsePlanBilling(body.plan, body.billing);
  if (!pb) return NextResponse.json({ ok: false, error: "Plan o periodo inválido." }, { status: 400 });
  if (!memoryRateLimit(`stripe:prueba:${v.id}`, 8, 10 * 60_000) || !(await dbRateLimit(adminClient(), `stripe:prueba:${v.id}`, 3600, 15)))
    return NextResponse.json({ ok: false, error: "Demasiados intentos. Espera un rato e intenta de nuevo." }, { status: 429, headers: { "Retry-After": "600" } });
  const socio = (await cookies()).get(SOCIO_COOKIE)?.value ?? null;
  try {
    const r = await singleFlight(`stripe:prueba:${v.id}`, () => startStripeTrial(v, socio, pb.plan, pb.billing, accepted(body.consent, req.headers)));
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ConsentMismatch) return NextResponse.json({ ok: false, error: e.message, consent: e.terms }, { status: e.status });
    if (e instanceof BillingError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    logError("pagos", "stripe_trial_start_failed", { kind: errCode(e) });
    await recordPaymentFailed(adminClient(), { userId: v.id, provider: "stripe", stage: "checkout", code: e instanceof StripeError ? `stripe_${e.status}` : errCode(e), plan: pb.plan, billing: pb.billing });
    return NextResponse.json({ ok: false, error: "No pudimos abrir el formulario. Intenta de nuevo en un momento." }, { status: 502 });
  }
}
