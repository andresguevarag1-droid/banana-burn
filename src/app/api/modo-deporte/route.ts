import { webPayBlocked } from "@/lib/native-pay";
import { modeLive } from "@/lib/modo-deporte";
import { NextResponse } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, memoryRateLimit, singleFlight } from "@/lib/security";
import { adminClient } from "@/lib/supabase/admin";
import { dbRateLimit } from "@/lib/security/db-rate-limit";
import { ipCountryOf } from "@/lib/billing-consent";
import { SPORT_IDS, type SportId } from "@/lib/seasons";
import { activateMode, getMode, nextCycle, setModeCancel } from "@/lib/modo-deporte-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Modo deporte. Body: { action: "activar", sport, accepted: { version, amountMinor } } | { action: "ciclo" } |
 * { action: "cancelar" } | { action: "seguir" }. El precio, el cobro y el acceso se deciden en el servidor.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { action?: unknown; sport?: unknown; accepted?: { version?: unknown; amountMinor?: unknown } };
  const action = typeof body.action === "string" ? body.action : "";
  if (!memoryRateLimit(`modo-deporte:${v.id}`, 12, 10 * 60_000)) return NextResponse.json({ ok: false, error: "Demasiados intentos. Espera unos minutos." }, { status: 429 });
  try {
    // Dentro de la app no se empieza ni se retoma un cobro web. Cambiar de deporte con el modo vigente no cobra: sí se puede.
    const native = action === "seguir" || (action === "activar" && !modeLive(await getMode(v))) ? webPayBlocked(req) : null;
    if (native) return native;
    if (action === "activar") {
      const sport = SPORT_IDS.includes(body.sport as SportId) ? (body.sport as SportId) : null;
      if (!sport) return NextResponse.json({ ok: false, error: "Elige un deporte." }, { status: 400 });
      if (!v.demo && !(await dbRateLimit(adminClient(), `modo-deporte:${v.id}`, 3600, 10))) return NextResponse.json({ ok: false, error: "Demasiados intentos. Espera unos minutos." }, { status: 429 });
      const a = body.accepted && typeof body.accepted === "object" ? { version: typeof body.accepted.version === "string" ? body.accepted.version : undefined, amountMinor: typeof body.accepted.amountMinor === "number" ? body.accepted.amountMinor : undefined } : null;
      const r = await singleFlight(`modo-deporte:${v.id}`, () => activateMode(v, sport, a, ipCountryOf(req.headers)));
      return r.ok ? NextResponse.json(r) : NextResponse.json(r, { status: r.status });
    }
    if (action === "ciclo") { const r = await nextCycle(v); return NextResponse.json(r, { status: r.ok ? 200 : 409 }); }
    if (action === "cancelar" || action === "seguir") { const r = await setModeCancel(v, action === "cancelar"); return NextResponse.json(r, { status: r.ok ? 200 : 409 }); }
    return NextResponse.json({ ok: false, error: "Acción inválida." }, { status: 400 });
  } catch (e) {
    logError("modo-deporte", "action_failed", { kind: errCode(e), action });
    return NextResponse.json({ ok: false, error: "No pudimos completar la acción. Intenta de nuevo." }, { status: 502 });
  }
}
