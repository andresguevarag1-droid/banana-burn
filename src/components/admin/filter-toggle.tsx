"use client";
import { useState, type ReactNode } from "react";
import { CaretDown, Sliders } from "@/components/icons";

/**
 * En el teléfono los filtros se pliegan detrás de un botón: la lista aparece arriba en vez de una pantalla entera de campos.
 * En pantallas grandes siempre se ven. Abiertos de entrada si ya hay un filtro puesto.
 */
export function FilterToggle({ children, filtered = false }: { children: ReactNode; filtered?: boolean }) {
  const [open, setOpen] = useState(filtered);
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex h-11 w-full items-center gap-2 rounded-xl px-1 text-sm font-bold text-ink outline-none active:scale-[.99] transition-transform duration-150 ease-out focus-visible:ring-4 focus-visible:ring-banana/50 sm:hidden">
        <Sliders weight="duotone" className="size-4" aria-hidden />
        Filtros{filtered && <span className="chip h-5 bg-banana px-2 text-[11px] text-ink">Activos</span>}
        <CaretDown weight="bold" className={`ml-auto size-4 transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      <div className={`${open ? "flex" : "hidden"} w-full flex-wrap items-end gap-3 sm:flex`}>{children}</div>
    </>
  );
}
