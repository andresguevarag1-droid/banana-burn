"use client";
import { useLinkStatus } from "next/link";

/** Punto que late dentro de un enlace de navegación mientras su página carga (respuesta inmediata al toque). */
export function LinkPending({ className = "" }: { className?: string }) {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`size-1.5 shrink-0 rounded-full bg-current transition-opacity duration-150 ${pending ? "animate-pulse opacity-100" : "opacity-0"} ${className}`} />;
}
