import type { Technique } from "@/lib/engine/technique";
import { DEFAULT_LOCALE } from "@/lib/i18n/locale";
import { tr, type T } from "@/lib/i18n/t";

/** Lo que Coach Banana dice en voz alta, frase por frase: el ejercicio, los pasos, la clave, el error y su consejo. */
export function coachScript(name: string, x: Pick<Technique, "how" | "cues" | "err" | "mono">, t: T = tr(DEFAULT_LOCALE)): string[] {
  const line = (s: string) => s.replace(/<\/?b>/g, "").trim().replace(/[.:;]?$/, ".").replace(/([!?])\.$/, "$1");
  return [line(name), ...x.how.map(line),
    x.cues.length ? line(`${t("Clave:")} ${x.cues[0]}`) : "",
    x.err.length ? line(`${t("Evita:")} ${x.err[0][0].toLowerCase()}${x.err[0].slice(1)}`) : "",
    x.mono ? line(x.mono) : ""].filter(Boolean);
}
