import { NextResponse } from "next/server";
import { recordAppEvent } from "@/lib/billing";
import { errCode, logError, logWarn } from "@/lib/log";
import { idsFromEvent, syncApple } from "@/lib/revenuecat";
import { clientIp, safeEqual } from "@/lib/security";
import { hitLimit, tooMany } from "@/lib/security/limits";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Avisos de RevenueCat (compras de Apple). Se valida el encabezado Authorization que se escribe en su panel
 * (REVENUECAT_WEBHOOK_AUTH) y del cuerpo solo se toma a quién se refiere: el estado se le pregunta a RevenueCat (syncApple).
 * Un 500 hace que RevenueCat lo reintente.
 */
export async function POST(req: Request) {
  const lim = await hitLimit("pagos:webhook", `ip:${clientIp(req)}`);
  if (!lim.ok) { logWarn("pagos:apple-webhook", "rate_limited"); return tooMany(lim); }
  const want = (process.env.REVENUECAT_WEBHOOK_AUTH ?? "").trim();
  const db = adminClient();
  if (!want || !db) return NextResponse.json({ ok: false }, { status: 503 });
  if (!safeEqual(req.headers.get("authorization"), want)) {
    logWarn("pagos:apple-webhook", "bad_auth");
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const evt = idsFromEvent(await req.json().catch(() => null));
  try {
    // Primero la cuenta que recibe la compra; después la que la entregó.
    for (const id of evt.ids) await syncApple(db, id);
    for (const id of evt.moved) await syncApple(db, id, { moved: true });
    const who = evt.ids[0] ?? evt.moved[0];
    if (evt.id && who) await recordAppEvent(db, `apple:${evt.id}`, `apple.${evt.type.toLowerCase()}`, who, null, {});
    return NextResponse.json({ ok: true });
  } catch (e) {
    logError("pagos:apple-webhook", "exception", { type: evt.type, kind: errCode(e) });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
