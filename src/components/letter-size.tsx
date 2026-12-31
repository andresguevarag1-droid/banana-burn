"use client";
import { useEffect, useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { applyLetterSize } from "@/lib/letter-size";

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Aplica el tamaño de letra del iPhone y lo vuelve a leer al regresar de Ajustes. No dibuja nada. */
export function LetterSize() {
  const path = usePathname();
  useIso(() => {
    const run = () => { try { applyLetterSize(path); } catch { /* sin soporte: letra normal */ } };
    run();
    const vis = () => { if (document.visibilityState === "visible") run(); };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [path]);
  return null;
}
