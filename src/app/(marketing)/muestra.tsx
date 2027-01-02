"use client";
// "Mira cómo sería tu entreno": la persona toca dónde entrena y cuánto tiempo tiene y ve un entreno del motor de la app, con cada
// ejercicio animado. Es la prueba del producto antes de registrarse; no guarda ni envía lo que toca (solo el clic, por data-cta).
import { useState } from "react";
import { ExerciseMotion } from "@/components/exercise-motion";
import { Barbell, Timer } from "@/components/icons";
import type { Muestra } from "./muestra-planes";

type Lugar = { id: string; t: string; d: string };

const chip = (on: boolean) => `pressable min-h-12 rounded-2xl px-3 py-2 text-center text-sm font-extrabold leading-tight ring-1 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-banana ${on ? "bg-banana text-ink ring-banana" : "bg-white/[.06] text-white ring-white/15"}`;

export function MuestraEntreno({ planes, lugares, minutos, children }: { planes: Record<string, Muestra>; lugares: Lugar[]; minutos: readonly number[]; children: React.ReactNode }) {
  const [lugar, setLugar] = useState(lugares[0].id);
  const [min, setMin] = useState<number>(minutos[2]);
  const [n, setN] = useState(0);
  const plan = planes[`${lugar}-${min}`];
  const ej = plan.ejercicios[n] ?? plan.ejercicios[0];
  const pick = (l: string, m: number) => { setLugar(l); setMin(m); setN(0); };

  return (
    <div className="mt-7 grid gap-6 lg:grid-cols-[1fr_1.15fr] lg:gap-10">
      <div>
        <p id="muestra-lugar" className="text-sm font-bold text-white/80">¿Dónde entrenas?</p>
        <div role="group" aria-labelledby="muestra-lugar" className="mt-2 grid grid-cols-3 gap-2">
          {lugares.map((l) => (
            <button key={l.id} type="button" data-cta={`muestra-${l.id}`} aria-pressed={lugar === l.id} onClick={() => pick(l.id, min)} className={chip(lugar === l.id)}>
              {l.t}<span className={`block text-xs font-semibold ${lugar === l.id ? "text-ink/75" : "text-white/65"}`}>{l.d}</span>
            </button>
          ))}
        </div>
        <p id="muestra-min" className="mt-5 text-sm font-bold text-white/80">¿Cuánto tiempo tienes?</p>
        <div role="group" aria-labelledby="muestra-min" className="mt-2 grid grid-cols-3 gap-2">
          {minutos.map((m) => (
            <button key={m} type="button" data-cta={`muestra-${m}min`} aria-pressed={min === m} onClick={() => pick(lugar, m)} className={chip(min === m)}>{m} min</button>
          ))}
        </div>
        <div className="mt-6 hidden lg:block">{children}</div>
      </div>

      <div className="min-w-0 self-start overflow-hidden rounded-[2rem] bg-paper text-ink">
        <div className="relative bg-banana">
          {ej.anim && <ExerciseMotion key={ej.anim} anim={ej.anim} label={false} className="mx-auto aspect-[16/10] w-full max-w-[420px] lg:aspect-[4/3]" />}
          <p className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-banana"><Timer weight="bold" aria-hidden className="size-4" />Unos {plan.mins} min</p>
        </div>
        <div aria-live="polite" className="px-5 pt-4">
          <p className="text-2xl font-extrabold leading-tight tracking-tight text-balance">{ej.name}</p>
          <p className="mt-1 font-semibold text-muted tabular-nums">{ej.series} series de {ej.reps}{ej.cue ? <span className="block text-sm">Clave: {ej.cue.charAt(0).toLowerCase() + ej.cue.slice(1)}</span> : null}</p>
        </div>
        {/* Celular: fila que se desliza junto al dibujo, para ver el cambio al tocar. Escritorio: lista. */}
        <ol aria-label="Ejercicios de este entreno" className="flex gap-2 overflow-x-auto overscroll-x-contain p-3 pt-4 [scrollbar-width:none] lg:block lg:space-y-1.5 [&::-webkit-scrollbar]:hidden">
          {plan.ejercicios.map((e, i) => (
            <li key={e.id} className="w-[10.5rem] shrink-0 lg:w-auto">
              <button type="button" data-cta="muestra-ejercicio" aria-pressed={i === n} onClick={() => setN(i)} className={`pressable flex h-full min-h-16 w-full items-center gap-3 lg:min-h-12 rounded-2xl px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-banana ${i === n ? "bg-banana/30" : "bg-white"}`}>
                <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-xl text-sm font-extrabold tabular-nums ${i === n ? "bg-ink text-banana" : "bg-cream text-ink"}`}>{i + 1}</span>
                <span className="min-w-0 flex-1"><span className="block font-bold leading-tight">{e.name}</span><span className="block text-sm text-muted">{e.muscle}</span></span>
                <Barbell weight="duotone" aria-hidden className={`hidden size-5 shrink-0 lg:block ${i === n ? "text-ink" : "text-faint"}`} />
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="lg:hidden">{children}</div>
    </div>
  );
}
