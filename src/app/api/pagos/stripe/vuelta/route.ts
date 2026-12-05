import { NextResponse } from "next/server";
import { getViewer } from "@/lib/supabase/server";
import { confirmStripePayment } from "@/lib/stripe-billing";
import { errCode, logError } from "@/lib/log";
import { memoryRateLimit } from "@/lib/security";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Vuelta de los métodos de Stripe que salen del sitio para confirmar (la mayoría se confirma sin salir).
 * GET ?payment_intent=pi_… -> consulta en Stripe y manda a la app (pagado) o a Mi plan (pendiente o rechazado).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const pi = url.searchParams.get("payment_intent") ?? "";
  const v = await getViewer();
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin), 303);
  if (!v) return to(`/entrar?next=${encodeURIComponent("/app/suscripcion")}`);
  if (!memoryRateLimit(`stripe:vuelta:${v.id}`, 20, 10 * 60_000)) return to("/app/suscripcion?pago=pendiente");
  try {
    const r = await confirmStripePayment(pi, v.id);
    if (r.outcome === "pago_ok") return to("/app/primer-entreno?pago=1");
    return to(`/app/suscripcion?pago=${r.outcome === "confirmando" ? "pendiente" : "rechazado"}`);
  } catch (e) {
    logError("pagos", "stripe_return_failed", { kind: errCode(e) });
    return to("/app/suscripcion?pago=pendiente");
  }
}
