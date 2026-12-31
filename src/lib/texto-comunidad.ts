// Filtro automático de texto de la comunidad (App Store 1.2): insultos graves, odio, amenazas y contenido sexual.
// Corre en el servidor antes de guardar. Es corto a propósito: deja pasar groserías sueltas ("qué mierda de día") y
// palabras del gym ("culo", "matarme en pierna"). Lo que se escape se reporta y lo revisa el equipo. Puro y con pruebas.

/** Palabras completas, ya normalizadas (sin tildes, en minúscula). */
const WORDS = new Set([
  "puta", "putas", "puto", "putos", "putita", "putitas", "hijueputa", "hijueputas", "hijoputa", "hijodeputa", "jueputa", "hdp", "malparido", "malparida", "malparidos", "malnacido", "malnacida",
  "maricon", "maricones", "maricona", "marica", "maricas", "playo", "playos", "sudaca", "sudacas", "mongolo", "mongola", "mongolico", "mongolica", "zorra", "zorras",
  "porno", "pornografia", "onlyfans", "nudes", "follar", "follarte", "mamamela", "chupamela",
  "suicidate", "proana", "promia", "thinspo",
  "nigger", "niggers", "nigga", "faggot", "faggots", "bitch", "whore", "cunt", "retard", "kys", "porn", "slut",
]);
/** Frases, sobre el texto normalizado y con un solo espacio. */
const PHRASES = [
  /\bhij[oa]s? de (la gran )?put/, /\b(negr|indi|gord|flac|judi|gay|lesbian|viej)\w* de mierda\b/, /\bretrasad[oa]s? mental/,
  /\bte (voy|vamos) a (matar|violar|golpear)\b/, /\b(ojala|deberias) (te mueras|morirte|matarte)\b/, /\bpro ana\b/,
  /\bfuck you\b/, /\bkill yourself\b/,
];
/** Raíces sin otro uso, para el usuario (donde no hay espacios: "soy.maricon99"). */
const ROOTS = /hijueput|hijodeput|malparid|maricon|sudaca|mongolic|porno|onlyfans|nigger|faggot/;

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

function normalize(raw: string): string {
  return raw.normalize("NFKD").replace(/[\u0300-\u036f\u200b-\u200d\ufeff]/g, "").toLowerCase()
    // "p.u.t.a" y "p u t a": cuatro o más letras sueltas seguidas se leen como una palabra.
    .replace(/(?<![\p{L}\p{N}])(?:\p{L}[\s.\-_*]){3,}\p{L}(?![\p{L}\p{N}])/gu, (m) => m.replace(/[\s.\-_*]/g, ""))
    // Números y signos por letras, solo dentro de palabras: "m4ric0n" sí, "100 kg" no.
    .replace(/[a-zñ0-9@$]+/g, (w) => (/[a-z]/.test(w) && !/^\d+[a-z]{1,4}$/.test(w) ? w.replace(/[013457@$]/g, (c) => LEET[c]) : w))
    .replace(/(\p{L})\1{2,}/gu, "$1")
    .replace(/[^a-zñ0-9]+/g, " ").trim();
}

/** ¿El texto trae insultos graves, odio, amenazas o contenido sexual? */
export function offensiveText(raw: unknown): boolean {
  const t = normalize(String(raw ?? ""));
  return !!t && (t.split(" ").some((w) => WORDS.has(w)) || PHRASES.some((p) => p.test(t)));
}
export function offensiveUsername(raw: unknown): boolean {
  const s = String(raw ?? "");
  return offensiveText(s) || offensiveText(s.replace(/[._]+/g, " ").replace(/\d+/g, " ")) || ROOTS.test(normalize(s).replace(/ /g, ""));
}

export const OFFENSIVE_MSG = "Tu texto tiene palabras que no permitimos en la comunidad. Cámbialo e intenta de nuevo.";
