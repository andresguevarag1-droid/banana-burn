"use client";
// "Foto de tu comida" a la vista antes de tenerla: la foto de un plato, su tabla y la pregunta del aceite, que cambia el total.
// Va marcada como ejemplo. Se usa en la portada, en /empezar y en la invitación a Entreno + Nutrición.
import Image from "next/image";
import { useId, useState } from "react";
import { Camera } from "@/components/icons";
import { EJEMPLO_ACEITE, EJEMPLO_FILAS, EJEMPLO_FOTO, ejemploTotal } from "@/lib/foto-ejemplo";
import { tr, type T } from "@/lib/i18n/t";
import { DEFAULT_LOCALE } from "@/lib/i18n/locale";

const same: T = tr(DEFAULT_LOCALE);

/** Versión corta (una fila): foto, total y macros. */
export function FotoEjemploCorta({ t = same, note }: { t?: T; note?: string }) {
  const m = ejemploTotal(0);
  const chip = "rounded-full bg-cream px-2.5 py-1 tabular-nums";
  return (
    <div data-ejemplo-foto className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3">
      <span className="relative block size-24 shrink-0 overflow-hidden rounded-xl bg-banana">
        <Image src={EJEMPLO_FOTO} alt="" fill sizes="96px" priority className="object-cover" />
        <span aria-hidden className="absolute bottom-1 right-1 grid size-7 place-items-center rounded-lg bg-banana text-ink"><Camera weight="fill" className="size-4" /></span>
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-muted">{note ?? t("Una foto de tu plato, por ejemplo:")}</p>
        <p className="text-2xl font-extrabold leading-tight text-ink tabular-nums">{m.kcal} kcal</p>
        <ul className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-bold text-ink">
          <li className={chip}>{t("{n} g proteína", { n: m.protein })}</li><li className={chip}>{t("{n} g carbos", { n: m.carbs })}</li><li className={chip}>{t("{n} g grasa", { n: m.fat })}</li>
        </ul>
      </div>
    </div>
  );
}

/** Primera pantalla de /empezar para quien viene del anuncio de la comida: el plato con sus calorías encima, sin nada que tocar. */
export function PlatoAnuncio({ t = same }: { t?: T }) {
  const m = ejemploTotal(0);
  return (
    <div data-plato-anuncio className="relative h-40 overflow-hidden rounded-3xl bg-cream">
      <Image src={EJEMPLO_FOTO} alt={t("Plato con gallo pinto, huevo frito, plátano maduro, natilla y ensalada")} fill sizes="(min-width: 640px) 448px, 100vw" priority className="object-cover object-[50%_60%]" />
      <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-banana"><Camera weight="fill" aria-hidden className="size-4" />{t("Ejemplo real de la app")}</span>
      <p className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3 rounded-2xl bg-paper px-3 py-2 text-ink">
        <span className="text-2xl font-extrabold leading-none tracking-tight tabular-nums">{m.kcal} <span className="text-sm">kcal</span></span>
        <span className="text-xs font-bold text-muted tabular-nums">{t("{n} g proteína", { n: m.protein })}</span>
      </p>
    </div>
  );
}

/** Versión completa: se toca la respuesta del aceite y el total cambia. `where` va en la analítica. */
export function FotoEjemplo({ t = same, where, priority = false }: { t?: T; where: string; priority?: boolean }) {
  const id = useId();
  const [oil, setOil] = useState(1);
  const m = ejemploTotal(oil);
  const extra = EJEMPLO_ACEITE[oil].kcal;
  const cell = "text-right tabular-nums";
  return (
    <div data-ejemplo-foto className="overflow-hidden rounded-[1.75rem] border border-line bg-white text-left text-ink">
      <div className="relative aspect-[2/1] bg-cream">
        <Image src={EJEMPLO_FOTO} alt={t("Plato con gallo pinto, huevo frito, plátano maduro, natilla y ensalada")} fill sizes="(min-width: 640px) 480px, 100vw" priority={priority} className="object-cover object-[50%_60%]" />
        <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-banana"><Camera weight="fill" aria-hidden className="size-4" />{t("Ejemplo real de la app")}</span>
      </div>
      <div className="p-4 sm:p-5">
        <div className="flex items-end justify-between gap-3" aria-live="polite">
          <p className="text-4xl font-extrabold leading-none tracking-tight tabular-nums">{m.kcal} <span className="text-lg">kcal</span></p>
          <p className="text-right text-xs font-bold leading-snug text-muted tabular-nums">{t("{n} g proteína", { n: m.protein })}<br />{t("{n} g carbos", { n: m.carbs })}<br />{t("{n} g grasa", { n: m.fat })}</p>
        </div>
        <p id={id} className="mt-3 font-extrabold">{t("¿Con cuánto aceite se hizo?")}</p>
        <p className="text-xs text-muted">{t("La foto no lo muestra, por eso te lo preguntamos. Toca una:")}</p>
        <div role="radiogroup" aria-labelledby={id} className="mt-2 grid grid-cols-3 gap-2">
          {EJEMPLO_ACEITE.map((o, i) => (
            <button key={o.t} type="button" role="radio" aria-checked={oil === i} data-cta={`foto-ejemplo-${where}`} onClick={() => setOil(i)}
              className={`pressable min-h-12 rounded-2xl border-2 px-1.5 text-[13px] font-bold leading-tight transition-[background-color,border-color] duration-150 ${oil === i ? "border-ink bg-banana" : "border-line bg-white"}`}>{t(o.t)}</button>
          ))}
        </div>
        <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
          {EJEMPLO_FILAS.map((f) => (
            <li key={f.n} className="grid grid-cols-[1fr_3.5rem_4.5rem] gap-2 py-1.5"><span className="font-semibold">{t(f.n)}</span><span className={`${cell} text-muted`}>{f.g} g</span><span className={`${cell} font-bold`}>{f.kcal} kcal</span></li>
          ))}
          <li className={`grid grid-cols-[1fr_4.5rem] gap-2 py-1.5 transition-opacity duration-200 ${extra ? "" : "opacity-40"}`}><span className="font-semibold">{t("Aceite extra")}</span><span className={`${cell} font-bold`}>{extra} kcal</span></li>
        </ul>
      </div>
    </div>
  );
}
