// Idioma y unidades de Correr. Los datos siempre se guardan en metros y en segundos por km; aquí solo se muestran en
// millas a quien usa unidades imperiales. El plan, los consejos y los avisos se arman en español y en km
// (run-plan.ts, run-fitness.ts): `text` los reconoce y los dice en el idioma y la unidad de la persona. En español y
// en km todo sale exactamente como se escribió. PURO y probado en correr-en.test.ts.
import { fmtPace, type Split } from "@/lib/runs";
import { ES } from "./es";
import { DEFAULT_LOCALE, type Locale, type Units } from "./locale";
import { monthNames } from "./names";
import { hasTranslation, tr, type T, type Vars } from "./t";

export const M_PER_MI = 1609.344;
const KM_PER_MI = M_PER_MI / 1000;
const round1 = (x: number) => Math.round(x * 10) / 10;
const ES_MONTHS = monthNames(DEFAULT_LOCALE);
const ES_DAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const EN_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/**
 * Frases del plan con números. `{km}` y `{km2}` son distancias y cambian a millas; `{rep}` es una repetición, que se corre
 * por su distancia ("3 x 2 km") y solo agrega las millas al lado; lo demás va tal cual (o traducido, si es una frase).
 */
export const RUN_TEMPLATES = [
  "{n} cuestas de 45 s, bajando al trote",
  "{n} min: los últimos {m} a ritmo tempo",
  "{n} min a ritmo tempo",
  "{n} x 1 km a ritmo tempo, con 1 min de trote",
  "{n} x {m} m a ritmo de series, con {r} s de trote",
  "{n} x {rep} km a ritmo de carrera",
  "{n} km a ritmo de carrera con 2 min de trote",
  "{km} km a ritmo de maratón",
  "{km} km a ritmo fácil. Si te sientes bien, los últimos {km2} km a ritmo de maratón",
  "{km} km a ritmo fácil",
  "{km} km suaves y 4 a 6 rectas de 20 s al final",
  "{km} km suaves y 4 a 6 rectas de 20 s",
  "{km} km suaves",
  "{km} km. A disfrutar",
  "{label} {i} de {total}",
  "{rep} km a ritmo de carrera",
  "Km {i}",
  "Tu carrera larga quedó pendiente: la pasamos al {day}.",
  "Llevas {km} km en 7 días y el plan pedía {km2}. Tomamos los próximos días con calma para que no te lesiones.",
  "Con tu plan, un tiempo cercano a {a} es una buena referencia. Lo importante es llegar bien y disfrutarla.",
  "Tu meta está a tu alcance hoy. Con el plan podrías apuntar a algo cerca de {a}.",
  "Tu meta es ambiciosa para el tiempo que queda. Es posible si todo sale bien; una meta segura sería {a}.",
  "Con 1 semana es difícil llegar a {a} sin arriesgar una lesión. Te sugerimos apuntar entre {b} y {c}, y guardar tu meta para la siguiente carrera.",
  "Con {n} semanas es difícil llegar a {a} sin arriesgar una lesión. Te sugerimos apuntar entre {b} y {c}, y guardar tu meta para la siguiente carrera.",
] as const;
/** Las que en millas se dicen con otras palabras. */
const IN_MILES: Record<string, string> = {
  "Km {i}": "Milla {i}",
  "Escribe los km de tu trail (entre 5 y 120).": "Escribe las millas de tu trail (entre 3 y 74).",
  "Los km iniciales van de 0 a 3000.": "Las millas iniciales van de 0 a 1,864.",
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PATTERNS = RUN_TEMPLATES.map((es) => ({
  es, names: [...es.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
  re: new RegExp(`^${es.split(/(\{\w+\})/).map((p) => (/^\{(label|day)\}$/.test(p) ? "(.+)" : /^\{[abc]\}$/.test(p) ? "([\\d:]+)" : /^\{\w+\}$/.test(p) ? "([\\d.]+)" : esc(p))).join("")}$`),
}));

export type RunLang = {
  t: T; locale: Locale; units: Units;
  miles: boolean;
  /** "km" o "mi". */
  unit: string;
  /** Metros de una unidad: cada cuánto se avisa y se mide un parcial. */
  unitM: number;
  /** Una distancia en metros, sin unidad: "5.00" o "3.11". */
  dist: (m: number, decimals?: number) => string;
  /** Un número de km ya redondeado, en la unidad de la persona. */
  num: (km: number) => number;
  /** Ritmo guardado en segundos por km: "5:42" o "9:10" por milla. */
  pace: (sKm: number | null) => string;
  /** El mismo ritmo en segundos por unidad. */
  paceS: (sKm: number) => number;
  /** La frase que toca: en km o en millas, ya traducida. */
  u: (km: string, mi: string, vars?: Vars) => string;
  /** Frase del plan, del servidor o de una lista: traducida y en la unidad de la persona. */
  text: (es: string) => string;
  /** "12 de noviembre" / "November 12". */
  date: (iso: string) => string;
  /** Día de la semana, 0 = lunes: "martes" / "Tuesday". */
  day: (dow: number) => string;
  /** Parciales de 1 km, en la unidad de la persona. */
  splits: (s: Split[]) => Split[];
};

/**
 * Parciales por milla a partir de los guardados, que son de 1 km: dentro de cada km se toma el ritmo de ese km. Así las
 * millas suman el mismo tiempo que los km. El último, si queda, va con su fracción.
 */
export function mileSplits(splits: Split[]): Split[] {
  const pts: [number, number][] = [[0, 0]];
  for (const s of splits) pts.push([s.km, pts[pts.length - 1][1] + s.seconds]);
  const [total, totalS] = pts[pts.length - 1];
  const at = (km: number) => {
    const i = Math.max(1, pts.findIndex(([d]) => d >= km - 1e-9));
    const [d0, t0] = pts[i - 1], [d1, t1] = pts[i];
    return t0 + ((km - d0) / (d1 - d0)) * (t1 - t0);
  };
  const out: Split[] = [];
  let last = 0;
  for (let k = 1; k * KM_PER_MI <= total + 1e-9; k++) { const s = Math.round(at(k * KM_PER_MI)); out.push({ km: k, seconds: s - last }); last = s; }
  const mi = total / KM_PER_MI, rest = mi - out.length;
  if (splits.length && rest * M_PER_MI >= 100) out.push({ km: Math.round(mi * 100) / 100, seconds: totalS - last });
  return out;
}

export function runLang(locale: Locale, units: Units): RunLang {
  const t = locale === DEFAULT_LOCALE ? ES : tr(locale), miles = units === "imperial", unit = miles ? "mi" : "km";
  const num = (km: number) => (miles ? round1(km / KM_PER_MI) : km);
  const paceS = (s: number) => (miles ? Math.round(s * KM_PER_MI) : s);
  // Palabras de Correr que en otra parte de la app quieren decir otra cosa ("Series" aquí son intervalos).
  const word = (es: string) => (hasTranslation(locale, `correr: ${es}`) && locale !== DEFAULT_LOCALE ? t(`correr: ${es}`) : t(es));
  const text = (src: string): string => {
    if (!miles && locale === DEFAULT_LOCALE) return src;
    const es = (miles && IN_MILES[src]) || src;
    const day = ES_DAYS.indexOf(es);
    if (day >= 0) return locale === DEFAULT_LOCALE ? es : EN_DAYS[day];
    for (const p of PATTERNS) {
      const m = p.re.exec(es);
      if (!m) continue;
      const v = Object.fromEntries(p.names.map((k, i) => [k, m[i + 1]]));
      return t((miles && IN_MILES[p.es]) || p.es)
        .replace(/\{(km\d?)\} km/g, (_, k: string) => `{${k}} ${unit}`)
        .replace(/\{rep\} km/, miles ? "{rep} km ({repMi} mi)" : "{rep} km")
        .replace(/\{(\w+)\}/g, (_, k: string) => (k === "repMi" ? String(num(Number(v.rep))) : /^km/.test(k) ? String(num(Number(v[k]))) : k === "label" || k === "day" ? text(v[k]) : v[k]));
    }
    return word(es);
  };
  return {
    t, locale, units, miles, unit, unitM: miles ? M_PER_MI : 1000, num, paceS, text,
    dist: (m, d = 2) => (m / (miles ? M_PER_MI : 1000)).toFixed(d),
    pace: (s) => fmtPace(s == null ? null : paceS(s)),
    u: (km, mi, vars) => t(miles ? mi : km, vars),
    date: (iso) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(iso.slice(0, 10) + "T12:00:00Z")),
    day: (dow) => (locale === DEFAULT_LOCALE ? ES_DAYS : EN_DAYS)[dow],
    splits: (s) => (miles ? mileSplits(s) : s),
  };
}
/** Español y km: lo de siempre. */
export const RUN_ES: RunLang = runLang(DEFAULT_LOCALE, "metric");

/** Mes por su nombre en español ("enero" / "January"). */
export const monthIn = (es: string, locale: Locale) => monthNames(locale)[ES_MONTHS.indexOf(es)] ?? es;
