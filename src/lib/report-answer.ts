// Reportar una respuesta generada (Coach Banana, comentario del entreno o foto de comida). Google Play pide poder hacerlo
// dentro de la app (docs/android/REVISION-GOOGLE.md). Llega al equipo como un caso de soporte: no necesita SQL. Puro y probado.
import { BODY_MAX, TITLE_MAX } from "./support";

export const ANSWER_REASONS = [
  ["ofensiva", "Ofensiva o inapropiada"], ["peligrosa", "Puede hacerle daño a alguien"], ["incorrecta", "Tiene información incorrecta"], ["otro", "Otro motivo"],
] as const;
export type AnswerReason = (typeof ANSWER_REASONS)[number][0];

export const ANSWER_SOURCES = { chat: "Coach", entreno: "Comentario del entreno", foto: "Foto de comida" } as const;
export type AnswerSource = keyof typeof ANSWER_SOURCES;

/** El caso que se crea. Siempre en español (lo lee el equipo) y dentro de los límites de soporte. */
export function answerTicket(source: AnswerSource, reason: AnswerReason, text: string): { category: "otro"; title: string; body: string } {
  const label = ANSWER_REASONS.find(([k]) => k === reason)?.[1] ?? "Otro motivo";
  const head = `Motivo: ${label}.\n\nRespuesta reportada:\n`;
  const clean = text.trim();
  const room = BODY_MAX - head.length;
  return {
    category: "otro",
    title: `Respuesta reportada (${ANSWER_SOURCES[source]}): ${label}`.slice(0, TITLE_MAX),
    body: head + (clean.length > room ? `${clean.slice(0, room - 1)}…` : clean),
  };
}
