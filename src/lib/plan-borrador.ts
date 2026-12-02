// #358: plan antes del correo. /empezar arma el plan sin cuenta y guarda las respuestas solo en este navegador
// (localStorage, nunca en la URL ni en el servidor). Al crear la cuenta, la bienvenida las toma, guarda el perfil y
// sigue directo al pago. Se borra en cuanto el perfil queda guardado, y vence sola a los 3 días.

export const DRAFT_KEY = "bb_plan_borrador";
export const DRAFT_TTL_MS = 3 * 86_400_000;
/** Adónde vuelve el registro desde /empezar: la bienvenida retoma el borrador. */
export const DRAFT_NEXT = "/bienvenida?borrador=1";

export type DraftDob = { d: number | null; m: number | null; y: number | null };
export type PlanDraft<O = Record<string, unknown>> = { v: 1; at: number; o: O; dob: DraftDob; units: "metric" | "imperial"; parq: boolean[]; medOk: boolean };

const isNum = (v: unknown) => typeof v === "number" && Number.isFinite(v);

/** Valida la forma (el servidor vuelve a validar cada dato al guardar el perfil). */
export function parseDraft<O = Record<string, unknown>>(raw: string | null, now = Date.now()): PlanDraft<O> | null {
  if (!raw || raw.length > 8000) return null;
  let d: unknown;
  try { d = JSON.parse(raw); } catch { return null; }
  if (!d || typeof d !== "object") return null;
  const x = d as Partial<PlanDraft>;
  if (x.v !== 1 || !isNum(x.at) || now - (x.at as number) > DRAFT_TTL_MS || (x.at as number) - now > 60_000) return null;
  const o = x.o as Record<string, unknown> | undefined;
  if (!o || typeof o !== "object" || typeof o.name !== "string" || !isNum(o.weight) || !isNum(o.goalWeight) || !isNum(o.heightCm) || typeof o.level !== "string" || typeof o.sex !== "string") return null;
  const dob = x.dob as DraftDob | undefined;
  if (!dob || !isNum(dob.d) || !isNum(dob.m) || !isNum(dob.y)) return null;
  const parq = Array.isArray(x.parq) && x.parq.length === 4 && x.parq.every((b) => typeof b === "boolean") ? x.parq : [false, false, false, false];
  return { v: 1, at: x.at as number, o: o as O, dob, units: x.units === "imperial" ? "imperial" : "metric", parq, medOk: x.medOk === true };
}

export function saveDraft(d: Omit<PlanDraft, "v" | "at">, now = Date.now()): boolean {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, at: now, ...d })); return true; } catch { return false; }
}

export function loadDraft<O = Record<string, unknown>>(now = Date.now()): PlanDraft<O> | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(DRAFT_KEY); } catch { return null; }
  const d = parseDraft<O>(raw, now);
  if (raw && !d) clearDraft();
  return d;
}

export function clearDraft(): void {
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* sin almacenamiento */ }
}
