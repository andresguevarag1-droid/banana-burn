// Fechas y pesos de Mi plan en el idioma y la unidad de la persona (#295).
import type { Locale, Units } from "./locale";
import { fmtWeight } from "./format";

/** "8 de noviembre" / "November 8". */
export const dayIn = (iso: string, locale: Locale, tz?: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long", timeZone: tz });
/** Con el año: "8 de noviembre de 2026" / "November 8, 2026". */
export const dateIn = (iso: string, locale: Locale, tz?: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: tz });
export const massText = (kg: number, units: Units, locale: Locale) => fmtWeight(kg, units, locale);
