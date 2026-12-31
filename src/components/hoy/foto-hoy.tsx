"use client";
// Acceso rápido en Hoy: con Entreno + Nutrición abre la cámara ahí mismo y sigue en Comida con la tabla de esa foto.
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { ArrowRight, Camera } from "@/components/icons";
import { useAiConsent } from "@/components/permiso-ia";
import { FOTO_HREF, dejarFoto } from "@/lib/foto-pendiente";
import { useT } from "@/lib/i18n/client";

export function FotoHoy() {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const t = useT();
  const consent = useAiConsent();
  const open = () => { router.prefetch(FOTO_HREF); if (consent.missing("foto")) consent.ask({ kind: "foto", onYes: () => input.current?.click() }); else input.current?.click(); };
  return (
    <>
      <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { dejarFoto(f); router.push(FOTO_HREF); } }} />
      <button type="button" data-cta="hoy-foto-comida" onClick={open} className="pressable flex w-full items-center gap-3 rounded-[1.75rem] bg-banana p-4 text-left text-ink hover:shadow-lift">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-ink text-banana"><Camera weight="fill" className="size-7" /></span>
        <span className="min-w-0 flex-1"><span className="block text-lg font-extrabold leading-tight">{t("Foto de tu comida")}</span><span className="block text-sm text-ink/80">{t("Tómala y mira sus calorías y macros.")}</span></span>
        <ArrowRight weight="bold" aria-hidden className="size-5 shrink-0" />
      </button>
    </>
  );
}
