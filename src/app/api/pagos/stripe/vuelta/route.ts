import { NextResponse } from "next/server";
import { getViewer } from "@/lib/supabase/server";
import { confirmStripeCard, confirmStripePayment, confirmStripeTrial } from "@/lib/stripe-billing";
import { reportStartTrial } from "@/lib/meta-start-trial";
import { confirmPurchase } from "@/lib/challenge-purchase";
import { errCode, logError } from "@/lib/log";
import { memoryRateLimit } from "@/lib/security";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Vuelta de los métodos de Stripe que salen del sitio para confirmar (la mayoría se confirma sin salir).
 * GET ?payment_intent=pi_… -> consulta en Stripe y manda a la app (pagado) o a Mi plan (pendiente o rechazado).
 * GET ?setup_intent=seti_… -> tarjeta guardada sin cobro: prueba de un socio (0082) o cobro programado.
 * Un reto o una temporada vuelve a su pantalla de confirmación.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const pi = url.searchParams.get("payment_intent") ?? "";
  const v = await getViewer();
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin), 303);
  if (!v) return to(`/entrar?next=${encodeURIComponent("/app/suscripcion")}`);
  if (!memoryRateLimit(`stripe:vuelta:${v.id}`, 20, 10 * 60_000)) return to("/app/suscripcion?pago=pendiente");
  const si = url.searchParams.get("setup_intent");
  if (si) {
    try {
      const saved = await confirmStripeCard(si, v);
      if (saved) return to("/app/suscripcion");
      const r = await confirmStripeTrial(si, v.id);
      reportStartTrial(req, r.startTrial);
      if (r.outcome === "prueba_ok") return to("/app/primer-entreno?prueba=1");
      return to(r.outcome === "confirmando" ? "/app/suscripcion?pago=pendiente" : "/bienvenida");
    } catch (e) {
      logError("pagos", "stripe_trial_return_failed", { kind: errCode(e) });
      return to("/app/suscripcion?pago=pendiente");
    }
  }
  try {
    const bought = await confirmPurchase(pi, v.id);
    if (bought) return to(`/pago/${bought.slug.startsWith("temporada-") ? "temporada" : "reto"}/exito?pi=${encodeURIComponent(pi)}`);
    const r = await confirmStripePayment(pi, v.id);
    if (r.outcome === "pago_ok") return to("/app/primer-entreno?pago=1");
    return to(`/app/suscripcion?pago=${r.outcome === "confirmando" ? "pendiente" : "rechazado"}`);
  } catch (e) {
    logError("pagos", "stripe_return_failed", { kind: errCode(e) });
    return to("/app/suscripcion?pago=pendiente");
  }
}
