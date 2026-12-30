// Alianzas (socios) con prueba gratis y tarjeta guardada. Reglas puras y testeadas (socios.test.ts); el servidor las aplica
// en stripe-billing.ts (startStripeTrial / confirmStripeTrial) y la tabla vive en 0082_socios.sql.
//
// H2U (dic 2026, decisión del dueño): cada vez que H2U vende una botella en Costa Rica, H2U le manda al cliente por WhatsApp,
// desde su propio número, el enlace bananaburn.app/h2u. Ese enlace deja la cookie del socio y abre el cuestionario.
//   - 7 días gratis con todo incluido. La tarjeta se GUARDA con Stripe (SetupIntent), hoy no se cobra nada.
//   - El día 8 se cobra el primer mes con 50 % ($4.99 en Entreno) y luego el precio normal cada mes, hasta que cancele.
//   - Aviso 2 días antes del cobro. Cancelar antes del día 8 desde Mi plan: no se cobra nada.
//   - Un solo enlace para todos (sin códigos). Para que no se repita: una prueba por cuenta, solo cuentas que nunca tuvieron un
//     plan, y una prueba por tarjeta (huella de la tarjeta en Stripe, índice único en la base).
//   - Sin comisión: es un intercambio de valor. H2U no recibe datos de Banana Burn ni Banana Burn datos de H2U.

import { webTrialNow } from "./card-required";

export type SocioId = "h2u" | "web";

export type Socio = {
  id: SocioId;
  /** Nombre que se muestra ("Tu regalo de H2U"). */
  name: string;
  trialDays: number;
  /** utm_campaign del enlace (el panel lo cuenta aparte). */
  campaign: string;
  /** Hasta cuándo vale el enlace (null: sin fecha). */
  until: string | null;
  /** true: es un regalo de otra marca y se dice. La prueba propia de la web no. */
  gift: boolean;
};

export const SOCIOS: Record<SocioId, Socio> = {
  h2u: { id: "h2u", name: "H2U", trialDays: 7, campaign: "h2u_7dias", until: null, gift: true },
  // 30 dic 2026: los 7 días gratis de cualquier cuenta nueva (sin enlace de socio).
  web: { id: "web", name: "Banana Burn", trialDays: 7, campaign: "web_7dias", until: null, gift: false },
};

/** Cookie que deja el enlace del socio (dura lo que tarda alguien en abrir el WhatsApp y registrarse). */
export const SOCIO_COOKIE = "bb_socio";
export const SOCIO_COOKIE_DAYS = 30;

const DAY_MS = 864e5;

/** Socio vigente de un valor (cookie o ?socio=). Desconocido o vencido: null. */
export function socioOf(raw: string | null | undefined, now = new Date()): Socio | null {
  const id = (raw ?? "").trim().toLowerCase();
  const s = (SOCIOS as Record<string, Socio | undefined>)[id];
  if (!s) return null;
  if (s.until && Date.parse(s.until) <= now.getTime()) return null;
  return s;
}

/** La prueba que le toca a quien se registra: la del socio que lo mandó o, desde el 30 dic 2026, la de la web. */
export const trialSocio = (raw: string | null | undefined, now = new Date()): Socio | null => socioOf(raw, now) ?? (webTrialNow(now) ? SOCIOS.web : null);

/** A dónde manda el enlace del socio: el cuestionario, con su utm para el panel y la promesa del primer paso. */
export const socioLanding = (s: Socio) => `/empezar?utm_source=${s.id}&utm_medium=whatsapp&utm_campaign=${s.campaign}`;

/** Fin de la prueba del socio desde que guarda la tarjeta. El cobro es ese momento (el día 8 si empieza el día 1). */
export const socioTrialEnd = (s: Socio, from: Date) => new Date(from.getTime() + s.trialDays * DAY_MS);

/** Estados de una suscripción que cuentan como "ya tuvo un plan" (una pendiente que nunca se pagó no cuenta). */
const HAD_PLAN = new Set(["active", "trialing", "past_due", "canceled", "expired"]);

export type TrialBlock = "sin_socio" | "ya_tuvo_plan" | "ya_uso_prueba";

/**
 * ¿Esta cuenta puede empezar la prueba del socio? Solo cuentas que nunca tuvieron un plan ni una prueba de socio.
 * La tarjeta repetida se revisa después, cuando Stripe devuelve su huella.
 */
export function trialBlockFor(i: { socio: Socio | null; subs: { status: string }[]; hadSocioTrial: boolean }): TrialBlock | null {
  if (!i.socio) return "sin_socio";
  if (i.hadSocioTrial) return "ya_uso_prueba";
  if (i.subs.some((s) => HAD_PLAN.has(s.status))) return "ya_tuvo_plan";
  return null;
}

/** Mensaje para quien no puede usar la prueba (se le ofrece el pago normal de hoy). */
export const TRIAL_BLOCK_MESSAGE: Record<TrialBlock | "tarjeta_usada", string> = {
  sin_socio: "Este beneficio se activa desde el enlace que te llegó por WhatsApp.",
  ya_tuvo_plan: "Los días gratis son para cuentas nuevas. Puedes seguir con tu plan desde Mi plan.",
  ya_uso_prueba: "Esta cuenta ya usó sus días gratis.",
  tarjeta_usada: "Esta tarjeta ya se usó para unos días gratis. Usa otra tarjeta o empieza hoy con tu primer mes.",
};

/** El mensaje que H2U manda por WhatsApp a cada cliente (texto plano, sin emojis raros para que se vea bien en todos los teléfonos). */
export function whatsappMessage(s: Socio, origin = "https://bananaburn.app"): string {
  return [
    `¡Gracias por tu compra en ${s.name}!`,
    "",
    `Te regalamos ${s.trialDays} días gratis de Banana Burn: te guía en cada entreno, en el gym o en casa, y calcula las calorías de tu plato con una foto.`,
    "",
    `Actívalo aquí: ${origin}/${s.id}`,
    "",
    `Hoy no se cobra nada. Si te gusta, el día ${s.trialDays + 1} se cobra tu primer mes: Entreno a $4.99 y luego $9.99 al mes, o Entreno + Nutrición, que incluye la foto, a $7.49 y luego $14.99 al mes. Si no, cancelas antes desde la app, sin costo.`,
  ].join("\n");
}
