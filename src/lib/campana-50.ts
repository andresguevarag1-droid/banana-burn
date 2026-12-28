// #332: campaña "vuelve a entrenar" para las cuentas creadas antes del pago desde el día 1 (PAY_NOW_FROM). 26 dic 2026: el
// $4.99 del primer mes ya vale para cualquier cuenta que nunca pagó, sin fecha límite: el correo no dice que vence.
// Reglas puras (campana-50.test.ts); la lectura y el envío están en campana-50-server.ts y el botón en /admin/campana-50.
//
// - Segmentos: "entrenaron" (al menos 1 entreno terminado) y "sin_entreno" (nunca terminó uno).
// - Fuera: staff, testers, cortesías o meses gratis vigentes (incluye condominios), quien ya pagó, quien tiene un cobro en
//   curso (programado, cobrando, pendiente), quien se dio de baja de los correos y quien ya recibió esta campaña.
// - La oferta dura OFFER_DAYS desde el envío: el primer cobro mensual va al 50 % (promoFor con offer en trial.ts).
import { PAY_NOW_FROM } from "./card-required";
import { DAY_MS } from "./trial";

export const CAMPAIGN = "campana_50_actuales" as const;
export const OFFER_DAYS = 14;
export const BATCH_SIZE = 50;

export type CampaignSegment = "entrenaron" | "sin_entreno";

/**
 * 27 dic 2026: quién empezó a dejar su tarjeta en la bienvenida (card_form_start) y no terminó. Del 23 al 29 de noviembre fueron
 * 17 de 25: el registro se hacía en una página aparte y nadie lo completó. Salen de primeros y con su propio correo.
 */
export type CampaignMail = CampaignSegment | "tarjeta";
export const mailFor = (t: { segment: CampaignSegment; card: boolean }): CampaignMail => (t.card ? "tarjeta" : t.segment);
const RANK: Record<CampaignMail, number> = { tarjeta: 0, entrenaron: 1, sin_entreno: 2 };
/** Primero quien quiso dejar su tarjeta, después quien ya entrenó y al final el resto. */
export const byPriority = (a: { segment: CampaignSegment; card: boolean }, b: { segment: CampaignSegment; card: boolean }) => RANK[mailFor(a)] - RANK[mailFor(b)];

export type CampaignInput = {
  createdAt: string | null | undefined;
  staff: boolean;
  tester: boolean;
  comp: boolean;
  paid: boolean;
  /** trial_charges en curso: scheduled, charging, pending, unknown o retry_scheduled. */
  chargeInFlight: boolean;
  emailReminders: boolean;
  alreadySent: boolean;
  workouts: number;
};

/** Segmento de la cuenta, o null si no recibe la campaña. */
export function campaignSegment(i: CampaignInput, before = PAY_NOW_FROM): CampaignSegment | null {
  const c = Date.parse(i.createdAt ?? "");
  if (!Number.isFinite(c) || c >= Date.parse(before)) return null;
  if (i.staff || i.tester || i.comp || i.paid || i.chargeInFlight || !i.emailReminders || i.alreadySent) return null;
  return i.workouts > 0 ? "entrenaron" : "sin_entreno";
}

export const offerExpiry = (sentAt: Date) => new Date(sentAt.getTime() + OFFER_DAYS * DAY_MS).toISOString();

/** ¿La oferta sigue vigente? */
export const offerActive = (row: { expires_at: string } | null | undefined, now = new Date()) =>
  Boolean(row) && Date.parse(row!.expires_at) > now.getTime();

export const CHARGE_IN_FLIGHT = ["scheduled", "charging", "pending", "unknown", "retry_scheduled"] as const;
