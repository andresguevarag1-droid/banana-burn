import { NextResponse } from "next/server";
import { isStripeConfigured, parseEvent, verifyWebhook } from "@/lib/stripe";
import { handleStripeEvent } from "@/lib/stripe-billing";
import { errCode, logError, logWarn } from "@/lib/log";
import { clientIp } from "@/lib/security";
import { hitLimit, tooMany } from "@/lib/security/limits";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Webhook de Stripe (0081). Eventos: payment_intent.succeeded y payment_intent.payment_failed.
 * Firma Stripe-Signature (HMAC con STRIPE_WEBHOOK_SECRET). Solo el pago de hoy: activa si la persona cerró la página antes
 * de confirmar. Siempre vuelve a consultar el pago en Stripe antes de activar (confirmStripePayment).
 */
export async function POST(req: Request) {
  const lim = await hitLimit("pagos:webhook", `ip:${clientIp(req)}`);
  if (!lim.ok) { logWarn("pagos:stripe-webhook", "rate_limited"); return tooMany(lim); }
  if (!isStripeConfigured()) return NextResponse.json({ ok: false }, { status: 503 });
  const raw = await req.text();
  if (!verifyWebhook(raw, req.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET)) {
    logWarn("pagos:stripe-webhook", "bad_signature");
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const evt = parseEvent(raw);
  if (!evt) return NextResponse.json({ ok: false, error: "payload inválido" }, { status: 400 });
  try {
    const r = await handleStripeEvent(evt);
    return NextResponse.json({ ok: true, result: r });
  } catch (e) {
    logError("pagos:stripe-webhook", "exception", { type: evt.type.slice(0, 60), kind: errCode(e) });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
