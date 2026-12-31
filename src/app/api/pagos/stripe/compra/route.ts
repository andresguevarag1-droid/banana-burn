import { webPayBlocked } from "@/lib/native-pay";
import { NextResponse } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, memoryRateLimit } from "@/lib/security";
import { confirmPurchase } from "@/lib/challenge-purchase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** POST { paymentIntent } -> { paid }. Después de pagar un reto o una temporada: se consulta en Stripe y se otorga. */
export async function POST(req: Request) {
  const native = webPayBlocked(req);
  if (native) return native;
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  if (!memoryRateLimit(`stripe:compra:${v.id}`, 20, 10 * 60_000)) return NextResponse.json({ ok: false, error: "Demasiados intentos." }, { status: 429 });
  const body = (await req.json().catch(() => ({}))) as { paymentIntent?: unknown };
  if (typeof body.paymentIntent !== "string") return NextResponse.json({ ok: false, error: "Pago inválido." }, { status: 400 });
  try {
    const r = await confirmPurchase(body.paymentIntent, v.id);
    if (!r) return NextResponse.json({ ok: false, error: "Pago inválido." }, { status: 404 });
    return NextResponse.json({ ok: true, paid: r.paid });
  } catch (e) {
    // El webhook firmado lo otorga igual: la pantalla de confirmación espera.
    logError("pagos", "stripe_purchase_confirm_failed", { kind: errCode(e) });
    return NextResponse.json({ ok: true, paid: false });
  }
}
