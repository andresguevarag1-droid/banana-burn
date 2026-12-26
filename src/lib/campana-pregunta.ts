// 26 dic 2026: correo de Andrés "¿Qué te faltó para empezar?" a quien armó su plan y nunca pagó. Reglas puras
// (campana-pregunta.test.ts); la lectura y el envío están en campana-pregunta-server.ts y el botón en /admin/embudo/campana-pregunta.
//
// - Solo cuentas desde PAY_NOW_FROM (pago desde el día 1) con su plan guardado (onboarded): el correo dice "armaste tu plan".
// - Fuera: staff, testers, cortesías, socios (H2U), quien ya pagó o tiene un cobro en curso o tarjeta guardada, quien se dio
//   de baja, quien ya lo recibió y las cuentas de menos de 48 h (todavía reciben los dos correos automáticos de rescate).
import { PAY_NOW_FROM } from "./card-required";

export const QUESTION_KIND = "pregunta_sin_pagar" as const;
export const QUESTION_MIN_AGE_MS = 48 * 36e5;
export const QUESTION_BATCH = 50;

export type QuestionInput = {
  createdAt: string | null | undefined; onboarded: boolean; staff: boolean; tester: boolean; comp: boolean; partner: boolean; paid: boolean;
  chargeInFlight: boolean; card: boolean; emailReminders: boolean; alreadySent: boolean;
};

/** ¿Recibe el correo hoy? */
export function getsQuestion(i: QuestionInput, now = new Date(), from = PAY_NOW_FROM): boolean {
  const c = Date.parse(i.createdAt ?? "");
  if (!Number.isFinite(c) || c < Date.parse(from) || now.getTime() - c < QUESTION_MIN_AGE_MS) return false;
  return i.onboarded && i.emailReminders && !(i.staff || i.tester || i.comp || i.partner || i.paid || i.chargeInFlight || i.card || i.alreadySent);
}
