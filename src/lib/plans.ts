// Planes y precios de Banana Burn (USD). Fuente única para landing, app y pagos.
import { coachPlanFeat } from "@/lib/coach-quota";
import { nfmt } from "@/lib/num";
export type PlanId = "entreno" | "completo";
export type Billing = "mes" | "anual";

/**
 * Qué incluye cada plan. Es la fuente única para precios, landing, app, muro de planes y llms.txt:
 * cada frase debe corresponder a algo que el plan da de verdad (la regla de acceso vive en entitlements.ts).
 * `excluded`: lo que el plan NO incluye, para mostrarlo tachado sin prometer de más.
 */
export const PLANS: { id: PlanId; name: string; tagline: string; nutrition: boolean; price: Record<Billing, number>; feats: string[]; excluded: string[] }[] = [
  {
    id: "entreno", name: "Entreno", tagline: "Tu entrenador personal en el celular", nutrition: false,
    price: { mes: 9.99, anual: 59.99 },
    feats: [
      "Rutina hecha a tu nivel, tiempo y equipo",
      "Reproductor con animaciones de técnica y biblioteca de ejercicios",
      "Progresión automática de cargas y entrenos exprés",
      coachPlanFeat("entreno"),
      "Progreso de peso, medidas, fuerza y fotos",
      "Registro de agua, pasos y sueño",
      "Comunidad y retos gratis",
      "Niveles, XP y rachas",
    ],
    excluded: ["Foto de tu comida con sus calorías", "Calorías y macros calculados para ti", "Registro de comidas, recetas y menú", "Banana Shield para GLP-1"],
  },
  {
    id: "completo", name: "Entreno + Nutrición", tagline: "Tu entreno, más la foto de tu comida con sus calorías", nutrition: true,
    price: { mes: 14.99, anual: 89.99 },
    feats: [
      "Todo lo de Entreno",
      "Foto de tu comida: sus calorías y macros en segundos",
      "Calorías y macros calculados para ti",
      "Registro de comidas con alimentos latinos, Mis recetas y Armar plato",
      "Recetas latinas y Menú flash con lo que te falta hoy",
      "Ajuste semanal según tu peso real",
      "Banana Shield para personas en GLP-1",
      coachPlanFeat("completo"),
    ],
    excluded: [],
  },
];

/** Los retos Premium nunca vienen dentro de un plan: se compran aparte. */
/** Plan anual (0048): cada año pagado incluye una temporada deportiva gratis. */
/** 19 dic 2026: el Modo deporte (antes Temporada 2) no viene en el plan: se suma a cualquier plan por un extra mensual. */
export const ANNUAL_SEASON_NOTE = "Suma el Modo deporte cuando quieras";
/** La misma idea con el precio, para correos y textos largos (el precio sale de modo-deporte.ts). */
export const MODE_LINE_ES = "Si haces deporte, puedes sumar el Modo deporte a tu plan cuando quieras";
export const MODE_LINE_EN = "If you play a sport, you can add Sport Mode to your plan whenever you like";
export const PREMIUM_RETOS_NOTE = "Los retos Premium se compran aparte con un pago único, en cualquier plan. Subir de nivel te da descuento en ellos.";

export const usd = (n: number) => `$${nfmt(n, 2, n % 1 ? 2 : 0)}`;
/** Ahorro del plan anual vs. pagar 12 meses. */
export const annualSavingPct = (p: (typeof PLANS)[number]) => Math.round((1 - p.price.anual / (p.price.mes * 12)) * 100);
export const perMonthAnnual = (p: (typeof PLANS)[number]) => Math.round((p.price.anual / 12) * 100) / 100;
/**
 * Cuánto se ahorra al año pagando anual (en dólares, al centavo). En la app se muestra esto en vez del "equivale a $5.00
 * al mes": ese número chocaba con el primer mes al 50 % ($4.99 / $7.49) y confundía (oct 2026).
 */
export const annualSaving = (p: (typeof PLANS)[number]) => Math.round((p.price.mes * 12 - p.price.anual) * 100) / 100;

/** Días de prueba gratis con todo incluido, contados desde la creación de la cuenta (profiles.created_at). */
export const TRIAL_DAYS = 7;

/**
 * Período de prueba del servicio (beta): hasta esta fecha todas las cuentas tienen acceso completo y gratis.
 * Desde aquí se aplican las reglas normales (prueba de 7 días desde el registro y luego plan de pago).
 * Medianoche del 1 de noviembre de 2026 en Costa Rica. Se puede mover con NEXT_PUBLIC_BETA_ENDS_AT (ISO).
 * La base de datos repite la fecha en public._has_app_access() (0021) y public._has_nutrition_access() (0022): si la cambias, cámbiala también allí.
 */
export const BETA_ENDS_AT = process.env.NEXT_PUBLIC_BETA_ENDS_AT || "2026-11-01T06:00:00.000Z";
export const betaLive = (now = new Date()) => now.getTime() < Date.parse(BETA_ENDS_AT);
/**
 * ¿Se movió la fecha de la beta con NEXT_PUBLIC_BETA_ENDS_AT? Es solo para pruebas locales: la base tiene la fecha fija en
 * public._beta_ends_at() (0025) y public._beta_grace_until() (0045), así que en producción la app y la base dirían cosas
 * distintas. instrumentation.ts avisa en los registros si está puesta en producción.
 */
export const BETA_DATE_OVERRIDDEN = Boolean(process.env.NEXT_PUBLIC_BETA_ENDS_AT);

/**
 * Lanzamiento (decisión del dueño, 24 oct 2026): las cuentas creadas durante la beta (antes de BETA_ENDS_AT) siguen gratis
 * 7 días más después del lanzamiento: hasta el final del 7 de noviembre en Costa Rica (2026-11-08T06:00Z). Ninguna cuenta
 * de la beta se cobra antes de esta fecha; quien dejó su tarjeta lista se cobra este día (con el 50 % del primer mes si
 * aplica). Las cuentas nuevas desde el lanzamiento tienen sus propios 7 días desde el registro, como siempre.
 * La base repite la fecha en public._beta_grace_until() (0045) = _beta_ends_at() + 7 días.
 */
export const BETA_GRACE_DAYS = 7;
export const betaGraceFor = (betaEndsAt: string) => new Date(Date.parse(betaEndsAt) + BETA_GRACE_DAYS * 864e5).toISOString();
export const BETA_GRACE_UNTIL = betaGraceFor(BETA_ENDS_AT);

/** ¿El plan incluye nutrición y Banana Shield? Solo `completo` (y el histórico `pro`). La prueba gratis se resuelve en entitlements.ts. */
export function hasNutrition(plan: string | null | undefined) {
  return plan === "completo" || plan === "pro";
}

/**
 * #363: el precio llevado a días, para el paso del pago ("Menos de $0.17 al día"). Redondea hacia arriba al centavo, así
 * nunca dice menos de lo que cuesta; si el día sale en centavos exactos, sin "menos de". Mes = 30 días; año = 365.
 */
export function perDayLine(amount: number, billing: Billing): string {
  const days = billing === "anual" ? 365 : 30;
  const cents = (amount * 100) / days;
  const up = Math.ceil(cents - 1e-9);
  const p = `$${(up / 100).toFixed(2)}`;
  return Math.abs(cents - up) < 1e-9 ? `${p} al día` : `Menos de ${p} al día`;
}
