// Modo deporte (19 dic 2026): Running, Raquetas, Cross Training o Quema como extra mensual del plan, sin fechas.
// Módulo PURO (sin base ni servidor). La rutina gira alrededor del deporte en ciclos de 8 semanas que empiezan el día que
// la persona lo activa; al terminar un ciclo empieza el siguiente cuando ella quiera. El contenido es el de la Temporada 2.
//
// Cobro: US$2.99 al mes con la tarjeta que ya guardó para su plan (Stripe, off_session). Se renueva cada mes; si el banco
// rechaza, 3 intentos en días seguidos y después se cancela. Cancela cuando quiera: sigue hasta el fin del mes pagado.
// Quienes ya pagaban el plan antes del cambio lo tienen de regalo (source 'regalo', sin cobro).
import { SEASON_WEEKS, SPORTS, daysBetweenIso, makeSeason, seasonSlug, type SeasonInfo, type SportId } from "./seasons";

export const MODE_PRICE_MINOR = 299;
/** "US$2.99", para los textos. */
export const MODE_PRICE_LABEL = `US$${(MODE_PRICE_MINOR / 100).toFixed(2)}`;
/** Versión del texto de la autorización del cobro (se guarda con cada activación). */
export const MODE_CONSENT_VERSION = "modo-deporte-2026-12-19";
/** Intentos de cobro de la renovación antes de cancelar (uno por día). */
export const MODE_MAX_ATTEMPTS = 3;

/** El programa que usa cada deporte: el contenido de la Temporada 2. */
export const modeSlug = (sport: SportId) => seasonSlug(sport, 2);
export const isModeSlug = (slug: string | null | undefined) => !!slug && /^temporada-(running|raquetas|cross|quema)-2$/.test(slug);

export type ModeStatus = "activo" | "past_due" | "cancelado";
export type ModeSource = "stripe" | "regalo";
export type SportMode = {
  id: number;
  sport: SportId | null;
  status: ModeStatus;
  source: ModeSource;
  priceMinor: number;
  /** Inicio del ciclo actual (fecha de Costa Rica). */
  startedOn: string | null;
  cycle: number;
  /** Fin del mes pagado (ISO). null en un regalo. */
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
};

/** ¿Tiene el Modo deporte vigente? Regalo activo, o mes pagado que todavía no vence (con reintento en curso cuenta). */
export function modeLive(m: Pick<SportMode, "status" | "source" | "periodEnd"> | null | undefined, now = Date.now()): boolean {
  if (!m || m.status === "cancelado") return false;
  if (m.source === "regalo") return true;
  if (m.status === "past_due") return true;
  return !!m.periodEnd && Date.parse(m.periodEnd) > now;
}

/** La "temporada" de la persona: el contenido de la T2 con sus propias fechas (empieza el día que empezó su ciclo). */
export function modeSeason(sport: SportId, startedOn: string, cycle = 1): SeasonInfo {
  const s = makeSeason(sport, 2, startedOn, { included: true });
  return { ...s, title: cycle > 1 ? `${SPORTS[sport].mode}: ciclo ${cycle}` : SPORTS[sport].mode };
}

/** Semana del ciclo (1 a 8; 9 cuando terminó) y si ya terminó. */
export function modeWeek(startedOn: string, today: string): { week: number; ended: boolean } {
  const d = Math.max(0, daysBetweenIso(startedOn, today));
  const week = Math.floor(d / 7) + 1;
  return { week: Math.min(SEASON_WEEKS + 1, week), ended: week > SEASON_WEEKS };
}

/** Fin del mes siguiente a `fromIso` (mismo día del mes; si no existe, el último día). */
export function addMonth(fromIso: string): string {
  const d = new Date(fromIso);
  const day = d.getUTCDate();
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next.toISOString();
}

/** Orden del cobro: estable por modo, fecha y intento (repetirla en Stripe devuelve el mismo cobro). */
export function modeOrder(modeId: number, dueIso: string, attempt: number): string {
  return `bbm-${modeId}-${dueIso.slice(0, 10).replace(/-/g, "")}-${attempt}`;
}
/** Orden del primer cobro (antes de tener fila): estable por persona y día. */
export function modeFirstOrder(userId: string, todayIso: string): string {
  return `bbm-${userId.replace(/[^0-9a-z]/gi, "").slice(0, 20)}-${todayIso.replace(/-/g, "")}-0`;
}

/** Texto de la autorización del cobro recurrente (el mismo en la pantalla y en lo que se guarda). */
export function modeConsentText(sportName: string, priceLabel: string): string {
  return `Al activar autorizas a Atlas Solutions CR LLC a cobrar hoy ${priceLabel} (dólares) a tu tarjeta guardada por el Modo ${sportName}, y luego ${priceLabel} cada mes, además de tu plan, hasta que lo canceles. Cancelas cuando quieras desde Temporadas o Mi plan y sigue activo hasta el fin del mes pagado.`;
}
