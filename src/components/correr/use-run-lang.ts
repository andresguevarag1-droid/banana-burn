"use client";
// Idioma y unidades de Correr para los componentes de cliente.
import { useMemo } from "react";
import { useLocale, useUnits } from "@/lib/i18n/client";
import { runLang } from "@/lib/i18n/run-lang";

export function useRunLang() {
  const locale = useLocale(), units = useUnits();
  return useMemo(() => runLang(locale, units), [locale, units]);
}
