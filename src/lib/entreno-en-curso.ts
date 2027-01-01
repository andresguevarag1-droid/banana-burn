// Entreno sin terminar (26 dic 2026): lo que ya hizo no se pierde aunque salga a WhatsApp, cierre la app, se quede sin
// batería o abra Banana Burn en otro navegador. Reglas puras, compartidas por el reproductor, Hoy, el servidor y el cron.
//
// Tres copias, de la más rápida a la más segura:
//   1. El teléfono (localStorage), en cada cambio.
//   2. La nube (workout_drafts, 0086), en cada serie y al salir.
//   3. El historial: si al otro día sigue sin terminar, se guarda con las series que sí hizo (rescate del teléfono o cron).
// Salir NUNCA termina un entreno: solo lo termina la persona, o el día siguiente.
import type { Finished } from "@/app/(app)/app/entreno/validate";
import { num, rirOf, type Row } from "@/components/workout/logic";

export const SESSION_PREFIX = "bb.session.v2.";
/** Sin tocarlo este tiempo y ya en otro día, se da por terminado con lo que hizo. */
export const IDLE_MS = 4 * 3600_000;
const VARIANTS = ["casa-primero", "donde-gym", "donde-casa", "donde-nada"];
const KEY = /^bb\.session\.v2\.(\d{4}-\d{2}-\d{2})\.(.{1,110})$/;

/** Lo que guarda el reproductor (ver Saved en workout/logic.ts) más lo necesario para mostrarlo o terminarlo fuera de él. */
export type DraftState = {
  rows: Row[][]; startedAt: string; choiceIds?: string[]; lastAt?: number;
  savedAt?: number; tpl?: string; title?: string; icon?: string; total?: number; url?: string;
};
export type Draft = { key: string; title: string; done: number; total: number; url: string; savedAt: number; state: DraftState };

export const keyDay = (key: string) => KEY.exec(key)?.[1] ?? null;
/** Plantilla de una sesión vieja que no la traía dentro: sale de la llave. */
export function keyTemplate(key: string): string | null {
  const t = KEY.exec(key)?.[2];
  if (!t) return null;
  const v = VARIANTS.find((x) => t.endsWith(`.${x}`));
  return v ? t.slice(0, -v.length - 1) : t;
}

const isState = (s: unknown): s is DraftState => {
  const x = s as Partial<DraftState> | null;
  return !!x && typeof x === "object" && Array.isArray(x.rows) && x.rows.length <= 30 && x.rows.every((r) => Array.isArray(r) && r.length <= 12 && r.every((v) => v && typeof v === "object"))
    && Number.isFinite(Date.parse(String(x.startedAt)));
};
export const doneCount = (s: DraftState) => s.rows.flat().filter((r) => r.done).length;
/** Última vez que hizo algo en ese entreno. */
export const lastTouch = (s: DraftState) => Math.max(Date.parse(s.startedAt), s.lastAt ?? 0, ...s.rows.flat().map((r) => (r.done && r.at ? r.at : 0)));

/** Solo rutas del reproductor, sin el parámetro del correo (para no contar otro clic). */
export function draftUrl(raw: unknown): string {
  if (typeof raw !== "string" || !/^\/app\/entreno(\?|$)/.test(raw) || raw.length > 300) return "/app/entreno";
  const [path, q] = raw.split("?");
  const p = new URLSearchParams(q ?? "");
  p.delete("e");
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

/** Un entreno sin terminar con al menos una serie hecha, o null. */
export function readDraft(key: string, raw: unknown): Draft | null {
  if (!keyDay(key) || !isState(raw)) return null;
  const done = doneCount(raw);
  if (!done) return null;
  return {
    key, done, total: Math.max(done, Math.round(Number(raw.total)) || raw.rows.flat().length), title: String(raw.title ?? "").slice(0, 60),
    url: draftUrl(raw.url), savedAt: Number(raw.savedAt) || lastTouch(raw), state: raw,
  };
}

/** El entreno para guardar en el historial: solo las series hechas, con la hora real de la última. */
export function finishedFrom(d: Pick<Draft, "key" | "state">, title?: string): Finished | null {
  const s = d.state, template = s.tpl ?? keyTemplate(d.key);
  if (!template || !s.choiceIds || s.choiceIds.length !== s.rows.length) return null;
  const exercises = s.rows.map((r, i) => ({ id: s.choiceIds![i], sets: r.filter((x) => x.done).map((x) => ({ kg: x.kg ? num(x.kg) : null, reps: num(x.reps), rir: rirOf(x) })) })).filter((e) => e.sets.length);
  if (!exercises.length) return null;
  return { template, startedAt: s.startedAt, finishedAt: new Date(lastTouch(s)).toISOString(), fun: null, total: s.total ?? s.rows.flat().length, title: s.title ?? title, icon: s.icon, exercises };
}

/** ¿Quedó de otro día y sin tocar? Entonces se guarda con lo hecho. El mismo día nunca: todavía puede volver. */
export const isStale = (d: Pick<Draft, "key" | "state">, today: string, now: number) => (keyDay(d.key) ?? today) < today && now - lastTouch(d.state) >= IDLE_MS;

/** De la copia del teléfono y la de la nube, la que tiene lo último. Si es el mismo entreno, la de más series. */
export function newest<T extends DraftState>(local: T | null, cloud: T | null): T | null {
  if (!local || !cloud) return local ?? cloud;
  const a = doneCount(local), b = doneCount(cloud);
  if (!a !== !b) return a ? local : cloud;
  if (local.startedAt === cloud.startedAt && a !== b && !local.savedAt) return a > b ? local : cloud;
  return (cloud.savedAt ?? 0) > (local.savedAt ?? lastTouch(local)) ? cloud : local;
}

/** Entrenos sin terminar guardados en este teléfono, el más reciente primero. */
export function localDrafts(s: Pick<Storage, "length" | "key" | "getItem">): Draft[] {
  const out: Draft[] = [];
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (!k?.startsWith(SESSION_PREFIX)) continue;
      try { const d = readDraft(k, JSON.parse(s.getItem(k) ?? "null")); if (d) out.push(d); } catch { /* sesión dañada: se ignora */ }
    }
  } catch { /* sin almacenamiento */ }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}
/** Hoy en la zona del teléfono (AAAA-MM-DD). */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
