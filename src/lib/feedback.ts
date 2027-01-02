import type { T } from "@/lib/i18n/t";
import { ES } from "@/lib/i18n/es";

export type Body = { title?: string; done?: number; total?: number; prs?: string[]; volume?: number; mins?: number; fun?: number; easy?: number; streak?: number };

/** Feedback breve del coach al terminar un entreno (IA si hay llave; si no, reglas). */
export function ruleFeedback(b: Body, coachName = "Coach Banana", t: T = ES) {
  const parts: string[] = [];
  if (b.prs?.length) parts.push(t("Récord en {list}. Eso es fuerza nueva, no suerte.", { list: b.prs.join(t(" y ")) }));
  else if ((b.done ?? 0) >= (b.total ?? 1)) parts.push(t("Completaste todas las series. Así se construye el cuerpo que buscas."));
  else parts.push(t("Hiciste {a} de {b} series. Un entreno incompleto vale mil veces más que uno que no se hizo.", { a: String(b.done), b: String(b.total) }));
  if ((b.easy ?? 0) >= 2) parts.push(t("Marcaste varias series como muy fáciles: la próxima vez {coach} te sube la exigencia.", { coach: coachName }));
  if ((b.fun ?? 3) <= 2) parts.push(t("Si se sintió aburrido, prueba un reto o cambia un ejercicio con el botón Cambiar la próxima vez."));
  parts.push((b.streak ?? 0) >= 3 ? t("Racha de {n} días. Mañana la seguimos.", { n: b.streak! }) : t("Ahora: una comida con proteína en la próxima hora y a dormir 7-9 h."));
  return parts.join(" ");
}

