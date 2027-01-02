"use client";
// Sesiones de una semana del programa, en pestañas (Entrenar y la vista previa de la semana 1 en la tienda).
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Clock, Info, Lock, Repeat } from "@/components/icons";
import { useLocale, useT } from "@/lib/i18n/client";
import { DEFAULT_VOICE, muscleText, setsReps, t as byVoice, tempoLabel, type Voice } from "@/lib/voice";

export type WeekSessionView = {
  day: number; title: string; focus: string; optional: boolean; done: boolean; mins: number; href: string | null;
  exercises: { id: string; name: string; muscle: string; sets: string; cfg?: { sets: number; lo: number; hi: number; unit?: string; perSide?: boolean }; rest: string; tempo?: string; note?: string }[];
};

/**
 * `dayLabel`: nombre de cada sesión. Por defecto "Día 1, 2, 3" de la semana; un programa contado en días pasa el día
 * del programa ("Día 12"), así coincide con "Día 12 de 30".
 */
export function ProgramWeek({ sessions, current, cta = true, label = "Sesiones de la semana", voice = DEFAULT_VOICE, dayLabel, tech = {} }: { sessions: WeekSessionView[]; current: number | null; cta?: boolean; label?: string; voice?: Voice; dayLabel?: Record<number, number>; tech?: Record<string, string> }) {
  const t = useT(), locale = useLocale();
  const word = (day: number) => t("Día {n}", { n: dayLabel?.[day] ?? day });
  const [sel, setSel] = useState(current ?? sessions[0]?.day ?? 1);
  // Si la fila de pestañas se desliza (5 o más sesiones), la de hoy empieza a la vista (solo se mueve la fila, no la página).
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = tabs.current, on = el?.querySelector<HTMLElement>("[aria-selected=true]");
    if (el && on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const s = sessions.find((x) => x.day === sel) ?? sessions[0];
  if (!s) return null;
  return (
    <div className="space-y-3">
      {/* Con 5 o más sesiones (Pilates) las pestañas tienen un ancho mínimo y la fila se desliza: en 390 px quedaban de
          60 px y "bailarina" se partía a la mitad. pt/pr dejan ver el check de "hecha" que sobresale de la esquina. */}
      <div ref={tabs} data-tour="ent-dias" role="tablist" aria-label={t(label)} className="relative -mx-1 grid gap-1.5 overflow-x-auto overscroll-x-contain px-1 pt-2 pr-2 pb-1 -mt-2" style={{ gridTemplateColumns: `repeat(${sessions.length}, minmax(${sessions.length > 4 ? "6.5rem" : "0"}, 1fr))` }}>
        {sessions.map((x) => {
          const on = x.day === sel;
          return (
            <button key={x.day} type="button" role="tab" aria-selected={on} onClick={() => setSel(x.day)}
              className={`pressable relative min-h-14 rounded-2xl px-1 py-2 text-center ${on ? "bg-ink text-white shadow-lift" : x.optional ? "border border-dashed border-line bg-white/60 text-ink" : "border border-line bg-white text-ink"}`}>
              <span className={`block text-[11px] font-bold uppercase tracking-[.08em] ${on ? "text-banana" : "text-muted"}`}>{x.optional ? t("Extra") : word(x.day)}</span>
              {/* Hasta tres líneas en vez de truncar: en 360 px "Cuerpo completo A" y "brazos, hombros y core" no caben en dos. */}
              <span className="mt-0.5 line-clamp-3 break-words text-xs font-extrabold leading-tight">{x.title.replace(/^Extra: /, "")}</span>
              {x.done && <span className="absolute -top-1.5 -right-1.5 grid size-[18px] place-items-center rounded-full bg-peel text-white ring-2 ring-paper" role="img" aria-label={t("Hecha")}><Check weight="bold" className="size-2.5" /></span>}
            </button>
          );
        })}
      </div>

      <section key={s.day} role="tabpanel" className="card animate-enter p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-muted">{s.optional ? t("Sesión opcional") : word(s.day)}{s.focus ? `: ${s.focus}` : ""}</p>
          {s.done ? <span className="chip bg-peel text-white"><Check weight="bold" className="size-3.5" />{t("Hecha")}</span> : <span className="chip bg-cream text-ink"><Clock weight="duotone" className="size-3.5" />{s.mins} min</span>}
        </div>
        <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">{s.title}</h3>
        <ol id="ejercicios" className="mt-4 space-y-2 scroll-mt-6">
          {s.exercises.map((e, i) => (
            <li key={`${e.id}-${i}`} data-tour={i === 0 ? "ent-ejercicio" : undefined} className="relative rounded-2xl bg-cream px-3.5 py-3">
              <div className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-ink text-sm font-bold text-white">{i + 1}</span>
                <div className="min-w-0 flex-1"><p className="font-bold leading-tight text-ink">{tech[e.id] ? <Link href={tech[e.id]} className="after:absolute after:inset-0 after:rounded-2xl hover:underline underline-offset-2">{e.name}<span className="sr-only">{t(": ver cómo se hace")}</span></Link> : e.name}</p><p className="text-xs text-muted">{[muscleText(voice, e.muscle, locale), `${t(byVoice(voice, { basico: "descansa", intermedio: "descanso", tecnico: "descanso" }))} ${String(e.rest).replace(/ (s|min)\b/g, "\u00a0$1")}`, e.tempo ? tempoLabel(voice, e.tempo, locale) : ""].filter(Boolean).join(", ")}</p></div>
                {/* Series y repeticiones en el registro de la persona: "3 series de 10 a 12" en básico, "3×10-12" en técnico. */}
                <p className={`shrink-0 font-extrabold tabular-nums text-ink text-right ${voice === "basico" ? "max-w-[9rem] text-sm leading-tight" : "whitespace-nowrap"}`}>{e.cfg ? setsReps(voice, e.cfg.sets, e.cfg.lo, e.cfg.hi, e.cfg.unit, e.cfg.perSide, locale) : e.sets}</p>
              </div>
              {e.note && <p className="mt-2 flex gap-1.5 pl-11 text-xs text-body"><Info weight="duotone" className="mt-px size-3.5 shrink-0 text-banana-ink" />{e.note}</p>}
            </li>
          ))}
        </ol>
        {cta && (s.href ? (
          s.done ? (
            <Link href={`${s.href}${s.href.includes("?") ? "&" : "?"}repetir=1`} className="btn-ghost mt-5 h-13 w-full px-6 sm:w-auto"><Repeat weight="bold" className="size-5" />{t("Repetir (no suma XP)")}</Link>
          ) : (
            <Link data-tour="ent-empezar" href={s.href} className={`mt-5 w-full sm:w-auto ${s.day === current ? "btn-primary h-16 px-8 text-lg font-extrabold shadow-lift" : "btn-ghost h-13 px-6"}`}>{s.day === current ? t("Empezar esta sesión") : t("Hacer {title} ahora", { title: s.title })}<ArrowRight weight="bold" className="size-5" /></Link>
          )
        ) : <p className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-muted"><Lock weight="duotone" className="size-4" />{t("Disponible al empezar el programa.")}</p>)}
      </section>
    </div>
  );
}
