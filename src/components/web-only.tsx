"use client";
import { useIsNativeApp } from "@/components/platform-provider";

/** Lo que solo va en la web (precios, tarjetas, instalar). Dentro de la app muestra `app`, o nada. */
export function WebOnly({ children, app = null }: { children: React.ReactNode; app?: React.ReactNode }) {
  return <>{useIsNativeApp() ? app : children}</>;
}
