// Modo deporte en el servidor: leer, activar (cobra el primer mes con la tarjeta guardada), cambiar de deporte, empezar el
// ciclo siguiente, cancelar y renovar cada mes (cron). SOLO SERVIDOR, service_role. La lógica pura vive en modo-deporte.ts.
// Regla de oro (igual que el plan): el Modo deporte se da solo con un cobro aprobado consultado en Stripe, o con el regalo
// guardado en la base. Nunca con datos del navegador; el precio lo pone el servidor.
import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { createClient, type Viewer } from "@/lib/supabase/server";
import { BillingError } from "@/lib/billing";
import { getEntitlements } from "@/lib/entitlements";
import { todayFor } from "@/lib/today";
import { chargeSavedCard, isStripeConfigured, type ChargeOutcome } from "@/lib/stripe";
import { demoState } from "@/lib/demo-persona";
import { SPORT_IDS, SPORTS, type SportId } from "@/lib/seasons";
import { usd2 } from "@/lib/num";
import { failKind, FAIL_MESSAGE } from "@/lib/pago-fallo";
import { errInfo } from "@/lib/security/log";
import {
  MODE_CONSENT_VERSION, MODE_MAX_ATTEMPTS, MODE_PRICE_MINOR, addMonth, modeConsentText, modeFirstOrder, modeLive, modeOrder, modeSlug,
  type ModeSource, type ModeStatus, type SportMode,
} from "@/lib/modo-deporte";

const log = (msg: string, meta?: Record<string, unknown>) => console.info(JSON.stringify({ scope: "modo-deporte", msg, ...meta }));
const COLS = "id,user_id,sport,status,source,price_minor,started_on,cycle,current_period_end,cancel_at_period_end,renewal_attempts,next_renewal_attempt_at,last_order";
type Row = {
  id: number; user_id: string; sport: string | null; status: string; source: string; price_minor: number; started_on: string | null; cycle: number;
  current_period_end: string | null; cancel_at_period_end: boolean; renewal_attempts: number; next_renewal_attempt_at: string | null; last_order: string | null;
};
const toMode = (r: Row): SportMode => ({
  id: r.id, sport: SPORT_IDS.includes(r.sport as SportId) ? (r.sport as SportId) : null, status: r.status as ModeStatus, source: r.source as ModeSource,
  priceMinor: Number(r.price_minor), startedOn: r.started_on ? String(r.started_on).slice(0, 10) : null, cycle: Number(r.cycle) || 1,
  periodEnd: r.current_period_end, cancelAtPeriodEnd: !!r.cancel_at_period_end,
});

function admin(): SupabaseClient {
  const a = adminClient();
  if (!a) throw new BillingError("Pagos no configurados: falta SUPABASE_SERVICE_ROLE_KEY.", 503);
  return a;
}

/** El Modo deporte de quien mira (null si nunca lo activó). En el demo, el deporte de ?temporada= o Running. */
export const getMode = cache(async (v: Viewer): Promise<SportMode | null> => {
  if (v.demo) {
    const sport = (await demoState()).season ?? null;
    return sport ? { id: 0, sport, status: "activo", source: "stripe", priceMinor: MODE_PRICE_MINOR, startedOn: todayFor(v).iso, cycle: 1, periodEnd: new Date(Date.now() + 30 * 864e5).toISOString(), cancelAtPeriodEnd: false } : null;
  }
  const { data } = await (await createClient()).from("sport_modes").select(COLS).eq("user_id", v.id).maybeSingle();
  return data ? toMode(data as Row) : null;
});

/** ¿Puede tener el Modo deporte? Plan pagado vigente (no prueba). */
async function paidPlan(v: Viewer) {
  const ent = await getEntitlements(v);
  return ent.app && ent.plan !== "free" && !ent.trial;
}

/** Deja el programa del deporte activo desde `startedOn` y pausa cualquier otro programa activo. */
async function startProgram(db: SupabaseClient, userId: string, sport: SportId, startedOn: string, today: string) {
  const slug = modeSlug(sport);
  const at = new Date().toISOString();
  await db.from("user_programs").update({ status: "pausado", paused_on: today, updated_at: at }).eq("user_id", userId).eq("status", "activo").neq("slug", slug);
  const { error } = await db.from("user_programs").upsert(
    { user_id: userId, slug, status: "activo", started_on: startedOn, paused_on: null, paused_days: 0, completed_at: null, updated_at: at },
    { onConflict: "user_id,slug" },
  );
  if (error) throw new BillingError("No pudimos preparar tu rutina. Intenta de nuevo.", 500);
  // El cuestionario (season_intake) se guarda con permiso del contenido: queda como derecho de fuente 'plan', monto 0.
  await db.from("challenge_entitlements").upsert({ user_id: userId, challenge_slug: slug, source: "plan", reason: "Modo deporte" }, { onConflict: "user_id,challenge_slug", ignoreDuplicates: true });
}

export type ActivateResult = { ok: true; sport: SportId; charged: boolean } | { ok: false; error: string; status: number; code?: "sin_tarjeta" | "rechazada" | "confirmando" | "sin_plan" };

/**
 * Activa el Modo deporte o cambia de deporte.
 * - Regalo o Modo vivo: cambia de deporte sin cobrar (el ciclo empieza hoy).
 * - Sin Modo vivo: cobra el primer mes con la tarjeta guardada y lo activa por un mes.
 */
export async function activateMode(v: Viewer, sport: SportId, accepted: { version?: string; amountMinor?: number } | null, ipCountry: string | null): Promise<ActivateResult> {
  if (!SPORT_IDS.includes(sport)) return { ok: false, error: "Ese deporte no existe.", status: 400 };
  const today = todayFor(v).iso;
  if (v.demo) return { ok: true, sport, charged: false };
  if (!(await paidPlan(v))) return { ok: false, error: "El Modo deporte se suma a un plan activo. Activa tu plan primero.", status: 402, code: "sin_plan" };
  const db = admin();
  const { data: cur } = await db.from("sport_modes").select(COLS).eq("user_id", v.id).maybeSingle();
  const mode = cur ? toMode(cur as Row) : null;

  if (mode && modeLive(mode)) {
    const { error } = await db.from("sport_modes").update({ sport, started_on: today, cycle: 1, updated_at: new Date().toISOString() }).eq("id", mode.id);
    if (error) return { ok: false, error: "No pudimos cambiar tu deporte. Intenta de nuevo.", status: 500 };
    await startProgram(db, v.id, sport, today, today);
    log(mode.sport ? "cambió de deporte" : "eligió el deporte del regalo", { userId: v.id, sport, source: mode.source });
    return { ok: true, sport, charged: false };
  }

  // Cobro del primer mes: la autorización tiene que ser la del texto y el monto vigentes.
  if (!accepted || accepted.version !== MODE_CONSENT_VERSION || accepted.amountMinor !== MODE_PRICE_MINOR) {
    return { ok: false, error: "Para activarlo, acepta el cobro mensual que se muestra arriba del botón.", status: 400 };
  }
  if (!isStripeConfigured()) return { ok: false, error: "Los pagos no están disponibles por ahora.", status: 503 };
  const { data: card } = await db.from("payment_methods").select("provider,provider_customer_id,provider_payment_method_id,status").eq("user_id", v.id).maybeSingle();
  if (!card || card.provider !== "stripe" || card.status !== "active" || !card.provider_customer_id) {
    return { ok: false, error: "Necesitas una tarjeta guardada para sumar el Modo deporte. Actualízala en Mi plan.", status: 409, code: "sin_tarjeta" };
  }
  const order = modeFirstOrder(v.id, today);
  const r = await chargeSavedCard({
    customerId: card.provider_customer_id as string, paymentMethodId: card.provider_payment_method_id as string, amountMinor: MODE_PRICE_MINOR, order, userId: v.id,
    description: `Banana Burn: Modo ${SPORTS[sport].name}`, kind: "modo_deporte",
  });
  if (r.state === "declined") {
    log("primer cobro rechazado", { userId: v.id, sport, code: r.code });
    return { ok: false, error: FAIL_MESSAGE[failKind(r.code, r.description)], status: 402, code: "rechazada" };
  }
  if (r.state !== "approved" || r.amountMinor !== MODE_PRICE_MINOR) {
    log("primer cobro sin confirmar", { userId: v.id, sport, state: r.state });
    return { ok: false, error: "Estamos confirmando el cobro con tu banco. Revisa en unos minutos; no lo vuelvas a intentar.", status: 409, code: "confirmando" };
  }
  const now = new Date().toISOString();
  const row = {
    user_id: v.id, sport, status: "activo", source: "stripe", price_minor: MODE_PRICE_MINOR, started_on: today, cycle: 1,
    current_period_end: addMonth(now), cancel_at_period_end: false, renewal_attempts: 0, next_renewal_attempt_at: null, last_order: order, last_error: null,
    consent: { version: MODE_CONSENT_VERSION, text: modeConsentText(SPORTS[sport].name, usd2(MODE_PRICE_MINOR / 100)), amount_minor: MODE_PRICE_MINOR, accepted_at: now, ip_country: ipCountry, payment_intent: r.paymentIntentId },
    updated_at: now,
  };
  const { error } = await db.from("sport_modes").upsert(row, { onConflict: "user_id" });
  if (error) {
    // El cobro salió y la fila no: se registra para revisarlo a mano (no se vuelve a cobrar: la orden es la misma hoy).
    log("cobro aprobado sin poder guardar el modo", { userId: v.id, sport, pi: r.paymentIntentId, error: error.message });
    return { ok: false, error: "Tu pago salió, pero no pudimos activar el modo. Escríbenos a hola@bananaburn.app y lo activamos.", status: 500 };
  }
  await startProgram(db, v.id, sport, today, today);
  log("modo deporte activado", { userId: v.id, sport, pi: r.paymentIntentId });
  return { ok: true, sport, charged: true };
}

/** Empieza el ciclo siguiente (8 semanas nuevas desde hoy) cuando terminó el actual. */
export async function nextCycle(v: Viewer): Promise<{ ok: boolean; error?: string }> {
  if (v.demo) return { ok: true };
  const db = admin();
  const { data } = await db.from("sport_modes").select(COLS).eq("user_id", v.id).maybeSingle();
  const m = data ? toMode(data as Row) : null;
  if (!m || !modeLive(m) || !m.sport) return { ok: false, error: "Activa el Modo deporte para seguir." };
  const today = todayFor(v).iso;
  await db.from("sport_modes").update({ started_on: today, cycle: m.cycle + 1, updated_at: new Date().toISOString() }).eq("id", m.id);
  await startProgram(db, v.id, m.sport, today, today);
  log("empezó un ciclo nuevo", { userId: v.id, sport: m.sport, cycle: m.cycle + 1 });
  return { ok: true };
}

/** Cancela al fin del mes pagado (o deshace la cancelación). Un regalo no se cancela. */
export async function setModeCancel(v: Viewer, cancel: boolean): Promise<{ ok: boolean; error?: string }> {
  if (v.demo) return { ok: true };
  const db = admin();
  const { data } = await db.from("sport_modes").select(COLS).eq("user_id", v.id).maybeSingle();
  const m = data ? toMode(data as Row) : null;
  if (!m || m.source !== "stripe" || !modeLive(m)) return { ok: false, error: "No tienes un Modo deporte que cancelar." };
  await db.from("sport_modes").update({ cancel_at_period_end: cancel, updated_at: new Date().toISOString() }).eq("id", m.id);
  log(cancel ? "canceló al fin del mes" : "deshizo la cancelación", { userId: v.id });
  return { ok: true };
}

// ───────────── Renovación mensual (cron de cobros) ─────────────

export type ModeRenewalStats = { due: number; renewed: number; failed: number; canceled: number; pending: number; errors: number };

/** Termina el modo: estado cancelado y su programa pausado (la app vuelve a la rutina de siempre). */
async function endMode(db: SupabaseClient, r: Row, reason: string, today: string) {
  const at = new Date().toISOString();
  await db.from("sport_modes").update({ status: "cancelado", next_renewal_attempt_at: null, last_error: reason.slice(0, 300), updated_at: at }).eq("id", r.id);
  if (r.sport) await db.from("user_programs").update({ status: "pausado", paused_on: today, updated_at: at }).eq("user_id", r.user_id).eq("slug", modeSlug(r.sport as SportId)).eq("status", "activo");
  log("modo terminado", { userId: r.user_id, reason });
}

/**
 * Cobra los meses vencidos con la tarjeta guardada. Aprobado: un mes más. Rechazado: past_due y reintento al día siguiente
 * (3 intentos) y después se cancela. Sin respuesta clara: se deja para el próximo pase (la orden es la misma, no cobra dos veces).
 * Cancelado por la persona o sin plan pagado: termina sin cobrar.
 */
export async function sweepModeRenewals(now = new Date(), opts: { deadline?: number; limit?: number } = {}): Promise<ModeRenewalStats | null> {
  const db = adminClient();
  if (!db || !isStripeConfigured()) return null;
  const out: ModeRenewalStats = { due: 0, renewed: 0, failed: 0, canceled: 0, pending: 0, errors: 0 };
  const at = now.toISOString();
  const today = at.slice(0, 10);
  const { data, error } = await db.from("sport_modes").select(COLS).eq("source", "stripe").in("status", ["activo", "past_due"]).lte("current_period_end", at)
    .or(`next_renewal_attempt_at.is.null,next_renewal_attempt_at.lte.${at}`).order("current_period_end").limit(Math.min(opts.limit ?? 100, 500));
  if (error) { log("no se pudieron leer los modos por renovar", { error: error.message }); return out; }
  for (const r of (data as Row[] | null) ?? []) {
    if (opts.deadline && Date.now() > opts.deadline) break;
    out.due++;
    try {
      if (r.cancel_at_period_end) { await endMode(db, r, "cancelado por la persona", today); out.canceled++; continue; }
      const { data: subs } = await db.from("subscriptions").select("status,current_period_end").eq("user_id", r.user_id).in("status", ["active", "past_due"]);
      if (!(subs ?? []).length) { await endMode(db, r, "sin plan pagado", today); out.canceled++; continue; }
      const { data: card } = await db.from("payment_methods").select("provider,provider_customer_id,provider_payment_method_id,status").eq("user_id", r.user_id).maybeSingle();
      const attempt = r.renewal_attempts + 1;
      const order = modeOrder(r.id, r.current_period_end!, attempt);
      const res: ChargeOutcome = !card || card.provider !== "stripe" || card.status !== "active" || !card.provider_customer_id
        ? { state: "declined", code: "sin_tarjeta", description: "sin tarjeta guardada", paymentIntentId: null }
        : await chargeSavedCard({ customerId: card.provider_customer_id as string, paymentMethodId: card.provider_payment_method_id as string, amountMinor: r.price_minor, order, userId: r.user_id, description: `Banana Burn: Modo ${SPORTS[r.sport as SportId]?.name ?? "deporte"}`, kind: "modo_deporte" });
      if (res.state === "approved") {
        await db.from("sport_modes").update({ status: "activo", current_period_end: addMonth(r.current_period_end!), renewal_attempts: 0, next_renewal_attempt_at: null, last_order: order, last_error: null, updated_at: at }).eq("id", r.id);
        out.renewed++;
      } else if (res.state === "declined") {
        if (attempt >= MODE_MAX_ATTEMPTS) { await endMode(db, r, `rechazada: ${res.code}`, today); out.canceled++; }
        else {
          await db.from("sport_modes").update({ status: "past_due", renewal_attempts: attempt, next_renewal_attempt_at: new Date(now.getTime() + 864e5).toISOString(), last_order: order, last_error: `rechazada: ${res.code}`.slice(0, 300), updated_at: at }).eq("id", r.id);
          out.failed++;
        }
      } else {
        await db.from("sport_modes").update({ next_renewal_attempt_at: new Date(now.getTime() + 3 * 3600_000).toISOString(), last_error: `sin confirmar: ${res.error}`.slice(0, 300), updated_at: at }).eq("id", r.id);
        out.pending++;
      }
    } catch (e) {
      out.errors++;
      log("renovación del modo falló", { modeId: r.id, error: errInfo(e) });
    }
  }
  if (out.due) log("renovaciones del modo deporte", out);
  return out;
}
