import { NextResponse } from "next/server";
import { errCode, logError } from "@/lib/log";
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin, memoryRateLimit, singleFlight } from "@/lib/security";
import { isSeasonSlug } from "@/lib/seasons";
import { joinIncludedSeason } from "@/lib/season-purchase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Une a la persona a una temporada incluida en su plan (desde la T2). Body: { slug } -> { ok, slug }. Todo se verifica en el servidor. */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "Origen no permitido." }, { status: 403 });
  const v = await getViewer();
  if (!v) return NextResponse.json({ ok: false, error: "Inicia sesión para continuar." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { slug?: unknown };
  const slug = typeof body.slug === "string" && isSeasonSlug(body.slug) ? body.slug : null;
  if (!slug) return NextResponse.json({ ok: false, error: "Temporada inválida." }, { status: 400 });
  if (v.demo) return NextResponse.json({ ok: true, demo: true, slug });
  if (!memoryRateLimit(`temporada-unirme:${v.id}`, 10, 10 * 60_000)) return NextResponse.json({ ok: false, error: "Demasiados intentos. Espera unos minutos." }, { status: 429 });
  try {
    const r = await singleFlight(`temporada-unirme:${v.id}`, () => joinIncludedSeason(v, slug));
    return r.ok ? NextResponse.json({ ok: true, slug: r.slug }) : NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  } catch (e) {
    logError("temporadas", "join_failed", { kind: errCode(e) });
    return NextResponse.json({ ok: false, error: "No pudimos sumarte a la temporada. Intenta de nuevo." }, { status: 502 });
  }
}
