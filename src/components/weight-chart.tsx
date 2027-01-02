"use client";
import { useLocale, useT, useUnits } from "@/lib/i18n/client";
import { fmtDate, fmtNumber, kgToLb, weightUnit } from "@/lib/i18n/format";
import { useState } from "react";
import { LineChart } from "./line-chart";
import { TrendDown, TrendUp } from "@/components/icons";
import { rich } from "@/lib/i18n/rich";
import type { Point } from "@/lib/progress";

const RANGES: [string, number][] = [["7 d", 7], ["30 d", 30], ["90 d", 90], ["Todo", 9999]];

export function WeightChart({ data, goal }: { data: Point[]; goal: number }) {
  const t = useT(), locale = useLocale(), units = useUnits(), unit = weightUnit(units);
  // Se guarda en kg; en la gráfica, en la unidad de la persona.
  const mass = (kg: number) => (units === "imperial" ? Math.round(kgToLb(kg) * 10) / 10 : kg);
  const [r, setR] = useState(30);
  const last = data.at(-1)?.d;
  const cut = last ? new Date(new Date(last + "T12:00:00").getTime() - r * 864e5).toISOString().slice(0, 10) : "";
  const pts = data.filter((p) => p.d >= cut);
  const delta = pts.length > 1 ? pts.at(-1)!.v - pts[0].v : 0;
  // Si el historial es más corto que el rango elegido, no decimos "en 30 días": decimos desde cuándo.
  const since = pts.length > 1 && (r > 900 || data[0].d >= cut) ? fmtDate(pts[0].d + "T12:00:00", locale) : null;
  const span = since ? t("desde el {d}", { d: since }) : t("en {n} días", { n: r });
  return (
    <div>
      {/* flex-wrap: en 360 px el cambio ("1.8 kg desde el 3 oct") partía en tres líneas junto a los rangos; ahora los
          rangos bajan a su propia línea si no caben. */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 mb-2">
        <p className={`flex items-center gap-1 whitespace-nowrap text-sm font-extrabold tabular-nums ${delta <= 0 ? "text-peel" : "text-ember-ink"}`}>{pts.length > 1 ? <>{delta <= 0 ? <TrendDown weight="bold" className="size-4" /> : <TrendUp weight="bold" className="size-4" />}<span className="sr-only">{delta <= 0 ? t("Bajaste") : t("Subiste")}</span>{`${fmtNumber(units === "imperial" ? kgToLb(Math.abs(delta)) : Math.abs(delta), locale)} ${unit} ${span}`}</> : " "}</p>
        <div className="ml-auto flex rounded-full bg-cream p-0.5">
          {RANGES.map(([l, n]) => <button key={l} onClick={() => setR(n)} className={`tap pressable h-8 px-3 whitespace-nowrap rounded-full text-xs font-bold ${r === n ? "bg-ink text-white" : "text-muted hover:text-ink"}`} aria-pressed={r === n}>{t(l)}</button>)}
        </div>
      </div>
      <LineChart data={units === "imperial" ? pts.map((p) => ({ d: p.d, v: mass(p.v) })) : pts} goal={mass(goal)} unit={unit} t={t} locale={locale} trend height={230} />
      <p className="mt-2 text-xs text-muted">{rich(t("La línea gruesa es tu {trend}: ignora el agua y la sal del día a día. Mírala a ella, no a la báscula."), { trend: <b className="text-ink">{t("tendencia")}</b> })}</p>
    </div>
  );
}
