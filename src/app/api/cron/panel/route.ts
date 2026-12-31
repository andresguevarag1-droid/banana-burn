import { NextResponse } from "next/server";
import { bearerOk } from "@/lib/security";
import { errCode, logError } from "@/lib/log";
import { adminClient } from "@/lib/supabase/admin";
import { loadPanelResumen } from "@/lib/panel-resumen-server";
import { revisarPasarela } from "@/lib/pasarela";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Cada hora (vercel.json): deja en el log los totales del negocio para el dashboard (panel-resumen.ts). Solo lectura de la
 * base y solo totales. Si falla queda el error en el log y el dashboard sigue mostrando el último resumen con su hora.
 */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ ok: true, skipped: "CRON_SECRET no configurado (modo demo)" });
  if (!bearerOk(req.headers.get("authorization"), process.env.CRON_SECRET)) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });
  const db = adminClient();
  if (!db) return NextResponse.json({ ok: true, skipped: "sin base" });
  try {
    const now = new Date();
    const [resumen, pasarela] = await Promise.all([loadPanelResumen(db, now), revisarPasarela(now)]);
    console.info(JSON.stringify({ kind: "panel", at: now.toISOString(), ...resumen, pasarela }));
    return NextResponse.json({ ok: true });
  } catch (e) {
    logError("cron:panel", "resumen_failed", { kind: errCode(e) });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
