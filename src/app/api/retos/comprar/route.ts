import { webPayBlocked } from "@/lib/native-pay";
import { NextResponse } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, memoryRateLimit, singleFlight } from "@/lib/security";
import { BillingError } from "@/lib/billing";
import { startChallengeCheckout } from "@/lib/challenge-purchase";
import { adminClient } from "@/lib/supabase/admin";
import { dbRateLimit } from "@/lib/security/db-rate-limit";

export const dynamic = "force-dynamic";

/** Inicia la compra de un reto Premium. Body: { slug } -> { url } de nuestra página de pago (Stripe). */
export async function POST(req: Request) {
  const native = webPayBlocked(req);
  if (native) return native;
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { slug?: unknown };
  const slug = typeof body.slug === "string" && /^[a-z0-9-]{2,60}$/.test(body.slug) ? body.slug : null;
  if (!slug) return NextResponse.json({ ok: false, error: "Reto inválido." }, { status: 400 });
  // Las temporadas se compran por /api/temporadas/comprar (precio fijo, ventana de inscripción y sin repetir).
  if (slug.startsWith("temporada-")) return NextResponse.json({ ok: false, error: "Compra la temporada desde su página." }, { status: 400 });
  if (v.demo) return NextResponse.json({ ok: false, demo: true, error: "Modo demo: aquí no se cobra. En la app real pagas con tarjeta en USD." }, { status: 409 });
  // Cada intento crea un cobro en Stripe: límite en memoria (por instancia) y en la base (compartido, 0023).
  if (!memoryRateLimit(`reto-compra:${v.id}`, 10, 10 * 60_000) || !(await dbRateLimit(adminClient(), `reto-compra:${v.id}`, 3600, 20)))
    return NextResponse.json({ ok: false, error: "Demasiados intentos. Espera unos minutos e intenta de nuevo." }, { status: 429, headers: { "Retry-After": "600" } });
  try {
    const { url } = await singleFlight(`reto-compra:${v.id}:${slug}`, () => startChallengeCheckout(v, slug));
    return NextResponse.json({ ok: true, url });
  } catch (e) {
    if (e instanceof BillingError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    logError("pagos-retos", "checkout_failed", { kind: errCode(e) });
    return NextResponse.json({ ok: false, error: "No pudimos iniciar el pago. Intenta de nuevo en un momento." }, { status: 502 });
  }
}
