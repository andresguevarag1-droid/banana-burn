"use client";
// Últimos 7 días de XP en Niveles: tocas un día y ves cuánto ganaste y cuánto fue bono de racha (antes solo se leía).
import { useState } from "react";

const DOW = ["D", "L", "M", "M", "J", "V", "S"];
const DAY_NAME = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const n = (x: number) => x.toLocaleString("es-419");

export function XpWeek({ history }: { history: { day: string; xp: number; bonus: number }[] }) {
  const last = history.length - 1;
  const [sel, setSel] = useState(last);
  const maxDay = Math.max(1, ...history.map((d) => d.xp));
  const d = history[sel];
  const dow = d ? new Date(d.day + "T12:00:00").getDay() : 0;
  return (
    <>
      <ol className="mt-4 grid h-40 grid-cols-7 items-end gap-2" aria-label="XP por día">
        {history.map((h, i) => {
          const wd = new Date(h.day + "T12:00:00").getDay();
          const hh = h.xp ? Math.max(6, Math.round((h.xp / maxDay) * 100)) : 0;
          const bonusH = h.xp ? Math.round((h.bonus / h.xp) * 100) : 0;
          const isToday = i === last, on = i === sel;
          return (
            <li key={h.day} className="h-full">
              <button type="button" onClick={() => setSel(i)} aria-pressed={on} aria-label={`${DAY_NAME[wd]}: ${n(h.xp)} XP`}
                className={`pressable flex h-full w-full flex-col items-center justify-end gap-1 rounded-xl pb-1 ${on ? "bg-banana-soft/60" : ""}`}>
                <span className="text-[11px] font-bold tabular-nums text-ink">{h.xp ? n(h.xp) : ""}</span>
                <span className="relative flex w-full max-w-10 flex-col justify-end overflow-hidden rounded-lg bg-cream" style={{ height: `${hh}%`, minHeight: h.xp ? 6 : 4 }}>
                  <span className={`w-full ${isToday ? "bg-ember" : "bg-ink"}`} style={{ height: `${100 - bonusH}%` }} />
                  {bonusH > 0 && <span className="absolute inset-x-0 top-0 bg-banana" style={{ height: `${bonusH}%` }} />}
                </span>
                <span className={`text-[11px] font-bold ${on || isToday ? "text-ink" : "text-faint"}`}>{DOW[wd]}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {d && (
        <p className="mt-3 rounded-xl bg-cream px-3 py-2 text-sm text-body" aria-live="polite">
          <b className="text-ink">{sel === last ? "Hoy" : DAY_NAME[dow]}</b>: {d.xp ? <><b className="tabular-nums text-ink">{n(d.xp)} XP</b>{d.bonus ? <>, de ellos <span className="tabular-nums">{n(d.bonus)}</span> de bono de racha</> : ""}.</> : sel === last ? "todavía sin XP. Cualquier entreno o registro suma." : "sin actividad ese día."}
        </p>
      )}
    </>
  );
}
