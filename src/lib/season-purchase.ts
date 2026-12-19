// Compra y canje de temporadas. SOLO SERVIDOR.
// Regla de oro (igual que planes y retos): una temporada se otorga SOLO con un pago confirmado servidor a servidor
// (Stripe, con confirmPurchase de challenge-purchase.ts) o con el canje del plan anual
// verificado aquí con la suscripción guardada. Nunca con datos del navegador. El precio es el de public.seasons.
import "server-only";
import { isModeSlug } from "./modo-deporte";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import type { Viewer } from "@/lib/supabase/server";
import { BillingError } from "@/lib/billing";
import { openPurchase } from "@/lib/challenge-purchase";
import { getEntitlements, type Entitlements } from "@/lib/entitlements";
import { todayFor } from "@/lib/today";
import { canEnroll, canRedeemAnnual, purchaseBlock, type AnnualSub, type SeasonInfo } from "@/lib/seasons";
import { getSeason } from "@/lib/seasons-server";

const log = (msg: string, meta?: Record<string, unknown>) => console.info(JSON.stringify({ scope: "pagos-temporadas", msg, ...meta }));

function admin(): SupabaseClient {
  const a = adminClient();
  if (!a) throw new BillingError("Pagos no configurados: falta SUPABASE_SERVICE_ROLE_KEY.", 503);
  return a;
}

const owns = async (db: SupabaseClient, userId: string, slug: string) =>
  !!(await db.from("challenge_entitlements").select("challenge_slug").eq("user_id", userId).eq("challenge_slug", slug).maybeSingle()).data;

/** Revisa que se pueda comprar: temporada vigente, inscripciones abiertas, sin repetir y con plan o prueba. */
async function checkBuyable(db: SupabaseClient, v: Viewer, slug: string): Promise<SeasonInfo> {
  const s = await getSeason(false, slug);
  if (!s) throw new BillingError("Esta temporada no existe.", 404);
  if (s.included) throw new BillingError("Esta temporada viene incluida en tu plan: no se paga aparte.", 409);
  const ent = await getEntitlements(v);
  const block = purchaseBlock(s, { owned: await owns(db, v.id, slug), today: todayFor(v).iso, hasAccess: ent.app });
  if (block) throw new BillingError(block, 409);
  return s;
}

/** Inicia la compra con Stripe. El precio y la ventana de inscripción los pone el servidor. */
export async function startSeasonCheckout(v: Viewer, slug: string): Promise<{ url: string }> {
  const db = admin();
  const s = await checkBuyable(db, v, slug);
  return openPurchase(db, v, { slug, title: s.title, amountMinor: s.priceMinor, listMinor: s.priceMinor, discountPct: 0, page: "/pago/temporada" });
}

// ───────────── Plan anual: 1 temporada incluida por periodo pagado ─────────────

export type RedeemResult = { ok: true; slug: string } | { ok: false; error: string; status: number };

/**
 * Canje de la temporada incluida en el plan anual. Verifica en la base: suscripción anual activa y pagada (no en prueba),
 * sin canje en este periodo, temporada abierta y sin repetir. La fila de season_redemptions (única por periodo) frena
 * dos canjes simultáneos. Si después el plan se cancela o se reembolsa, la temporada canjeada sigue sus 8 semanas.
 */
export async function redeemAnnualSeason(v: Viewer, slug: string): Promise<RedeemResult> {
  const db = admin();
  const s = await getSeason(false, slug);
  if (!s) return { ok: false, error: "Esta temporada no existe.", status: 404 };
  if (!canEnroll(s, todayFor(v).iso)) return { ok: false, error: "Las inscripciones de esta temporada cerraron.", status: 409 };
  if (await owns(db, v.id, slug)) return { ok: false, error: "Ya tienes esta temporada.", status: 409 };
  const [{ data: subs }, { data: reds }] = await Promise.all([
    db.from("subscriptions").select("id,billing,status,current_period_start,current_period_end,plan").eq("user_id", v.id),
    db.from("season_redemptions").select("sub_id,period_start").eq("user_id", v.id),
  ]);
  const k = canRedeemAnnual((subs ?? []) as AnnualSub[], (reds ?? []) as { sub_id: string; period_start: string }[]);
  if (!k) return { ok: false, error: "Tu plan anual ya incluyó una temporada en este periodo, o todavía no tienes un plan anual pagado.", status: 409 };
  const { data: red, error } = await db.from("season_redemptions").insert({ user_id: v.id, slug, sub_id: k.subId, period_start: k.periodStart }).select("id").single();
  if (error || !red) return { ok: false, error: "Ya usaste la temporada incluida en tu plan anual.", status: 409 };
  const { error: entErr } = await db.from("challenge_entitlements").upsert({ user_id: v.id, challenge_slug: slug, source: "anual", reason: `Plan anual ${k.subId} desde ${k.periodStart}` }, { onConflict: "user_id,challenge_slug", ignoreDuplicates: true });
  if (entErr) {
    await db.from("season_redemptions").delete().eq("id", red.id);
    return { ok: false, error: "No pudimos activar tu temporada. Intenta de nuevo.", status: 500 };
  }
  log("temporada canjeada con el plan anual", { userId: v.id, slug, sub: k.subId });
  return { ok: true, slug };
}

// ───────────── Temporadas incluidas en el plan (desde la Temporada 2) ─────────────

/** ¿Puede unirse a una temporada incluida? Plan pagado vigente (suscripción, cortesía o staff), sin contar pruebas. Pura. */
export function canJoinIncluded(ent: Pick<Entitlements, "app" | "plan" | "trial">): boolean {
  return ent.app && ent.plan !== "free" && !ent.trial;
}

/**
 * Unirse a una temporada incluida en el plan. Se verifica en el servidor: temporada incluida y vigente, plan pagado y sin
 * repetir. Queda como derecho de fuente 'plan' (monto 0), para el cuestionario y el panel. Si el plan se cae, la app se
 * bloquea completa, temporada incluida.
 */
export async function joinIncludedSeason(v: Viewer, slug: string): Promise<RedeemResult> {
  // 19 dic 2026: la Temporada 2 es el Modo deporte (extra mensual): ya no se une gratis desde aquí.
  if (isModeSlug(slug)) return { ok: false, error: "Este deporte se activa con el Modo deporte, desde la sección Modo deporte.", status: 409 };
  const db = admin();
  const s = await getSeason(false, slug);
  if (!s) return { ok: false, error: "Esta temporada no existe.", status: 404 };
  if (!s.included) return { ok: false, error: "Esta temporada se compra aparte.", status: 409 };
  if (!canEnroll(s, todayFor(v).iso)) return { ok: false, error: "Esta temporada ya terminó. Te avisamos cuando abra la próxima.", status: 409 };
  if (await owns(db, v.id, slug)) return { ok: true, slug };
  if (!canJoinIncluded(await getEntitlements(v))) return { ok: false, error: "La temporada viene incluida en tu plan. Activa tu plan para unirte.", status: 402 };
  const { error } = await db.from("challenge_entitlements").upsert({ user_id: v.id, challenge_slug: slug, source: "plan", reason: "Incluida en el plan" }, { onConflict: "user_id,challenge_slug", ignoreDuplicates: true });
  if (error) return { ok: false, error: "No pudimos sumarte a la temporada. Intenta de nuevo.", status: 500 };
  log("temporada incluida: se unió", { userId: v.id, slug });
  return { ok: true, slug };
}
