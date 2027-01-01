"use client";
// "¿Dónde entrenas hoy?": un toque antes del entreno. El lugar de siempre va primero y marcado. Si ya hay un entreno de hoy a
// medias en este teléfono, no se pregunta: se vuelve a ese, con sus ejercicios.
import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Barbell, CaretRight, House, MapPin, X } from "@/components/icons";
import { useT } from "@/lib/i18n/client";
import { localDrafts } from "@/lib/entreno-en-curso";
import type { Place } from "@/lib/donde";

export type PlaceOption = { place: Place; href: string; exercises: number; mins: number | null };

const COPY = {
  gym: { I: Barbell, t: "En el gym", d: "Con barras, poleas y máquinas" },
  casa: { I: House, t: "En casa", d: "Con mancuernas o bandas" },
  nada: { I: MapPin, t: "Sin equipo", d: "De viaje, hotel o parque" },
} as const;

export function DondeEntrenas({ options, title, draftKey, usualHref }: { options: PlaceOption[]; title: string; draftKey: string; usualHref: string }) {
  const t = useT();
  const router = useRouter();
  useEffect(() => {
    let d;
    try { d = localDrafts(localStorage).find((x) => x.key === draftKey || x.key.startsWith(`${draftKey}.`)); } catch { /* sin almacenamiento */ }
    if (d) router.replace(/[?&]donde=/.test(d.url) ? d.url : usualHref);
  }, [draftKey, usualHref, router]);
  return (
    <div data-donde className="fixed inset-0 z-50 overflow-y-auto bg-paper">
      <div className="mx-auto flex min-h-full max-w-md flex-col px-5 pt-[max(.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <Link href="/app" aria-label={t("Volver a Hoy")} className="pressable grid size-11 place-items-center rounded-full border border-line bg-white text-ink"><X weight="bold" className="size-5" aria-hidden /></Link>
        <p className="mt-4 text-sm font-bold text-muted">{t(title)}</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink text-balance">{t("¿Dónde entrenas hoy?")}</h1>
        <p className="mt-2 text-body text-pretty">{t("Adaptamos los ejercicios de hoy. Tu plan y tus pesos siguen igual.")}</p>
        <ul className="mt-4 space-y-2.5">
          {options.map((o, i) => {
            const c = COPY[o.place];
            return (
              <li key={o.place}>
                <Link href={o.href} replace data-place={o.place} className={`pressable flex items-center gap-3.5 rounded-3xl border-2 px-4 py-3 text-left transition-transform duration-150 active:scale-[.98] ${i === 0 ? "border-ink bg-banana" : "border-line bg-white"}`}>
                  <span aria-hidden className={`grid size-12 shrink-0 place-items-center rounded-2xl ${i === 0 ? "bg-ink text-banana" : "bg-banana-soft text-banana-ink"}`}><c.I weight="duotone" className="size-7" /></span>
                  <span className="min-w-0 flex-1">
                    {i === 0 && <span className="block text-xs font-bold text-ink/80">{t("Lo de siempre")}</span>}
                    <span className="block text-lg font-extrabold leading-tight text-ink">{t(c.t)}</span>
                    <span className={`mt-0.5 block text-sm ${i === 0 ? "text-ink/80" : "text-muted"}`}>{t(c.d)}</span>
                    <span className="mt-0.5 block text-sm font-bold text-ink tabular-nums">{o.mins ? t("{n} ejercicios, unos {m} min", { n: o.exercises, m: o.mins }) : t("{n} ejercicios", { n: o.exercises })}</span>
                  </span>
                  <CaretRight weight="bold" aria-hidden className="size-5 shrink-0 text-ink/70" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
