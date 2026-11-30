import { NextResponse } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, singleFlight } from "@/lib/security";
import { BillingError } from "@/lib/billing";
import { requestGuarantee } from "@/lib/garantia-server";
import { hitLimit, tooMany } from "@/lib/security/limits";

export const dynamic = "force-dynamic";

/** #357: garantía de 7 días. Corta el plan en el momento y registra la devolución. Body opcional: { reason } */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { reason?: unknown };
  if (v.demo) return NextResponse.json({ ok: true, demo: true, amountMinor: 499 });
  const lim = await hitLimit("pagos:cancelar", v.id);
  if (!lim.ok) return tooMany(lim);
  try {
    const r = await singleFlight(`garantia:${v.id}`, () => requestGuarantee(v, typeof body.reason === "string" ? body.reason : null));
    return NextResponse.json({ ok: true, amountMinor: r.amountMinor });
  } catch (e) {
    if (e instanceof BillingError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    logError("pagos", "guarantee_failed", { kind: errCode(e) });
    return NextResponse.json({ ok: false, error: "No pudimos registrar tu solicitud. Escríbenos a hola@bananaburn.app y la atendemos hoy." }, { status: 500 });
  }
}
