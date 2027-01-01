// Textos de oferta compartidos: precios para mostrar, prueba gratis y tipografía de marcas.
// Precios: siempre en USD con punto decimal y dos decimales ($5.00, $7.50, $59.99),
// para que no convivan "$5" y "$59.99" en la misma pantalla. Los montos salen de plans.ts.
import { usd2 } from "./num";
import { ES } from "./i18n/es";
import type { T } from "./i18n/t";

export const money = usd2;

/** Días de prueba gratis con todo incluido. Desde el fin de la beta, contados desde que se guarda la tarjeta (trial.ts). */
export const TRIAL_DAYS = 7;

/** Fin de la prueba a partir de la fecha de creación de la cuenta (ISO). Null si la fecha no es válida. */
export function trialEnd(createdAt: string | null | undefined): Date | null {
  if (!createdAt) return null;
  const t = Date.parse(createdAt);
  return Number.isFinite(t) ? new Date(t + TRIAL_DAYS * 864e5) : null;
}

/** "GLP-1" con guion no separable (U+2011) para que nunca se parta en dos líneas. Solo para texto visible. */
export const GLP1 = "GLP‑1";
export const noBreakGlp1 = (s: string) => s.replaceAll("GLP-1", GLP1);

/* ───────────── Embudo de la prueba gratis ───────────── */

export type TrialNudge = { day: number; tone: "start" | "calm" | "warn" | "last"; title: string; body: string; cta: string };

/**
 * Aviso dentro de la app según el día de la prueba (día 1, días 5 y 6, día 7 tienen mensaje propio).
 * `daysLeft` viene de entitlements (redondeado hacia arriba, mínimo 1). Con `charge` (prueba con tarjeta guardada, desde el
 * fin de la beta) dice cuánto y cuándo se cobra, y que se puede cancelar sin costo hasta el día 7. Siempre honesto.
 */
export function trialNudge(daysLeft: number, trialDays = TRIAL_DAYS, charge?: { amount: number; canceled: boolean } | null, t: T = ES): TrialNudge {
  const left = Math.max(1, Math.min(trialDays, Math.round(daysLeft)));
  const day = trialDays - left + 1;
  if (charge?.canceled) return { day, tone: left === 1 ? "last" : "calm", title: left === 1 ? t("Hoy termina tu prueba gratis") : t("Te quedan {n} días de prueba", { n: left }), body: t("Cancelaste tu plan: no se te cobrará. Tu progreso queda guardado."), cta: t("Ver mi plan") };
  if (charge) {
    const price = money(charge.amount);
    if (left === 1) return { day, tone: "last", title: t("Hoy es tu día {n}: se cobra tu plan de {price}", { n: trialDays, price }), body: t("Si no quieres seguir, cancela antes del cobro desde Mi plan, sin costo."), cta: t("Ver mi plan") };
    if (day === 1) return { day, tone: "start", title: t("Tu prueba gratis de {n} días empezó", { n: trialDays }), body: t("Tienes todo incluido. Hoy no te cobramos. El día {n} se cobra tu plan, salvo que canceles antes.", { n: trialDays }), cta: t("Ver mi plan") };
    if (left <= 3) return { day, tone: "warn", title: t("En {n} días se cobra tu plan de {price}", { n: left, price }), body: t("Puedes cancelar sin costo hasta el día {n}.", { n: trialDays }), cta: t("Ver mi plan") };
    return { day, tone: "calm", title: t("Te quedan {n} días de prueba", { n: left }), body: t("Con todo incluido. El día {n} se cobra tu plan, salvo que canceles antes.", { n: trialDays }), cta: t("Ver mi plan") };
  }
  if (left === 1) return { day, tone: "last", title: t("Hoy termina tu prueba gratis"), body: t("Deja tu tarjeta lista hoy y tu primer mes cuesta 50 % menos. Tu progreso queda guardado."), cta: t("Elegir plan") };
  if (day === 1) return { day, tone: "start", title: t("Tu prueba gratis de {n} días empezó", { n: trialDays }), body: t("Tienes todo incluido. Haz tu primer entreno hoy."), cta: t("Ver planes") };
  if (left <= 3) return { day, tone: "warn", title: t("Te quedan {n} días de prueba", { n: left }), body: t("Deja tu tarjeta lista antes de que termine: tu primer mes cuesta 50 % menos y no pierdes tu racha."), cta: t("Elegir plan") };
  return { day, tone: "calm", title: t("Te quedan {n} días de prueba", { n: left }), body: t("Con todo incluido."), cta: t("Elegir plan") };
}

/** Uso de la prueba que se muestra en el muro de planes. */
export type TrialUsage = { workouts: number; firstKg: number | null; lastKg: number | null; meals: number; glp1: boolean };

/** Plan recomendado según lo que la persona usó: si registró comidas o usa GLP-1, el plan con nutrición. */
export function recommendPlan(u: Pick<TrialUsage, "meals" | "glp1">): "entreno" | "completo" {
  return u.meals > 0 || u.glp1 ? "completo" : "entreno";
}

const kgFmt = (n: number) => n.toLocaleString("es-419", { maximumFractionDigits: 1 });

/** "Llevas 5 entrenos y −1.2 kg". Solo cifras reales y solo si hay algo que contar. */
export function progressLine(u: Pick<TrialUsage, "workouts" | "firstKg" | "lastKg">, t: T = ES, mass: (kg: number) => string = (kg) => `${kgFmt(kg)} kg`): string | null {
  const parts: string[] = [];
  if (u.workouts > 0) parts.push(`${u.workouts} ${t(u.workouts === 1 ? "entreno" : "entrenos")}`);
  const delta = u.firstKg != null && u.lastKg != null ? Math.round((u.lastKg - u.firstKg) * 10) / 10 : 0;
  if (delta <= -0.1) parts.push(`−${mass(-delta)}`);
  if (!parts.length) return null;
  return t("Llevas {what}", { what: parts.join(t(" y ")) });
}
