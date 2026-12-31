import { webPayBlocked } from "@/lib/native-pay";
import { NextResponse } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, memoryRateLimit, singleFlight } from "@/lib/security";
import { parseIntent } from "@/lib/checkout-intent";
import { BillingError } from "@/lib/billing";
import { StripeError } from "@/lib/stripe";
import { startStripeCard } from "@/lib/stripe-billing";
import { adminClient } from "@/lib/supabase/admin";
import { normalizeCondoCode } from "@/lib/condos";
import { dbRateLimitAll } from "@/lib/security/db-rate-limit";
import { recordPaymentFailed } from "@/lib/pago-fallo-server";
import { consentAccepted } from "@/lib/billing-consent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Guardar una tarjeta sin cobrar hoy: POST { plan, billing, condo?, consent? } -> { clientSecret }. El formulario de Stripe la
 * confirma en el navegador (el número nunca pasa por aquí) y /api/pagos/stripe/tarjeta/confirmar la lee en Stripe y la guarda.
 */
export async function POST(req: Request) {
  const native = webPayBlocked(req);
  if (native) return native;
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  if (v.demo) return NextResponse.json({ ok: false, demo: true, error: "Modo demo: no se guardan tarjetas reales." }, { status: 409 });
  const body = (await req.json().catch(() => ({}))) as { plan?: unknown; billing?: unknown; condo?: unknown; consent?: unknown };
  const pb = parseIntent(body.plan, body.billing);
  if (!pb) return NextResponse.json({ ok: false, error: "Plan o periodo inválido." }, { status: 400 });
  const db = adminClient();
  if (!memoryRateLimit(`stripe:tarjeta:${v.id}`, 8, 10 * 60_000) || !(await dbRateLimitAll(db, [{ key: `tarjeta:guardar:${v.id}`, windowSec: 3600, max: 10 }, { key: `tarjeta:guardar:dia:${v.id}`, windowSec: 86400, max: 25 }])))
    return NextResponse.json({ ok: false, error: "Demasiados intentos con tarjetas. Espera un rato e intenta de nuevo." }, { status: 429, headers: { "Retry-After": "600" } });
  try {
    const r = await singleFlight(`stripe:tarjeta:${v.id}`, () => startStripeCard(v, { ...pb, condo: normalizeCondoCode(body.condo), consent: consentAccepted(body.consent, req.headers) }));
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof BillingError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    logError("pagos", "stripe_card_start_failed", { kind: errCode(e) });
    await recordPaymentFailed(db, { userId: v.id, provider: "stripe", stage: "tarjeta", code: e instanceof StripeError ? `stripe_${e.status}` : errCode(e), plan: pb.plan, billing: pb.billing });
    return NextResponse.json({ ok: false, error: "No pudimos abrir el formulario. Intenta de nuevo en un momento." }, { status: 502 });
  }
}
