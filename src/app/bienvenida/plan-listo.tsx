"use client";
// #358: /empezar, después de las 7 preguntas y antes de pedir el correo: el plan de la persona, con sus números, y recién ahí
// "Guardar mi plan". Lo que respondió ya está en este navegador (plan-borrador.ts); el registro vuelve a la bienvenida,
// que lo guarda y sigue al pago.
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Barbell, BananaFlame, Check, CircleNotch, Egg, Lock, Target, Timer } from "@/components/icons";
import { WeekIcon } from "@/components/icons/week-icon";
import { Logo } from "@/components/brand";
import { FunnelTracker } from "@/components/analytics";
import { DRAFT_NEXT } from "@/lib/plan-borrador";
import { tr } from "@/lib/i18n/t";
import type { Locale, Units } from "@/lib/i18n/locale";
import { fmtNumber, fmtWeight, kgToLb } from "@/lib/i18n/format";
import { dayName } from "@/lib/i18n/names";
import type { planWeek } from "@/lib/engine";
import type { Onboard } from "./actions";
import type { Pace } from "./goal";
import { ProgressCurve } from "./progress-curve";
import { FirstWorkoutPreview } from "./primer-entreno-preview";
import { SavePlanSheet } from "./guardar-plan";
import { PROOF_TEXT } from "@/lib/prueba-social";

const SIGNUP = `/entrar?modo=registro&next=${encodeURIComponent(DRAFT_NEXT)}`;
const LOGIN = `/entrar?next=${encodeURIComponent(DRAFT_NEXT)}`;

export function AnonPlanReady({ locale, units, full, tg, week, pace, priceLine, freeDays = null, proof = null, saveHere = null, caloriesFirst = false, onBack }: {
  locale: Locale; units: Units; full: Onboard; tg: { kcal: number; protein: number }; week: ReturnType<typeof planWeek>; pace: Pace | null; priceLine: string; freeDays?: number | null; proof?: number | null; /** El correo se pide aquí, en una hoja, sin salir a /entrar (REGISTRO_SIN_CLAVE). */ saveHere?: { inapp: boolean } | null; /** Viene del anuncio de la comida: primero el número que vino a buscar. */ caloriesFirst?: boolean; onBack: () => void;
}) {
  const t = tr(locale);
  const imperial = units === "imperial";
  const first = full.name.trim().split(" ")[0];
  const date = new Date(`${full.goalDate}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "long" });
  const perWeek = pace && pace.direction !== "mantiene" ? (imperial ? `${fmtNumber(kgToLb(pace.kgPerWeek), locale, 1)} lb` : `${fmtNumber(pace.kgPerWeek, locale, 1)} kg`) : null;
  const paceLine = !pace ? null : pace.direction === "mantiene" ? t(pace.body)
    : t(pace.direction === "baja" ? "Unos {n} menos por semana. {body}" : "Unos {n} más por semana. {body}", { n: perWeek ?? "", body: t(pace.body) });
  const stats = [
    { icon: <BananaFlame className="size-5 text-ember-ink" />, v: fmtNumber(tg.kcal, locale), l: t("kcal al día") },
    { icon: <Egg weight="duotone" className="size-5 text-banana-ink" />, v: `${tg.protein} g`, l: t("proteína al día") },
    { icon: <Barbell weight="duotone" className="size-5 text-banana-ink" />, v: t("{n} días", { n: full.days }), l: t("por semana") },
    { icon: <Timer weight="duotone" className="size-5 text-ember-ink" />, v: `${full.minutes} min`, l: t("por sesión") },
  ];
  const train = week.filter((d) => d.tpl);
  // 21 dic 2026 (como BetterMe): el plan "se arma" 3 pasos a la vista antes de mostrarse. Es lo que de verdad hace la app
  // (respuestas, semana, pesos) y deja a la persona en su punto de más ganas justo antes de guardar el plan.
  const BUILD = [t("Leyendo tus respuestas"), t("Armando tu semana de entreno"), t("Calculando el peso de cada serie")];
  const [saving, setSaving] = useState(false);
  // Sigue siendo un enlace: sin JavaScript, o con la variable apagada, lleva al registro de siempre.
  const openSave = saveHere ? (e: React.MouseEvent) => { e.preventDefault(); setSaving(true); } : undefined;
  const [built, setBuilt] = useState(0);
  useEffect(() => {
    let reduce = false;
    try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { /* sin matchMedia */ }
    const gap = reduce ? 250 : 800;
    const ids = [1, 2, 3, 4].map((n) => window.setTimeout(() => setBuilt(n), gap * n));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, []);

  if (built < 4) {
    return (
      <main className="min-h-dvh bg-paper grid place-items-center px-6" aria-busy="true">
        <div className="w-full max-w-sm text-center animate-rise">
          <Image src="/brand/mascota-sola.webp" alt="" width={96} height={96} priority className="mx-auto size-24 rounded-[2rem] bg-banana object-cover object-top" />
          <p className="mt-5 text-2xl font-extrabold tracking-tight text-ink">{first ? t("{name}, estamos armando tu plan", { name: first }) : t("Estamos armando tu plan")}</p>
          <ul className="mt-6 space-y-3 text-left" aria-live="polite">
            {BUILD.map((x, i) => (
              <li key={x} className={`flex items-center gap-3 rounded-2xl border-2 bg-white px-4 py-3 font-bold transition-[opacity,border-color] duration-300 ease-[cubic-bezier(.23,1,.32,1)] ${built > i ? "border-ink text-ink" : built === i ? "border-line text-ink" : "border-line text-faint opacity-60"}`}>
                <span aria-hidden className={`grid place-items-center size-6 shrink-0 rounded-full ${built > i ? "bg-ink text-white" : "text-muted"}`}>{built > i ? <Check weight="bold" className="size-4" /> : built === i ? <CircleNotch weight="bold" className="size-4 animate-spin" /> : null}</span>
                {x}
              </li>
            ))}
          </ul>
        </div>
      </main>
    );
  }

  return (
    <main data-own-safe-top className="min-h-dvh bg-paper flex flex-col">
      <FunnelTracker view="page_view" props={{ screen: "plan_listo" }} />
      <header className="px-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="mx-auto max-w-md flex items-center justify-between h-12">
          <button onClick={onBack} className="pressable grid place-items-center size-11 rounded-full bg-white border border-line" aria-label={t("Cambiar mis respuestas")}><ArrowLeft weight="bold" className="size-5" /></button>
          <Logo small />
          <Link href={LOGIN} className="tap text-sm font-bold text-muted underline-offset-4 hover:text-ink hover:underline">{t("Entrar")}</Link>
        </div>
      </header>

      <section className="flex-1 px-5 pt-4 pb-8">
        <div className="mx-auto max-w-md animate-rise">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-peel/10 px-3 py-1 text-sm font-bold text-peel"><Check weight="bold" aria-hidden className="size-4" />{t("Plan calculado")}</p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink text-balance">{first ? t("{name}, tu plan está listo", { name: first }) : t("Tu plan está listo")}</h1>
          <p className="mt-2 text-muted text-pretty">{t("Hecho con tus respuestas. Guárdalo con tu correo para ver tu primer entreno completo y hacerlo hoy.")}</p>

          {caloriesFirst && (
            <div className="mt-4 flex items-center gap-4 rounded-[1.5rem] bg-banana p-4 text-ink">
              <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white"><BananaFlame className="size-7 text-ember-ink" /></span>
              <div>
                <p className="text-sm font-bold">{t("A ti te tocan al día")}</p>
                <p className="text-3xl font-extrabold leading-tight tracking-tight tabular-nums">{fmtNumber(tg.kcal, locale)} kcal</p>
                <p className="text-sm font-semibold">{t("y {n} g de proteína", { n: tg.protein })}</p>
              </div>
            </div>
          )}
          <div className={`${caloriesFirst ? "mt-3" : "mt-5"} rounded-[1.5rem] bg-ink p-5 text-white`}>
            <p className="flex items-center gap-1.5 text-sm font-bold text-white/70"><Target weight="duotone" aria-hidden className="size-5 text-banana" />{t("Tu meta")}</p>
            <p className="mt-1 text-4xl font-extrabold tracking-tight tabular-nums">{fmtWeight(full.goalWeight, units, locale, imperial ? 0 : 1)}</p>
            <p className="font-semibold text-white/85">{t("para el {date}", { date })}</p>
            <ProgressCurve from={full.weight} to={full.goalWeight} goalDate={full.goalDate} units={units} locale={locale} t={t} />
            {paceLine && <p className="mt-3 border-t border-white/15 pt-3 text-sm text-white/80 text-pretty">{paceLine}</p>}
          </div>


          {proof && <p className="mt-3 flex items-center gap-2 rounded-2xl bg-cream px-4 py-3 text-sm font-bold text-ink text-pretty"><Barbell weight="duotone" aria-hidden className="size-5 shrink-0 text-banana-ink" />{t(PROOF_TEXT, { n: fmtNumber(proof, locale) })}</p>}
          <div className="mt-3 grid grid-cols-2 gap-3">
            {stats.slice(caloriesFirst ? 2 : 0).map((s, i) => (
              <div key={s.l} className="card p-4 transition-[opacity,translate] duration-300 ease-[cubic-bezier(.23,1,.32,1)] starting:opacity-0 starting:translate-y-2" style={{ transitionDelay: `${120 + i * 50}ms` }}>
                <span aria-hidden className="grid place-items-center size-9 rounded-xl bg-cream">{s.icon}</span>
                <p className="mt-1 text-2xl font-extrabold text-ink tabular-nums">{s.v}</p>
                <p className="text-xs font-semibold text-muted">{s.l}</p>
              </div>
            ))}
          </div>

          <div className="card mt-3 p-4">
            <p className="text-sm font-bold text-ink">{t("Tu semana")}</p>
            <ul className="mt-2 space-y-1.5">
              {train.map((d) => (
                <li key={d.dow} className="flex items-center gap-2 text-sm">
                  <span className="w-20 shrink-0 font-semibold text-muted capitalize">{dayName(d.dow, locale)}</span>
                  <span className="flex flex-1 items-center gap-2 font-bold text-ink"><WeekIcon name={d.icon} className="size-4 shrink-0" />{t(d.name)}</span>
                  <span className="text-xs text-muted tabular-nums">~{d.mins} min</span>
                </li>
              ))}
            </ul>
          </div>

          {/* 21 dic 2026: el primer entreno se ve borroso hasta guardar el plan (como BetterMe: el correo antes del resultado completo). */}
          <div className="relative mt-3">
            <div aria-hidden className="pointer-events-none select-none blur-[6px] [&>*]:mt-0"><FirstWorkoutPreview full={full} locale={locale} href={SIGNUP} /></div>
            <div className="absolute inset-0 grid place-items-center p-4">
              <Link href={SIGNUP} onClick={openSave} data-cta="plan-listo-desbloquear" className="pressable flex max-w-xs flex-col items-center gap-2 rounded-3xl border-2 border-ink bg-white px-5 py-4 text-center shadow-lg">
                <span className="grid place-items-center size-10 rounded-full bg-banana text-ink"><Lock weight="bold" className="size-5" /></span>
                <span className="font-extrabold text-ink">{t("Tu primer entreno está listo")}</span>
                <span className="text-sm text-muted text-pretty">{t("Guarda tu plan con tu correo para verlo completo, con el peso de cada serie.")}</span>
              </Link>
            </div>
          </div>

          <ul className="mt-5 space-y-2 text-sm text-body">
            {[
              "Cada serie con el peso exacto que te toca",
              freeDays ? "Una foto de tu plato y ves sus calorías, en tus 7 días gratis y con Entreno + Nutrición" : "Con Entreno + Nutrición, una foto de tu plato y ves sus calorías",
              "Coach Banana ajusta tu plan cada semana con tu peso real",
            ].map((x) => <li key={x} className="flex items-start gap-2"><Check weight="bold" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" /><span className="text-pretty">{t(x)}</span></li>)}
          </ul>
        </div>
      </section>

      <footer className="sticky bottom-0 z-10 border-t border-line/60 bg-paper/95 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto max-w-md">
          {/* 31 dic: con los días gratis se lee grande; antes iba en gris y 11 de 17 no dejaban su correo. */}
          {priceLine && <p className={`mb-2 text-center text-pretty ${freeDays ? "text-base font-extrabold leading-snug text-ink" : "text-xs font-semibold text-muted"}`}>{priceLine}</p>}
          <Link href={SIGNUP} onClick={openSave} data-cta="plan-listo-guardar" className="btn-banana w-full h-14 text-base">{freeDays ? t("Empezar mis {n} días gratis", { n: freeDays }) : t("Guardar mi plan")} <ArrowRight className="size-5" /></Link>
          <p className="mt-1.5 flex items-center justify-center gap-1 text-center text-xs text-muted"><Lock weight="duotone" aria-hidden className="size-3.5" />{freeDays ? t("Se pide tarjeta. Primer cobro el día 8, con aviso.") : t("Tus respuestas quedan solo en este teléfono.")}</p>
        </div>
      </footer>
      {saveHere && <SavePlanSheet open={saving} onClose={() => setSaving(false)} t={t} priceLine={priceLine} cardNext={Boolean(freeDays)} inapp={saveHere.inapp} signupHref={SIGNUP} loginHref={LOGIN} />}
    </main>
  );
}
