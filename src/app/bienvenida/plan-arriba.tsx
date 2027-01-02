"use client";
// 1 ene 2027: lo que la persona ya armó, arriba de la tarjeta. Antes su meta y su entreno quedaban debajo del botón, y el cobro
// salía 3 veces antes de ellos. Un toque en un ejercicio lo pone en movimiento en su mismo lugar: nada se mueve ni se baja.
import { useState } from "react";
import { ExerciseMotion, ExerciseStill } from "@/components/exercise-motion";
import { firstWorkoutOf } from "@/components/pagos/first-workout-card";
import { Barbell, ForkKnife, Target } from "@/components/icons";
import { TECH } from "@/lib/engine/technique";
import type { TrainSettings } from "@/lib/train-settings";
import { useT } from "@/lib/i18n/client";
import type { ReadyItem } from "./plan-ready";

const ICONS = { barbell: Barbell, target: Target, food: ForkKnife } as const;

export function PlanArriba({ items, settings }: { items: ReadyItem[]; settings: TrainSettings }) {
  const t = useT();
  const list = firstWorkoutOf(settings)?.exercises.slice(0, 3) ?? [];
  const [on, setOn] = useState<string | null>(list[0]?.id ?? null);
  return (
    <section data-plan-arriba aria-label={t("Tu plan")} className="rounded-2xl bg-ink p-3.5 text-white">
      <ul className="space-y-1">
        {items.map(({ icon, title }) => { const Icon = ICONS[icon]; return <li key={title} className="flex items-center gap-2 text-sm font-extrabold tabular-nums"><Icon weight="duotone" aria-hidden className="size-4.5 shrink-0 text-banana" /><span className="text-pretty">{title}</span></li>; })}
      </ul>
      {list.length > 0 && <>
        <p className="mt-2.5 text-xs font-semibold text-white/80">{t("Esto entrenas hoy. Toca un ejercicio para verlo.")}</p>
        <ul className="mt-1.5 grid grid-cols-3 gap-2">
          {list.map((e) => (
            <li key={e.id} className="min-w-0">
              <button type="button" data-cta="pago-ver-ejercicio" aria-pressed={on === e.id} onClick={() => setOn(e.id)} className="pressable block w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-banana/50">
                <span aria-hidden className={`grid h-16 place-items-center overflow-hidden rounded-xl bg-banana ${on === e.id ? "ring-2 ring-white" : ""}`}><span className="relative block size-16">{on === e.id ? <ExerciseMotion anim={TECH[e.id]?.anim ?? ""} label={false} className="absolute inset-0" /> : <ExerciseStill anim={TECH[e.id]?.anim ?? ""} />}</span></span>
                <span className="mt-1 line-clamp-3 text-xs font-semibold leading-tight text-balance">{t(e.name)}</span>
              </button>
            </li>
          ))}
        </ul>
      </>}
    </section>
  );
}
