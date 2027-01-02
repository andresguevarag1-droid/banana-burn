import { NextResponse } from "next/server";
import { getEntitlements } from "@/lib/entitlements";
import { errCode, logError } from "@/lib/log";
import { requestPlatform } from "@/lib/platform-server";
import { storeConfigFrom, syncStores } from "@/lib/revenuecat";
import { isSameOrigin, singleFlight } from "@/lib/security";
import { hitLimit, tooMany } from "@/lib/security/limits";
import { canBuyInApp, redeemUrl, type StoreOptions } from "@/lib/store-products";
import { adminClient } from "@/lib/supabase/admin";
import { getViewer } from "@/lib/supabase/server";
import { firstMonthHalf } from "@/lib/trial-billing";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const no = (code: string, error: string, status: number) => NextResponse.json({ ok: false, code, error }, { status });

/**
 * Compra dentro de la app de iPhone o de Android. Nunca da acceso por lo que diga el teléfono.
 * - { action: "opciones" }: ¿se le puede vender? Se pregunta al abrir la pantalla y otra vez justo antes de comprar.
 * - { action: "confirmar" }: después de comprar o restaurar, le pregunta a RevenueCat y guarda el plan sin esperar el aviso.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return no("origen", "Origen no permitido.", 403);
  const v = await getViewer();
  if (!v) return no("sesion", "No autorizado", 401);
  const platform = await requestPlatform();
  const cfg = platform === "web" ? null : storeConfigFrom(process.env, platform === "ios" ? "apple" : "google"), db = adminClient();
  if (v.demo || !cfg || !db) return no("no_disponible", "Las compras en la app todavía no están disponibles.", 503);
  const lim = await hitLimit("pagos:tienda", v.id);
  if (!lim.ok) return tooMany(lim);
  const { action } = (await req.json().catch(() => ({}))) as { action?: unknown };
  try {
    if (action === "opciones") {
      if (!canBuyInApp(await getEntitlements(v))) return no("ya_tiene", "Ya tienes tu plan. No tienes que comprar nada más.", 409);
      const half = await firstMonthHalf(db, v.id);
      const { apple } = cfg;
      const redeem = half && apple ? { entreno: redeemUrl(apple.appId, apple.codes.entreno), completo: redeemUrl(apple.appId, apple.codes.completo) } : null;
      return NextResponse.json({ ok: true, store: cfg.store, key: cfg.publicKey, userId: v.id, half, redeem } satisfies StoreOptions & { ok: true });
    }
    if (action === "confirmar") {
      await singleFlight(`tienda:${v.id}`, () => syncStores(db, v.id));
      const ent = await getEntitlements(v);
      return NextResponse.json({ ok: true, active: ent.fromSubscription && ent.app });
    }
    return no("accion", "Acción inválida.", 400);
  } catch (e) {
    logError("pagos:tienda", "failed", { kind: errCode(e) });
    return no("intenta", "No pudimos confirmarlo todavía. Intenta de nuevo en un momento.", 502);
  }
}
