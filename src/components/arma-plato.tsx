"use client";
// La persona arma su último plato tocando alimentos: el total cambia al instante, sin cuenta y sin tomar ninguna foto.
import { useEffect, useState } from "react";
import { Camera, Check } from "@/components/icons";
import { PLATO_ITEMS, guardarPlato, leerPlato, platoTotal } from "@/lib/arma-plato";
import type { T } from "@/lib/i18n/t";

export function ArmaPlato({ t }: { t: T }) {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => { setIds(leerPlato()); }, []);
  const m = platoTotal(ids);
  const toggle = (id: string) => { const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]; setIds(next); guardarPlato(next); };
  return (
    <div data-arma-plato className="space-y-3">
      <div aria-live="polite" className="sticky top-2 z-10 rounded-3xl bg-ink p-4 text-white shadow-lg">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-white/70">{ids.length ? t("Tu plato, aproximado") : t("Toca lo que comiste")}</p>
            <p className="mt-1 text-4xl font-extrabold leading-none tracking-tight text-banana tabular-nums">{m.kcal} <span className="text-lg">kcal</span></p>
          </div>
          <p className="text-right text-xs font-bold leading-snug text-white/80 tabular-nums">{t("{n} g proteína", { n: m.protein })}<br />{t("{n} g carbos", { n: m.carbs })}<br />{t("{n} g grasa", { n: m.fat })}</p>
        </div>
      </div>
      <div role="group" aria-label={t("Alimentos de tu plato")} className="grid grid-cols-2 gap-2">
        {PLATO_ITEMS.map((x) => {
          const on = ids.includes(x.id);
          return (
            <button key={x.id} type="button" aria-pressed={on} data-cta="arma-plato" onClick={() => toggle(x.id)}
              className={`pressable flex min-h-16 items-center justify-between gap-2 rounded-2xl border-2 px-3 py-2 text-left transition-[background-color,border-color] duration-150 ${on ? "border-ink bg-banana" : "border-line bg-white"}`}>
              <span className="min-w-0"><span className="block text-sm font-bold leading-tight text-ink text-balance">{t(x.n)}</span><span className={`block text-xs tabular-nums ${on ? "text-ink" : "text-muted"}`}>{t(x.p)}</span></span>
              {on && <Check weight="bold" aria-hidden className="size-4 shrink-0 text-ink" />}
            </button>
          );
        })}
      </div>
      <p className="flex items-start gap-3 rounded-2xl bg-banana-soft p-3 text-sm font-semibold text-ink text-pretty"><Camera weight="duotone" aria-hidden className="mt-0.5 size-5 shrink-0 text-peel" /><span>{t("En la app no lo buscas: le tomas una foto a tu plato. Incluido en tus 7 días gratis; después sigue con Entreno + Nutrición.")}</span></p>
    </div>
  );
}
