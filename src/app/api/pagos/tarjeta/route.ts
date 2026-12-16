import { NextResponse } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, memoryRateLimit, singleFlight } from "@/lib/security";
import { BillingError } from "@/lib/billing";
import { removeCard } from "@/lib/trial-billing";
import { adminClient } from "@/lib/supabase/admin";
import { dbRateLimit } from "@/lib/security/db-rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Quitar la tarjeta guardada. Body: { action: "quitar" } -> { ok }. Guardar una nueva es /api/pagos/stripe/tarjeta. */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { action?: unknown };
  if (body.action !== "quitar") return NextResponse.json({ ok: false, error: "Acción inválida." }, { status: 400 });
  if (v.demo) return NextResponse.json({ ok: false, demo: true, error: "Modo demo: no hay tarjetas reales." }, { status: 409 });
  if (!memoryRateLimit(`tarjeta:quitar:${v.id}`, 8, 10 * 60_000) || !(await dbRateLimit(adminClient(), `tarjeta:quitar:${v.id}`, 3600, 20)))
    return NextResponse.json({ ok: false, error: "Demasiados intentos con tarjetas. Espera un rato e intenta de nuevo." }, { status: 429, headers: { "Retry-After": "600" } });
  try {
    await singleFlight(`tarjeta:quitar:${v.id}`, () => removeCard(v));
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof BillingError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    logError("pagos", "tarjeta_failed", { kind: errCode(e), action: "quitar" });
    return NextResponse.json({ ok: false, error: "No pudimos quitar tu tarjeta. Intenta de nuevo en un momento." }, { status: 502 });
  }
}
