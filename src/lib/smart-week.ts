// Semana inteligente (19 dic 2026): las sesiones de la semana se deslizan en orden según lo que la persona entrena de verdad.
// Lógica pura (sin servidor).
//
//   - Los días de entreno del calendario siguen siendo los mismos; lo que cambia es QUÉ sesión toca cada día.
//   - Cada día con entreno recibe la siguiente sesión pendiente de la semana. Si faltó el lunes, el martes le toca la del
//     lunes: nunca se pierde una sesión por un día malo.
//   - En un día de descanso puede adelantar la siguiente sesión. Entonces todas se corren un lugar y el último día de
//     entreno de la semana queda libre ("descanso ganado").
//   - 2 ene 2027: si a los días de entreno que quedan no les caben las sesiones pendientes, se abren días de descanso desde hoy, con
//     un día de por medio. Antes, quien llegaba al sábado sin entrenar (o se registraba en fin de semana) veía 7 días de descanso.
//   - Cuando ya hizo todas las sesiones de la semana, los días de entreno que quedan son descanso ganado.
//
// La semana empieza el lunes. dow: 0 = domingo, como Date.getDay().
import type { TemplateId } from "@/lib/engine";

export type Sched = Record<number, TemplateId | null>;
/** Un entreno guardado esta semana con una plantilla del motor (otras plantillas, como exprés o programas, no cuentan). */
export type DoneSession = { dow: number; tpl: string };

export type DayKind = "entreno" | "hecho" | "descanso" | "ganado";
export type SmartWeek = {
  /** Calendario de esta semana con la sesión que toca o tocó cada día (null = descanso). */
  sched: Sched;
  /** Qué es cada día: entreno pendiente, hecho, descanso del calendario o descanso ganado (ya cumplió). */
  kind: Record<number, DayKind>;
  /** Hoy toca una sesión que estaba pendiente de un día anterior. */
  catchUp: boolean;
  /** En un día de descanso (sin entreno hoy): la sesión que puede adelantar y el día que quedaría libre. */
  advance: { tpl: TemplateId; freedDow: number | null } | null;
  /** Sesiones hechas y totales de la semana (solo plantillas del calendario). */
  done: number;
  total: number;
};

/** Lunes = 0 … domingo = 6. */
export const monIdx = (dow: number) => (dow + 6) % 7;
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export function smartWeek(base: Sched, todayDow: number, doneThisWeek: DoneSession[]): SmartWeek {
  const t = monIdx(todayDow);
  const planned = ORDER.map((d) => base[d]).filter((x): x is TemplateId => !!x);
  // Lo hecho (hasta hoy incluido), quitado una vez cada uno del orden de la semana.
  const remaining = [...planned];
  const doneBy: Record<number, TemplateId | null> = {};
  let done = 0;
  for (const s of [...doneThisWeek].filter((s) => monIdx(s.dow) <= t).sort((a, b) => monIdx(a.dow) - monIdx(b.dow))) {
    const i = remaining.indexOf(s.tpl as TemplateId);
    if (i < 0) continue;
    remaining.splice(i, 1);
    done++;
    if (!doneBy[s.dow]) doneBy[s.dow] = s.tpl as TemplateId;
  }

  // Días extra: descansos de hoy en adelante, sin entreno el día anterior ni el siguiente, hasta que quepa lo pendiente.
  const open = new Set(ORDER.filter((d) => monIdx(d) >= t && base[d] && !doneBy[d]));
  const busy = (i: number) => ORDER.some((d) => monIdx(d) === i && (!!doneBy[d] || open.has(d)));
  const extra = new Set<number>();
  for (const d of ORDER) {
    const i = monIdx(d);
    if (open.size >= remaining.length) break;
    if (i < t || open.has(d) || doneBy[d] || busy(i - 1) || busy(i + 1)) continue;
    open.add(d); extra.add(d);
  }

  const sched: Sched = {};
  const kind: Record<number, DayKind> = {};
  const queue = [...remaining];
  let catchUp = false;
  for (const d of ORDER) {
    const i = monIdx(d);
    if (i < t) { // ya pasó: lo que hizo ese día, o descanso
      sched[d] = doneBy[d] ?? null;
      kind[d] = doneBy[d] ? "hecho" : "descanso";
    } else if (i === t && doneBy[d]) { // hoy ya entrenó
      sched[d] = doneBy[d]!;
      kind[d] = "hecho";
    } else if (base[d] || extra.has(d)) { // día de entreno de hoy en adelante: la siguiente pendiente
      const next = queue.shift() ?? null;
      sched[d] = next;
      kind[d] = next ? "entreno" : "ganado";
      if (i === t && next && next !== base[d]) catchUp = true;
    } else {
      sched[d] = null;
      kind[d] = "descanso";
    }
  }

  // Adelantar: solo hoy, en un día sin entreno y sin entrenar todavía, con una sesión pendiente.
  let advance: SmartWeek["advance"] = null;
  if (kind[todayDow] === "descanso" || kind[todayDow] === "ganado") {
    const nextTpl = remaining[0];
    if (nextTpl) {
      // El último día futuro con sesión asignada queda libre al correrse todo un lugar.
      const future = ORDER.filter((d) => monIdx(d) > t && kind[d] === "entreno");
      advance = { tpl: nextTpl, freedDow: future.length ? future[future.length - 1] : null };
    }
  }
  return { sched, kind, catchUp, advance, done, total: planned.length };
}

/** El calendario de la semana si se adelanta hoy la sesión: hoy entrena y todo se corre un lugar. Para mostrarlo antes. */
export function afterAdvance(base: Sched, todayDow: number, doneThisWeek: DoneSession[]): SmartWeek | null {
  const w = smartWeek(base, todayDow, doneThisWeek);
  if (!w.advance) return null;
  return smartWeek(base, todayDow, [...doneThisWeek, { dow: todayDow, tpl: w.advance.tpl }]);
}
