"use client";
// Botón para volver a abrir la guía de la app (Perfil, menú). Abre con el evento global de GuideProvider.
import { Compass } from "@/components/icons";
import { useT } from "@/lib/i18n/client";
import { openGuide } from "./guide-provider";

export function OpenGuideButton({ className = "btn-ghost", children, onOpen }: { className?: string; children?: React.ReactNode; onOpen?: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={() => { onOpen?.(); openGuide(); }} aria-haspopup="dialog" className={className}>
      <Compass weight="duotone" className="size-5 shrink-0" aria-hidden />{children ?? t("Ver la guía de la app")}
    </button>
  );
}
