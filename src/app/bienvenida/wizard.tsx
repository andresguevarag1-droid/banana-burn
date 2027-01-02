"use client";
import { AGE_BANDS, birthYears } from "./edad";
import Image from "next/image";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useTransition } from "react";
import type { AdPromise } from "@/lib/promesa-anuncio";
import { track, trackOnce, FunnelTracker } from "@/components/analytics";
import { ONBOARDING_STEPS, type EmailClickKind } from "@/app/api/track/event";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowsLeftRight, Banana, BananaFlame, Camera, CircleNotch, DeviceMobile, Barbell, Check, CheckCircle, Egg, Gorilla, House, MonkeyBanana, Minus, PersonSimpleRun, Plus, Scales, Syringe, Target, Timer, Warning, Info } from "@/components/icons";
import { WeekIcon } from "@/components/icons/week-icon";
import { ageOn, planWeek, scheduleFor, targets } from "@/lib/engine";
import { MEDS, glp1Targets } from "@/lib/glp1";
import { Logo } from "@/components/brand";

import { completeOnboarding, type Onboard } from "./actions";
import { COUNTRIES, countryFromTz } from "@/lib/countries";
import { intentPath, type CheckoutIntent } from "@/lib/checkout-intent";

import { PLANS } from "@/lib/plans";
import { TRIAL_DAYS } from "@/lib/copy";
import { GOALS, goalError, goalFix, goalPicks, paceFor, suggestDate, weightHint, type Goal } from "./goal";
import { setMedNote } from "@/components/med-note";
import { safeAction } from "@/lib/action-client";
import { CardForm, type CardSaved } from "@/components/pagos/card-form";
import { ChargeSteps, ChargeStrip, PayTrustStrip, SecurePay } from "@/components/card-trust";
import { trustCopy } from "@/lib/card-trust";
import { GUARANTEE_DAYS } from "@/lib/garantia";
import { PlanReady, type ReadyItem } from "./plan-ready";
import { PlanArriba } from "./plan-arriba";
import { bodyOf, modeOf, needOf } from "./cuerpo";
import { AsiSeCancela, PagoPreguntas } from "@/components/pagos/card-box";
import { PhotoUpsell, PlanPicker, type PlanChoice } from "@/components/pagos/plan-picker";
import { DAY_MS, PROMO_TERMS, PROMO_TITLE, promoApplies, promoChargeLine, promoPrice } from "@/lib/trial";
import { money as money2 } from "@/lib/copy";
import { voiceForLevel } from "@/lib/voice";
import { cardOfferLabel } from "@/lib/card-ask";
import { consentFor } from "@/lib/billing-consent";
import { tr, type T } from "@/lib/i18n/t";
import { DEFAULT_LOCALE, defaultUnits, type Locale, type Units } from "@/lib/i18n/locale";
import { cmToFtIn, fmtNumber, fmtWeight, ftInToCm, kgToLb, lbToKg } from "@/lib/i18n/format";
import { countryName, dayName, monthNames, planName } from "@/lib/i18n/names";
import { clearDraft, loadDraft, saveDraft } from "@/lib/plan-borrador";
import { INTENT_COOKIE, INTENT_MAX_AGE, encodeIntent } from "@/lib/checkout-intent";
import { AnonPlanReady } from "./plan-listo";
import { FotoEjemplo, PlatoAnuncio } from "@/components/foto-ejemplo";
import { ExerciseExample } from "./ejemplo-ejercicio";
import { PrimerMinuto, firstMinuteDone } from "./primer-minuto";
import { FirstWorkoutCard } from "@/components/pagos/first-workout-card";
import type { TrainSettings } from "@/lib/train-settings";
import { firstSessionDay } from "@/lib/engine";

// El confeti solo aparece al terminar: no entra en la primera carga.
const Confetti = dynamic(() => import("@/components/confetti").then((m) => m.Confetti), { ssr: false });

const STEPS = 7;
const nf = (n: number, d = 1) => n.toLocaleString("es-419", { minimumFractionDigits: d, maximumFractionDigits: d });
/** Fecha local del teléfono (no UTC: en Costa Rica después de las 6 p. m. el día UTC ya es mañana). */
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const pad = (n: number) => String(n).padStart(2, "0");
const COMPLETO = PLANS.find((p) => p.nutrition)!;
// 20 dic 2026: la primera pregunta muestra a Coach Banana haciendo cada meta (Higgsfield), dentro del mismo cuadrito del ícono.
const GOAL_IMG_BASE = "https://d8j0ntlcm91z4.cloudfront.net/user_3KlOTMXim7g88SAyF4A03SG6JZ6/";
export const GOAL_IMG: Record<Goal, string> = {
  grasa: `${GOAL_IMG_BASE}hf_20261220_172640_a3cfd295-9555-4065-89f1-a8512587037e.png`,
  recomp: `${GOAL_IMG_BASE}hf_20261220_172641_eb2db92d-429f-46bc-a9e9-635fe6ef4a3b.png`,
  fuerza: `${GOAL_IMG_BASE}hf_20261220_172640_33085291-7101-4278-8c79-64e09899b6ed.png`,
};
// 22 dic 2026: la pantalla 2 (nivel) era la nueva fuga (24 la veían, 5 seguían). Coach Banana en cada nivel, igual que en la meta.
export const LEVEL_IMG = {
  principiante: `${GOAL_IMG_BASE}hf_20261223_051237_fd8bf698-78f2-4cb7-88e5-950dc638a6f1.png`,
  intermedio: `${GOAL_IMG_BASE}hf_20261223_051236_60ea66e6-f7aa-4a58-9830-37d894c06616.png`,
  avanzado: `${GOAL_IMG_BASE}hf_20261223_051236_052adfd9-723c-467f-a1b1-bafe9042aec7.png`,
} as const;
const GOAL_ICON: Record<Goal, React.ReactNode> = { grasa: <BananaFlame />, recomp: <Scales weight="duotone" />, fuerza: <Barbell weight="duotone" /> };

/** Datos del wizard: lo que no se ha confirmado queda vacío (null) hasta que la persona lo toque. */
// #255: el nivel también empieza vacío (se elige a mano); la voz sale del nivel y se cambia después en Perfil.
type Draft = Omit<Onboard, "sex" | "dob" | "heightCm" | "weight" | "goalWeight" | "level" | "voice"> & { sex: Onboard["sex"] | null; heightCm: number | null; weight: number | null; goalWeight: number | null; level: Onboard["level"] | null };
type Dob = { d: number | null; m: number | null; y: number | null };

/**
 * Número grande que se puede escribir (teclado decimal) o ajustar con − y +.
 * Vacío muestra un valor de referencia atenuado; − o + parten de ese valor.
 */
function Num({ id, label, value, onChange, step, unit, min, max, d = 1, hint, less = "Menos", more = "Más", range }: { id: string; label: string; value: number | null; onChange: (n: number) => void; step: number; unit: string; min: number; max: number; d?: number; hint: number; less?: string; more?: string; /** Barra para llegar cerca de un solo gesto; fuera de este tramo se escribe el número. */ range?: [number, number] }) {
  const fmt = (n: number) => (d ? nf(n, d) : String(Math.round(n)));
  const [text, setText] = useState(value == null ? "" : fmt(value));
  const [editing, setEditing] = useState(false);
  // Con el foco afuera, el texto sigue al valor (por ejemplo, después de tocar − o +).
  useEffect(() => { if (!editing) setText(value == null ? "" : fmt(value)); }, [value, editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 10) / 10));
  const parse = (s: string) => { const n = Number(s.replace(",", ".")); return s.trim() !== "" && Number.isFinite(n) ? n : null; };
  // 31 dic 2026: alguien tocó + y − unas 50 veces para llegar a su peso. Ahora se mantiene presionado y va cada vez más rápido.
  const now = useRef(value ?? hint);
  useEffect(() => { now.current = value ?? hint; }, [value, hint]);
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const stop = () => { if (timer.current != null) window.clearTimeout(timer.current); timer.current = null; };
  useEffect(() => stop, []);
  const bump = (dir: 1 | -1) => { now.current = clamp(now.current + dir * step); onChange(now.current); try { navigator.vibrate?.(8); } catch { /* sin vibración */ } };
  const hold = (dir: 1 | -1) => {
    const run = (n: number) => { held.current = true; bump(dir); timer.current = window.setTimeout(() => run(n + 1), n < 6 ? 140 : 60); };
    return {
      onPointerDown: () => { stop(); held.current = false; timer.current = window.setTimeout(() => run(0), 400); },
      onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      // El toque corto (y el teclado) suma uno. Si venía de mantener presionado, no suma otro.
      onClick: () => { if (held.current) { held.current = false; return; } bump(dir); },
    };
  };
  return (<>
    <div className={`flex items-center rounded-3xl border h-20 transition-[border-color,box-shadow,background-color] duration-150 focus-within:border-ink focus-within:ring-4 focus-within:ring-banana/40 ${value == null ? "border-line bg-white/70" : "border-ink/20 bg-white shadow-soft"}`}>
      <button type="button" {...hold(-1)} className="pressable select-none touch-manipulation [-webkit-touch-callout:none] grid place-items-center w-16 h-full rounded-l-3xl text-muted active:text-ink active:bg-cream" aria-label={`${less} ${nf(step, step % 1 ? 1 : 0)} ${unit}`}><Minus weight="bold" className="size-6" /></button>
      <label htmlFor={id} className="flex-1 min-w-0 h-full flex items-center justify-center gap-1 cursor-text">
        <input
          id={id} inputMode="decimal" enterKeyHint="done" autoComplete="off" aria-label={label}
          value={text} placeholder="—"
          onFocus={(e) => { setEditing(true); e.currentTarget.select(); }}
          onChange={(e) => {
            const s = e.target.value.replace(/[^\d.,]/g, "").slice(0, 5);
            setText(s);
            const n = parse(s);
            if (n != null && n >= min && n <= max) onChange(Math.round(n * 10) / 10);
          }}
          onBlur={() => { setEditing(false); const n = parse(text); if (n != null) onChange(clamp(n)); }}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          style={{ width: `${Math.max(3, text.length)}ch` }}
          className="min-w-0 border-b-2 border-dashed border-ink/25 bg-transparent text-right text-4xl font-extrabold text-ink tabular-nums outline-none placeholder:text-ink/25"
        />
        <span className="text-lg text-faint">{unit}</span>
      </label>
      <button type="button" {...hold(1)} className="pressable select-none touch-manipulation [-webkit-touch-callout:none] grid place-items-center w-16 h-full rounded-r-3xl text-muted active:text-ink active:bg-cream" aria-label={`${more} ${nf(step, step % 1 ? 1 : 0)} ${unit}`}><Plus weight="bold" className="size-6" /></button>
    </div>
    {range && <input type="range" aria-label={label} min={range[0]} max={range[1]} step={1} value={Math.min(range[1], Math.max(range[0], Math.round(value ?? hint)))} onChange={(e) => onChange(Number(e.target.value))} className={`mt-1 block h-11 w-full cursor-pointer accent-ink ${value == null ? "opacity-60" : ""}`} />}
  </>);
}

/** "¿Te pasa esto?" (16 dic): una frase para identificarse, con un toque. No cambia el plan; hace que el cuestionario hable de la persona. */
function Ident({ kicker, quote, yes, no, onPick }: { kicker: string; quote: string; yes: string; no: string; onPick: (v: boolean) => void }) {
  return (
    <div className="space-y-6">
      <p className="text-sm font-bold text-muted">{kicker}</p>
      <blockquote className="rounded-3xl border-2 border-line bg-white p-6 text-2xl font-extrabold leading-snug tracking-tight text-ink text-pretty">&ldquo;{quote}&rdquo;</blockquote>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => onPick(true)} className="pressable h-14 rounded-2xl border-2 border-ink bg-banana font-extrabold text-ink">{yes}</button>
        <button type="button" onClick={() => onPick(false)} className="pressable h-14 rounded-2xl border-2 border-line bg-white font-extrabold text-ink">{no}</button>
      </div>
    </div>
  );
}

/** Tarjeta de confianza entre preguntas (16 dic): un dato o una explicación corta, con Coach Banana. Sin cifras inventadas. */
function Trust({ kicker, title, body, source }: { kicker: string; title: string; body: string; source?: string }) {
  return (
    <div className="rounded-3xl bg-ink p-6 text-white">
      <div className="flex items-center gap-3">
        <Image src="/brand/mascota-sola.webp" alt="" width={40} height={40} className="size-10 shrink-0 rounded-full bg-banana object-cover object-top" />
        <p className="text-sm font-bold text-white/70">{kicker}</p>
      </div>
      <h2 className="mt-4 text-2xl font-extrabold leading-snug tracking-tight text-pretty">{title}</h2>
      <p className="mt-3 text-white/80 text-pretty">{body}</p>
      {source && <p className="mt-4 text-xs text-white/50">{source}</p>}
    </div>
  );
}

type Freno = "saber" | "calorias" | "apps" | "tiempo" | "constancia" | "pena";
/** Pantallas de cada pregunta. Sin cuenta (/empezar) cada una se parte en micropreguntas de un toque, con frases para
 * identificarse y tarjetas de confianza; el contador sigue diciendo "n de 7". Con cuenta queda como antes. */
const MICRO_FLOW = [
  ["edad", "main", "identA"],
  ["sexo", "nacimiento", "medidas", "nombre"],
  ["main"],
  ["main", "identB", "constancia"],
  ["dias", "minutos", "foto"],
  ["main", "freno", "frenoCard"],
  ["main"],
] as const;
type Micro = (typeof MICRO_FLOW)[number][number];
/**
 * 21 dic 2026 (como BetterMe y MadMuscles): sin cuenta, primero las preguntas de un toque (nivel, dónde entrenas, días) y
 * al final lo que hay que escribir (datos del cuerpo y pesos). El paso de cada pantalla no cambia; solo el orden.
 * Con cuenta queda el orden de siempre.
 */
export const ANON_ORDER = [0, 3, 5, 4, 1, 2, 6] as const;
const PLAIN_ORDER = [0, 1, 2, 3, 4, 5, 6] as const;
/** Micropantallas que se contestan con un toque (sin botón Continuar abajo). */
const ONE_TAP = new Set<Micro>(["edad", "identA", "identB", "sexo", "dias", "freno"]);

function Choice({ on, onClick, icon, img, t, d, href }: { on: boolean; onClick: () => void; icon: React.ReactNode; img?: string; t: string; d?: string; href?: string }) {
  // `href`: la primera pregunta de /empezar funciona aunque el JavaScript todavía no haya cargado (en el navegador de
  // Instagram tarda 2 s o más): sin JavaScript el toque navega a la pregunta 2 con la respuesta; con JavaScript, avanza aquí.
  const Tag = href ? "a" : "button";
  return (
    <Tag {...(href ? { href, onClick: (e: React.MouseEvent) => { e.preventDefault(); onClick(); } } : { type: "button" as const, onClick })} className={`pressable w-full flex items-center gap-4 rounded-3xl border-2 p-4 text-left transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-[.98] ${on ? "border-ink bg-banana" : "border-line bg-white hover:border-ink/40"}`} {...(href ? { "aria-current": on ? ("true" as const) : undefined } : { "aria-pressed": on })}>
      {img
        ? <span className={`relative size-16 shrink-0 overflow-hidden rounded-2xl ${on ? "bg-white/70" : "bg-banana-soft"}`}><Image src={img} alt="" fill sizes="64px" priority className="object-cover" /></span>
        : <span className={`grid place-items-center size-12 shrink-0 rounded-2xl [&>svg]:size-7 ${on ? "bg-white/70 text-ink" : "bg-banana-soft text-banana-ink"}`}>{icon}</span>}
      <span className="flex-1 min-w-0"><span className="block font-extrabold text-ink">{t}</span>{d && <span className="block text-sm text-ink/70">{d}</span>}</span>
      <span aria-hidden className={`grid place-items-center size-6 shrink-0 rounded-full border-2 transition-colors duration-150 ${on ? "bg-ink border-ink text-white" : "border-line"}`}><Check weight="bold" className={`size-4 transition-[opacity,transform] duration-200 ease-[cubic-bezier(.23,1,.32,1)] ${on ? "opacity-100 scale-100" : "opacity-0 scale-50"}`} /></span>
    </Tag>
  );
}

const SELECT = "input h-14 text-lg px-3";

/**
 * #269: el texto principal del paso de la tarjeta obligatoria. El mensual lleva el 50 % del primer mes; el anual va a precio
 * normal (PROMO_TERMS). Sin fecha (no debería pasar): "al terminar tu prueba".
 */
export function requiredLine(chargeDay: string | null, c: PlanChoice, t: T = tr(DEFAULT_LOCALE)): string {
  const when = chargeDay ? t("El {day}", { day: chargeDay }) : t("Al terminar tu prueba");
  const charge = c.billing === "mes" ? t("se cobra {price}, tu primer mes con 50 %", { price: money2(promoPrice(c.plan)) }) : t("se cobran {price} del plan anual", { price: money2(PLANS.find((p) => p.id === c.plan)!.price.anual) });
  return `${t("Hoy no se cobra nada.")} ${when} ${charge}. ${t("Cancela cuando quieras desde Mi plan. Te avisamos 2 días antes.")}`;
}

/** Las 3 filas de ChargeSteps: hoy $0, el aviso por correo (2 días antes) y el primer cobro con su monto. */
export function chargeRows(chargeDay: string | null, c: PlanChoice, t: T = tr(DEFAULT_LOCALE)): [string, string, string][] {
  const first = c.billing === "mes"
    ? t("{price}, tu primer mes al 50 %", { price: money2(promoPrice(c.plan)) })
    : t("{price} del plan anual", { price: money2(PLANS.find((p) => p.id === c.plan)!.price.anual) });
  return [
    [t("Hoy"), t("$0: empiezas tus {n} días gratis", { n: TRIAL_DAYS }), t("Con todo incluido. Hoy no se cobra nada.")],
    [t("2 días antes"), t("Te avisamos por correo"), t("Con la fecha y el monto. Si no te convence, cancelas en 2 toques desde Mi plan.")],
    [chargeDay ?? t("Al terminar tu prueba"), first, c.billing === "mes" ? t("Solo si no cancelaste antes. Desde el segundo mes, precio normal.") : t("Solo si no cancelaste antes. Se renueva cada año.")],
  ];
}

/** #357: pago desde el día 1. Monto de hoy: el primer mes con 50 % (mensual) o el año. */
const todayPrice = (c: PlanChoice) => (c.billing === "mes" ? promoPrice(c.plan) : PLANS.find((p) => p.id === c.plan)!.price.anual);

/** #357: el botón del paso de la tarjeta con pago desde el día 1. */
export function payNowLabel(c: PlanChoice, t: T = tr(DEFAULT_LOCALE)): string {
  return t("Empezar hoy por {price} USD", { price: money2(todayPrice(c)) });
}

/** #357: lo mismo que payNowRows en una línea (para el lector de pantalla y las pruebas). */
export function payNowLine(c: PlanChoice, t: T = tr(DEFAULT_LOCALE)): string {
  const full = PLANS.find((p) => p.id === c.plan)!.price;
  const charge = c.billing === "mes" ? t("Hoy se cobra {price}, tu primer mes con 50 %.", { price: money2(todayPrice(c)) }) : t("Hoy se cobran {price} del plan anual.", { price: money2(todayPrice(c)) });
  const after = c.billing === "mes" ? t("Desde el segundo mes, {full} al mes.", { full: money2(full.mes) }) : t("Se renueva cada año.");
  return `${charge} ${t("Garantía de {n} días: si no es para ti, te devolvemos el 100 %.", { n: GUARANTEE_DAYS })} ${after} ${t("Cancelas cuando quieras desde Mi plan.")}`;
}

/** #357: las 3 filas de ChargeSteps con pago desde el día 1: hoy pagas y entrenas, la garantía y el precio desde el mes 2. */
export function payNowRows(c: PlanChoice, t: T = tr(DEFAULT_LOCALE)): [string, string, string][] {
  const full = PLANS.find((p) => p.id === c.plan)!.price;
  const first = c.billing === "mes" ? t("{price}, tu primer mes al 50 %", { price: money2(todayPrice(c)) }) : t("{price} del plan anual", { price: money2(todayPrice(c)) });
  return [
    [t("Hoy"), first, t("Entrenas hoy mismo con tu plan.")],
    [t("Días 1 a {n}", { n: GUARANTEE_DAYS }), t("Garantía de {n} días", { n: GUARANTEE_DAYS }), t("Si no es para ti, pides tu devolución en Mi plan y te devolvemos el 100 %.")],
    c.billing === "mes"
      ? [t("Desde el mes 2"), t("{full} al mes", { full: money2(full.mes) }), t("Se cobra solo cada mes. Cancelas en 2 toques desde Mi plan, sin llamadas.")]
      : [t("En un año"), t("Se renueva a {full}", { full: money2(full.anual) }), t("Cancelas en 2 toques desde Mi plan, sin llamadas.")],
  ];
}

export function Wizard({ ageHref = null, freeDays = null, initialBand = null, fromAgeLink = false, locale = DEFAULT_LOCALE, units: initialUnits, name: initialName, demo, initialGoal, glp1, country, intent, trialEndsAt, trialBeta = false, nutrition = true, cardOffer = false, cardRequired = false, onboarded = false, chargeAt: offerChargeAt = null, payments = true, startOnCard = false, startOnVoice = false, betaFirstPaid = "", betaLastFree = "", emailClick = null, payNow = false, anon = false, resume = false, priceLine = "", proof = null, adPromise = null, socio = null, goalHref = null, fromGoalLink = false, firstMinute = false, train = null, saveHere = null }: {
  /** /empezar: el correo se pide sobre el plan, sin salir a /entrar. */
  saveHere?: { inapp: boolean } | null;
  /** Quien vuelve a pagar: cómo entrena, de su perfil (firstWorkoutSettings). En la primera visita salen de sus respuestas. */
  train?: TrainSettings | null;
  /** /empezar: enlace de cada respuesta de la primera pregunta, con "__GOAL__" donde va la meta (funciona sin JavaScript). */
  goalHref?: string | null;
  /** /empezar: enlace de cada rango de edad, con "__EDAD__" donde va el rango (funciona sin JavaScript). */
  ageHref?: string | null;
  /** /empezar?edad=30: rango que ya tocó. Con `fromAgeLink` sigue en la meta. */
  initialBand?: number | null;
  fromAgeLink?: boolean;
  /** /empezar?paso=2: llegó tocando una respuesta antes de que cargara el JavaScript; sigue en la pregunta 2. */
  fromGoalLink?: boolean;
  /** 0082: llegó con el enlace de un socio (H2U) y su cuenta puede usar la prueba: el paso de la tarjeta guarda la tarjeta con
   * Stripe sin cobrar y empieza los días gratis (el servidor ya lo revisó en socioTrialOffer). */
  socio?: { id: string; name: string; trialDays: number; gift: boolean } | null;
  /** #363: prueba social con números reales para la pantalla del plan listo (null: no se muestra). */
  proof?: number | null;
  /** #374: /empezar llegó desde un anuncio: el subtítulo del primer paso repite la promesa de ese anuncio (promesa-anuncio.ts). */
  adPromise?: AdPromise | null;
  /** #358: /empezar, sin cuenta: las 7 preguntas, el plan listo y recién ahí el registro. Nada se guarda en el servidor. */
  anon?: boolean;
  /** #358: llegó del registro de /empezar (?borrador=1): toma las respuestas de este navegador, guarda el perfil y sigue al pago. */
  resume?: boolean;
  /** #358: precio de hoy en una línea para la pantalla del plan listo (lo calcula el servidor). */
  priceLine?: string;
  /** 30 dic 2026: días gratis que se ofrecen en /empezar (null: se paga hoy). */
  freeDays?: number | null;
  /** #357: cuenta del pago desde el día 1: el paso de la tarjeta cobra hoy el primer mes (50 %) o el año, con garantía de 7 días. */
  payNow?: boolean;
  /** Solo demo: abrir en el paso de experiencia (?vista=lenguaje). */
  startOnVoice?: boolean;
  /** #287: idioma de la bienvenida (se guarda en el perfil) y unidades guardadas, si ya las eligió. */
  locale?: Locale;
  units?: Units | null;
  name: string; demo: boolean; initialGoal: Goal | null; glp1: boolean; country: string | null; intent: CheckoutIntent | null; trialEndsAt: string | null;
  /**
   * 0043: paso opcional al final para dejar la tarjeta lista y pagar 50 % menos el primer mes (beta o prueba de 7 días,
   * sin tarjeta guardada y sin plan pagado). "Seguir sin tarjeta" lo salta.
   */
  cardOffer?: boolean;
  /**
   * #269: cuenta creada desde el 23 de noviembre de 2026: el paso de la tarjeta es obligatorio y sin "seguir sin tarjeta". El plan
   * se guarda al llegar a ese paso, así que si cierra la bienvenida ahí, al volver abre directo en la tarjeta.
   */
  cardRequired?: boolean;
  /** #269: ya guardó su plan y solo le falta la tarjeta (vuelve a la bienvenida): abre en ese paso, sin volver atrás. */
  onboarded?: boolean;
  /** Cuándo sería el primer cobro si deja la tarjeta lista: fin de la beta o fin de su prueba (alta + 7 días). */
  chargeAt?: string | null;
  /** ¿Están activos los pagos? Sin ellos no se puede guardar la tarjeta. */
  payments?: boolean;
  /** Solo demo: abrir directo en el paso de la tarjeta (?vista=tarjeta) para revisarlo. */
  startOnCard?: boolean;
  /** #325: llegó desde el botón de un correo (?e=): cuenta email_click una vez al abrir. */
  emailClick?: EmailClickKind | null;
  /** "1 de noviembre": primer día con cobro (para el resumen de la beta). */
  betaFirstPaid?: string;
  /** Último día gratis de la beta ("7 de noviembre"), el mismo que muestra el aviso de la tarjeta. */
  betaLastFree?: string;
  /** El acceso gratis viene del período de prueba del servicio (beta), no solo de los 7 días. */
  trialBeta?: boolean;
  /** ¿Tiene nutrición hoy (Entreno + Nutrición, prueba o beta)? En Entreno el resumen no muestra calorías ni proteína. */
  nutrition?: boolean;
  /** 20 dic 2026: con pago hoy, antes de la tarjeta, "Tu primer minuto con Coach Banana" (primer-minuto.tsx). */
  firstMinute?: boolean;
}) {
  const router = useRouter();
  const t = tr(locale);
  const dateLocale = locale;
  // #287: kg y cm o lb y ft/in. Se elige aquí; los datos siempre se guardan en kg y cm.
  const [units, setUnits] = useState<Units>(initialUnits ?? defaultUnits(locale));
  const imperial = units === "imperial";
  const wlabel = (kg: number, d = 1) => fmtWeight(kg, units, locale, imperial ? 0 : d);
  const cardStep = cardOffer || cardRequired;
  const TOTAL = cardStep ? STEPS + 1 : STEPS;
  const [step, setStep] = useState(startOnCard && cardStep ? STEPS : startOnVoice ? 3 : resume ? 6 : anon && fromGoalLink && initialGoal ? ANON_ORDER[1] : 0);
  // En /empezar ninguna meta aparece marcada hasta que la persona toca una (antes "Bajar grasa" salía elegida de entrada).
  const [goalPicked, setGoalPicked] = useState(!anon || !!initialGoal);
  // #358: retomando el borrador de /empezar: pantalla de "guardando" hasta que el perfil queda guardado (o falla y se ve el paso 6).
  const [resuming, setResuming] = useState(resume);
  // #269: con la tarjeta obligatoria el plan se guarda antes de ese paso (o ya estaba guardado al volver).
  const [profileSaved, setProfileSaved] = useState(onboarded);
  // Precio del anuncio ($4.99 el primer mes): sin plan elegido antes, viene marcado Entreno; Nutrición queda para subir de plan.
  const [choice, setChoice] = useState<PlanChoice>(intent ?? { plan: "entreno", billing: "mes" });
  const [saved, setSaved] = useState<CardSaved | null>(null);
  const [dir, setDir] = useState(1);
  const [sub, setSub] = useState(anon && fromAgeLink && !fromGoalLink ? 1 : 0);
  const [band, setBand] = useState<number | null>(initialBand);
  const flowOf = (n: number): readonly Micro[] => (anon && n < STEPS ? MICRO_FLOW[n] : ["main"]);
  const order: readonly number[] = anon ? ANON_ORDER : PLAIN_ORDER;
  /** Posición en pantalla (0 a 6) del paso n; la tarjeta y lo que sigue quedan igual. */
  const posOf = (n: number) => (n < STEPS ? order.indexOf(n) : n);
  const nextOf = (n: number) => (n < STEPS ? order[posOf(n) + 1] ?? STEPS : n + 1);
  const prevOf = (n: number) => (n <= STEPS ? order[posOf(n) - 1] ?? 0 : n - 1);
  const pos = posOf(step);
  const flow = flowOf(step);
  const cur: Micro = flow[sub] ?? "main";
  const show = (m: Micro) => cur === "main" || cur === m;
  const [ident, setIdent] = useState<{ a?: boolean; b?: boolean; freno?: Freno }>({});
  // #374: la promesa del anuncio que trajo a la persona, ahora como título de la primera pantalla (cada texto es una clave de i18n).
  const promise = (p: AdPromise) => ({
    reto: t("Arma tu plan de entreno según tu nivel"),
    condominio: t("Arma tu plan para usar el gym de tu condominio"),
    perdido: t("Llega al gym sabiendo qué hacer"),
    garantia: t("Arma tu plan de entreno, con garantía de 7 días"),
    h2u: t("Arma tu plan: 7 días gratis, regalo de H2U"),
    enero: t("Arma tu plan y empieza hoy"),
    neutra: t("Arma tu plan, con el peso exacto de cada serie"),
    comida: t("Una foto de tu plato y ves sus calorías"),
  })[p];
  const go = (n: number, s = 0) => { setDir(posOf(n) > posOf(step) || (n === step && s > sub) ? 1 : -1); setStep(n); setSub(s); setShowMissing(false); window.scrollTo({ top: 0 }); };
  /** Siguiente pantalla: la próxima micropregunta o, al terminar las de esta pregunta, la pregunta siguiente. */
  const adv = () => { if (sub < flow.length - 1) go(step, sub + 1); else go(nextOf(step)); };
  const back = () => { if (sub > 0) go(step, sub - 1); else { const p = prevOf(step); go(p, flowOf(p).length - 1); } };
  useEffect(() => { if (!anon) return; if (cur !== "main") track("quiz_micro", { id: cur }); else if (step === 0) track("quiz_micro", { id: "meta" }); }, [step, sub]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Pasos de una sola opción: con un toque elige y avanza. */
  const pickAndGo = (patch: Partial<Draft>) => { up(patch); window.setTimeout(adv, 220); };
  useEffect(() => { if (emailClick) track("email_click", { kind: emailClick }); }, [emailClick]);
  // Embudo del registro (#236): un onboarding_step al entrar a cada paso 0 a 6 (la oferta de la tarjeta no cuenta aquí).
  // (step 0 con sub 1 = volvió por el enlace de la edad sin JavaScript: esa primera pantalla ya se contó.)
  // #358: en /empezar (sin cuenta) cuenta como quiz_step; al retomar el borrador no se repite el paso 6.
  useEffect(() => { if (step >= ONBOARDING_STEPS || resuming || (step === 0 && sub === 1)) return; track(anon ? "quiz_step" : "onboarding_step", { step: posOf(step) }); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  // #374: sin cuenta, dónde y a los cuántos segundos se va la gente (la pestaña se oculta: cerró, volvió a Instagram o cambió
  // de app). Un aviso por paso; solo el número de paso y los segundos, nunca lo que escribió.
  const stepAt = useRef(0);
  useEffect(() => {
    if (!anon || step >= ONBOARDING_STEPS) return;
    stepAt.current = Date.now();
    let sent = false;
    const bye = () => {
      if (sent || document.visibilityState !== "hidden") return;
      sent = true;
      track("quiz_exit", { step: posOf(step), secs: Math.min(3600, Math.max(0, Math.round((Date.now() - stepAt.current) / 1000))) });
    };
    document.addEventListener("visibilitychange", bye);
    return () => document.removeEventListener("visibilitychange", bye);
  }, [step, anon]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stripe se descarga aparte (no entra en la primera carga de /empezar), pero se trae en segundo plano dos pasos
  // antes de que haga falta: quien llega a la tarjeta ya lo tiene en memoria y no ve ningún "cargando".
  useEffect(() => { if (posOf(step) >= STEPS - 2) void import("@/components/pagos/stripe-pay"); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  // #280: el pedido de la tarjeta de la bienvenida (opcional u obligatorio) cuenta como card_ask_view "bienvenida".
  // #325: card_step_view marca la llegada al paso de la tarjeta, sin quitar card_ask_view.
  // #308: aquí el formulario va dentro del pedido, así que card_form_view sale a la vez (si los pagos están activos).
  useEffect(() => {
    if (step !== STEPS || !cardStep) return;
    track("card_ask_view", { where: "bienvenida" });
    track("card_step_view", { where: "bienvenida" });
  }, [step, cardStep]);
  const [o, setO] = useState<Draft>(() => ({
    name: initialName, goal: initialGoal ?? "grasa", sex: startOnCard ? "m" : null, heightCm: startOnCard ? 175 : null, weight: startOnCard ? 85 : null, goalWeight: startOnCard ? 78 : null, goalDate: startOnCard ? suggestDate(85, 78).date : "",
    days: 4, equipment: "gym", level: startOnCard ? "intermedio" : null, minutes: 45, consent: startOnCard, glp1, glp1Med: "semaglutida", glp1Dow: 1, country: country ?? "",
  }));
  const [dob, setDob] = useState<Dob>(startOnCard ? { d: 27, m: 1, y: 1999 } : { d: null, m: null, y: null });
  const [touchedDate, setTouchedDate] = useState(false);
  // Revisión UX 13 dic: país y unidades en una línea si ya los sabemos; "Continuar" dice qué falta en vez de quedar gris.
  const [locOpen, setLocOpen] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [parq, setParq] = useState<boolean[]>([false, false, false, false]);
  const [medOk, setMedOk] = useState(false);
  const [pending, start] = useTransition();

  // País sugerido por la zona horaria del navegador: solo en el cliente, después de hidratar.
  useEffect(() => {
    if (country) return;
    let tz = "";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* sin Intl */ }
    setO((x) => (x.country ? x : { ...x, country: countryFromTz(tz) }));
  }, [country]);

  // #358: en /empezar lo que trajo el anuncio o la landing (meta, GLP-1, plan) queda en las mismas cookies que usa /entrar,
  // para que la bienvenida y Mi plan lo encuentren después del registro.
  useEffect(() => {
    if (!anon) return;
    const set = (k: string, v: string, age: number) => { try { document.cookie = `${k}=${encodeURIComponent(v)}; path=/; max-age=${age}; samesite=lax`; } catch { /* sin cookies */ } };
    if (glp1) set("bb_programa", "glp1", 86400);
    if (initialGoal) set("bb_objetivo", initialGoal, 86400);
    if (intent) set(INTENT_COOKIE, encodeIntent(intent), INTENT_MAX_AGE);
  }, [anon]); // eslint-disable-line react-hooks/exhaustive-deps

  // #358: de vuelta del registro: las respuestas de /empezar (este navegador). Sin borrador, la bienvenida de siempre.
  const [autoSave, setAutoSave] = useState(false);
  useEffect(() => {
    if (!resume) return;
    const d = loadDraft<Draft>();
    if (!d) { setResuming(false); setStep(0); return; }
    setO((x) => ({ ...x, ...d.o, name: d.o.name || x.name, consent: true }));
    setDob(d.dob);
    setUnits(d.units);
    setParq(d.parq);
    setMedOk(d.medOk);
    setAutoSave(true);
  }, [resume]);

  const up = (p: Partial<Draft>) => setO((x) => {
    const n = { ...x, ...p };
    if (!touchedDate && (p.weight != null || p.goalWeight != null) && n.weight != null && n.goalWeight != null) n.goalDate = suggestDate(n.weight, n.goalWeight).date;
    return n;
  });

  const dobIso = dob.d && dob.m && dob.y ? `${dob.y}-${pad(dob.m)}-${pad(dob.d)}` : "";
  const age = dobIso ? ageOn(dobIso) : null;
  const thisYear = new Date().getFullYear();
  const daysInMonth = dob.m && dob.y ? new Date(dob.y, dob.m, 0).getDate() : 31;
  const setDobPart = (p: Partial<Dob>) => setDob((x) => {
    const n = { ...x, ...p };
    if (n.d && n.m && n.y) n.d = Math.min(n.d, new Date(n.y, n.m, 0).getDate());
    return n;
  });

  const parqYes = parq.some(Boolean);
  // Con una condición de salud el plan sale en principiante, sin borrar el nivel que eligió por si desmarca la casilla.
  const level = o.level && parqYes ? "principiante" : o.level;
  const full: Onboard | null = o.sex && dobIso && o.heightCm != null && o.weight != null && o.goalWeight != null && o.goalDate && level
    ? { ...o, sex: o.sex, dob: dobIso, heightCm: o.heightCm, weight: o.weight, goalWeight: o.goalWeight, level, voice: voiceForLevel(level), locale, units }
    : null;
  // Metas del resumen final (cálculo barato: no hace falta memorizarlo).
  const tg = (() => {
    if (!full) return null;
    const a = ageOn(full.dob);
    const base = targets({ kg: full.weight, heightCm: full.heightCm, age: a, sex: full.sex, mode: modeOf(full.goal), days: full.days, needPerWeek: needOf(full) });
    if (!full.glp1) return base;
    const g = glp1Targets({ kg: full.weight, goalKg: full.goalWeight, heightCm: full.heightCm, age: a, sex: full.sex });
    return { ...base, kcal: g.kcal, protein: g.protein };
  })();

  let minGoal = "";
  const goalErrRaw = o.weight != null && o.goalWeight != null && o.heightCm != null ? goalError({ goal: o.goal, weight: o.weight, goalWeight: o.goalWeight, heightCm: o.heightCm }, (kg) => { minGoal = fmtWeight(kg, units, locale, 0); return "{min}"; }) : null;
  const fix = o.weight != null && o.goalWeight != null && o.heightCm != null ? goalFix({ goal: o.goal, weight: o.weight, goalWeight: o.goalWeight, heightCm: o.heightCm }) : null;
  const goalErr = goalErrRaw && t(goalErrRaw, { min: minGoal });
  const pace = o.weight != null && o.goalWeight != null && o.goalDate && !goalErr ? paceFor({ goal: o.goal, weight: o.weight, goalWeight: o.goalWeight, goalDate: o.goalDate }) : null;
  const sug = o.weight != null && o.goalWeight != null ? suggestDate(o.weight, o.goalWeight) : null;
  const week = planWeek(0, scheduleFor(o.days), { equipment: o.equipment, level: level ?? "intermedio", minutes: o.minutes, ...(full ? bodyOf(full) : {}) });
  // En la beta el fin llega a medianoche del día siguiente: se muestra el último día con acceso (igual que el aviso de la tarjeta).
  const trialEnd = trialBeta && betaLastFree ? betaLastFree : trialEndsAt ? new Date(trialEndsAt).toLocaleDateString(dateLocale, { day: "numeric", month: "long" }) : null;
  const intentPlan = intent ? PLANS.find((p) => p.id === intent.plan) : null;
  const chargeDay = offerChargeAt ? new Date(offerChargeAt).toLocaleDateString(dateLocale, { day: "numeric", month: "long", timeZone: "America/Costa_Rica" }) : null;
  // #357: el resumen del plan del paso de la tarjeta. Con datos reales solo si los llenó en esta visita (al volver a la
  // bienvenida el borrador trae valores de ejemplo): si no, lo general que vale para todos.
  const fresh = !onboarded && Boolean(full);
  // 20 dic 2026: "Tu primer minuto con Coach Banana" antes de la tarjeta (con pago hoy). "pendiente" lo muestra; al
  // terminarlo o saltarlo aparece la tarjeta. Si ya lo hizo en este dispositivo, la tarjeta dice que el calentamiento está hecho.
  const [minute, setMinute] = useState<"pendiente" | "hecho" | "saltado">(firstMinute && payNow ? "pendiente" : "saltado");
  const [minuteDone, setMinuteDone] = useState(false);
  useEffect(() => { if (firstMinuteDone()) { setMinuteDone(true); setMinute((m) => (m === "pendiente" ? "hecho" : m)); } }, []);
  // 27 dic 2026: mientras la persona ve "Tu primer minuto", la pantalla de pago ya está montada y escondida: el formulario de
  // Stripe carga en ese rato y aparece listo. Antes empezaba a cargar recién al saltarlo (8 s de espera el 26 dic).
  // 30 dic 2026: con los 7 días gratis la tarjeta también va arriba (plan elegido y tarjeta; los pasos del cobro, debajo del botón).
  const upTop = payNow || !!socio;
  const payHidden = payNow && minute === "pendiente";
  // El formulario cuenta como visto cuando de verdad se ve, no mientras carga detrás del primer minuto.
  useEffect(() => { if (step === STEPS && cardStep && !(cardRequired && payHidden) && (payments || demo)) track("card_form_view", { where: "bienvenida" }); }, [step, cardStep, cardRequired, payHidden, payments, demo]);
  const firstDay = (() => {
    const opts = { equipment: o.equipment, level: level ?? "intermedio", minutes: o.minutes };
    const base = planWeek(0, scheduleFor(o.days), opts).find((d) => d.tpl);
    return base ? firstSessionDay(base, opts) : null;
  })();
  const exercisesLeft = firstDay?.exercises.length ?? 0;
  const payLabel = minuteDone ? t("Desbloquear mi entreno por {price} USD", { price: money2(todayPrice(choice)) }) : payNowLabel(choice, t);
  // El primer entreno que se ve antes de la tarjeta: con sus respuestas de esta visita o con las de su perfil, nunca de ejemplo.
  const firstWorkout: TrainSettings | null = fresh || demo ? { days: o.days, equipment: o.equipment, level: level ?? "intermedio", minutes: o.minutes } : train;
  const readyItems: ReadyItem[] = fresh && full ? [
    { icon: "barbell", title: t("{days} entrenos por semana de {min} min", { days: full.days, min: full.minutes }), detail: t("Tu primer entreno está listo para hoy.") },
    { icon: "target", title: t("Meta: {kg} para el {date}", { kg: wlabel(full.goalWeight, 0), date: new Date(`${full.goalDate}T12:00:00`).toLocaleDateString(dateLocale, { day: "numeric", month: "long" }) }), detail: t("Coach Banana ajusta tus pesos y tu ritmo cada semana.") },
    ...(tg && choice.plan === "completo" ? [{ icon: "food" as const, title: t("{kcal} kcal y {protein} g de proteína al día", { kcal: fmtNumber(tg.kcal, locale), protein: tg.protein }), detail: t("Tus comidas del día ya calculadas.") }] : []),
  ] : [
    { icon: "barbell", title: t("Tu plan de entreno ya está guardado"), detail: t("Tu primer entreno queda listo en cuanto empiezas.") },
    { icon: "target", title: t("Hecho para tu meta"), detail: t("Coach Banana ajusta tus pesos y tu ritmo cada semana.") },
  ];

  const stepOk = [
    true,
    o.name.trim().length > 0 && o.sex != null && age != null && age >= 18 && age <= 90 && o.heightCm != null && Boolean(o.country),
    o.weight != null && o.goalWeight != null && Boolean(o.goalDate) && !goalErr,
    o.level != null, true, true,
    Boolean(full) && !goalErr && o.consent && (!parqYes || medOk),
  ];
  const canNext = stepOk[step];
  const subOk: Partial<Record<Micro, boolean>> = { nombre: o.name.trim().length > 0, sexo: o.sex != null, nacimiento: age != null && age >= 18 && age <= 90, medidas: o.heightCm != null && Boolean(o.country) };
  const canGo = cur in subOk ? Boolean(subOk[cur]) : canNext;
  /** Lo que falta para seguir, en palabras (el botón ya no queda gris sin explicar por qué). */
  const missing: string[] = [
    [],
    [!o.name.trim() && t("tu nombre"), o.sex == null && t("tu sexo biológico"), age == null && t("tu fecha de nacimiento"), o.heightCm == null && t("tu estatura"), !o.country && t("tu país")],
    [o.weight == null && t("tu peso actual"), o.goalWeight == null && t("tu peso meta")],
    [o.level == null && t("tu nivel")], [], [],
    [parqYes && !medOk && t("confirmar que hablarás con tu médico"), !o.consent && t("marcar la autorización de tus datos"), (!full || goalErr) && t("un dato de tu plan")],
  ][step]?.filter((x): x is string => Boolean(x)) ?? [];
  const subMissing: Partial<Record<Micro, string>> = { nombre: t("tu nombre"), sexo: t("tu sexo biológico"), nacimiento: t("tu fecha de nacimiento"), medidas: o.country ? t("tu estatura") : t("tu país") };
  if (cur in subMissing && !canGo) missing.splice(0, missing.length, subMissing[cur]!);
  const missingLine = step === 2 && goalErr ? t("Revisa tu peso meta.") : missing.length ? t("Te falta: {lista}.", { lista: missing.length > 1 ? `${missing.slice(0, -1).join(", ")} ${t("y")} ${missing[missing.length - 1]}` : missing[0] }) : null;
  const tryNext = (fn: () => void) => { if (canGo) { fn(); return; }
    // Ningún botón se queda mudo: si en el último paso falta un dato de otra pantalla, vuelve a esa pantalla.
    const back = step === STEPS - 1 && (!full || goalErr) ? [1, 2, 3].find((s) => !stepOk[s]) : undefined;
    if (back != null) {
      const f = back === 1 && anon ? Math.max(0, (MICRO_FLOW[1] as readonly Micro[]).findIndex((m) => subOk[m] === false)) : 0;
      go(back, f); setShowMissing(true); return;
    }
    setShowMissing(true);
    // Lleva a lo que falta: en el último paso la autorización queda bajo el pliegue y alguien tocó 8 veces "Ver mi plan" (30 dic 2026).
    window.requestAnimationFrame(() => document.querySelector("[data-falta]")?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  };

  // "Crear mi plan" lleva primero a la oferta de la tarjeta (opcional). El perfil se guarda al dejarla lista o al seguir sin
  // tarjeta. #269: con la tarjeta obligatoria, el perfil se guarda antes de ese paso.
  function next() {
    // #358: sin cuenta, el plan queda en este navegador y se muestra listo; el registro viene después.
    setMedNote(parqYes);
    if (anon) {
      if (!full) return;
      saveDraft({ o: { ...o, consent: true }, dob, units, parq, medOk });
      track("plan_ready_view", { goal: full.goal });
      go(STEPS);
      return;
    }
    if (cardRequired && !saved) {
      if (!full) return;
      setErr(null);
      start(async () => {
        const r = await safeAction(completeOnboarding(full));
        if (!r.ok) return setErr(t(r.error ?? "No se pudo guardar tu plan. Intenta de nuevo."));
        setProfileSaved(true);
        clearDraft();
        // #348: la cuenta quedó creada con su perfil. Meta la cuenta como registro aquí, antes de la tarjeta.
        trackOnce("profile_done", { goal: full.goal });
        go(STEPS);
      });
      return;
    }
    if (cardOffer && !saved) { go(STEPS); return; }
    finish();
  }
  /** Se guarda el plan antes de crear el pago: si la verificación del banco sale de la página, no se pierde. */
  async function saveBeforePay(): Promise<boolean> {
    if (profileSaved) return true;
    if (!full) return false;
    setErr(null);
    const r = await safeAction(completeOnboarding(full));
    if (!r.ok) { setErr(t(r.error ?? "No se pudo guardar tu plan. Intenta de nuevo.")); return false; }
    clearDraft();
    return true;
  }

  function finish(card?: CardSaved) {
    if (!full && !profileSaved) return;
    setErr(null);
    start(async () => {
      if (!profileSaved && full) {
        const r = await safeAction(completeOnboarding(full));
        if (!r.ok) return setErr(t(r.error ?? "No se pudo guardar tu plan. Intenta de nuevo."));
        clearDraft();
      }
      if (card) {
        setSaved(card);
        track("card_saved", { step: cardRequired ? "card" : "trial", demo: Boolean(card.demo), outcome: card.outcome ?? "demo", where: "bienvenida" });
      }
      // Una sola vez por cuenta: aquí, al terminar la bienvenida (la pantalla final no lo repite).
      trackOnce("onboarding_done", { goal: full?.goal ?? o.goal, trial: Boolean(trialEnd) || cardRequired, card: cardRequired });
      // Embudo (5 nov): la mitad llegaba a Hoy y no abría el entreno. Ahora se le pregunta "¿Entrenamos ahora?".
      // #357: con pago desde el día 1, la primera pantalla confirma el pago (recibo, garantía) antes de entrenar.
      router.replace(demo ? "/app?primera=1" : payNow && card && card.outcome !== "rechazado" ? "/app/primer-entreno?pago=1" : card?.outcome === "prueba" ? "/app/primer-entreno?prueba=1" : "/app/primer-entreno");
      router.refresh();
    });
  }

  // #358: con el borrador ya cargado, se guarda el perfil y sigue igual que al tocar "Crear mi plan" en el paso 6.
  useEffect(() => {
    if (!autoSave) return;
    setAutoSave(false);
    if (!full || !canNext) { setResuming(false); return; }
    next();
  }, [autoSave]); // eslint-disable-line react-hooks/exhaustive-deps
  // Si el guardado falló, se muestra el paso 6 con el error para reintentar.
  useEffect(() => { if (err) setResuming(false); }, [err]);
  useEffect(() => { if (resuming && step === STEPS) setResuming(false); }, [resuming, step]);

  if (anon && step === STEPS && full && tg) {
    return <AnonPlanReady locale={locale} units={units} full={full} tg={tg} week={week} pace={pace} priceLine={priceLine} freeDays={freeDays} proof={proof} saveHere={saveHere} caloriesFirst={adPromise === "comida"} onBack={() => go(6)} />;
  }

  if (resuming) {
    return (
      <main className="min-h-dvh bg-paper grid place-items-center px-6 text-center" aria-busy="true">
        <div className="animate-rise">
          <span className="mx-auto grid place-items-center size-20 rounded-[1.75rem] bg-banana-soft text-banana-ink"><MonkeyBanana className="size-12" /></span>
          <p className="mt-5 text-xl font-extrabold text-ink">{t("Guardando tu plan")}</p>
          <p className="mt-1 text-muted">{t("Un segundo, ya casi.")}</p>
          <CircleNotch weight="bold" className="mx-auto mt-5 size-6 animate-spin text-muted" />
        </div>
      </main>
    );
  }

  if (step === TOTAL && full && tg) {
    const chargeAt = saved?.charge?.chargeAt ?? (saved ? offerChargeAt ?? new Date(Date.now() + 7 * DAY_MS).toISOString() : null);
    const savedPromo = saved?.charge ? saved.charge.promo : choice.billing === "mes";
    const savedAmount = saved?.charge?.amount ?? (savedPromo ? promoPrice(choice.plan) : PLANS.find((p) => p.id === choice.plan)!.price[choice.billing]);
    return (
      <>
      {/* #195: sin el paso "Instala tu LinkApp" antes del primer entreno: sacaba a la gente de Instagram y no volvía.
          Se ofrece en Hoy (InstallCard) desde el primer entreno guardado. */}
      <main className="min-h-dvh bg-paper grid place-items-center px-6 py-10 text-center">
        <Confetti />
        <div className="max-w-md w-full animate-rise">
          <span className="mx-auto grid place-items-center size-24 rounded-[2rem] bg-banana-soft text-banana-ink"><MonkeyBanana className="size-16" /></span>
          <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink text-balance">{t("¡Tu plan está listo, {name}!", { name: full.name.trim().split(" ")[0] })}</h1>
          <p className="mt-2 text-muted text-pretty">{nutrition ? t("Calculado para ti. Se ajusta solo cada semana con tu peso real.") : t("Calculado para ti. Tus cargas suben solas cuando dominas el rango.")}</p>
          {saved && chargeAt ? (
            <p className="mt-5 rounded-2xl bg-peel/10 px-4 py-3 text-sm font-semibold text-ink text-pretty">
              {t(savedPromo ? "Tu tarjeta quedó lista. Hoy no te cobramos. El {day} se cobran {price}, tu primer mes con 50 % de descuento, salvo que canceles antes desde Mi plan. Te avisamos 2 días antes." : "Tu tarjeta quedó lista. Hoy no te cobramos. El {day} se cobran {price}, salvo que canceles antes desde Mi plan. Te avisamos 2 días antes.", { day: new Date(chargeAt).toLocaleDateString(dateLocale, { day: "numeric", month: "long" }), price: money2(savedAmount) })}
            </p>
          ) : trialEnd && (
            <p className="mt-5 rounded-2xl bg-peel/10 px-4 py-3 text-sm font-semibold text-ink text-pretty">
              {trialBeta ? `Eres de los primeros en Banana Burn: tienes todo incluido gratis hasta el ${trialEnd}. Todavía no guardaste una tarjeta, así que no hay cobros${betaFirstPaid ? `; desde el ${betaFirstPaid} la app se paga y te avisaremos antes` : ""}.` : t("Tu prueba gratis de {n} días ya empezó: tienes todo incluido hasta el {day}, sin tarjeta.", { n: TRIAL_DAYS, day: trialEnd })}
            </p>
          )}
          <div className="mt-6 grid grid-cols-2 gap-3 text-left">
            {([...(nutrition ? [[<BananaFlame key="k" className="size-5 text-ember-ink" />, tg.kcal.toLocaleString("es-419"), t("kcal al día")], [<Egg key="p" weight="duotone" className="size-5 text-banana-ink" />, `${tg.protein} g`, t("proteína al día")]] as const : [[<Timer key="m" weight="duotone" className="size-5 text-ember-ink" />, `${full.minutes} min`, t("por sesión")], [<PersonSimpleRun key="l" weight="duotone" className="size-5 text-banana-ink" />, t(full.level.charAt(0).toUpperCase() + full.level.slice(1)), t("tu nivel")]] as const), [<Barbell key="d" weight="duotone" className="size-5 text-banana-ink" />, t("{n} días", { n: full.days }), t("por semana")], [<Target key="g" weight="duotone" className="size-5 text-peel" />, wlabel(full.goalWeight), new Date(full.goalDate + "T12:00:00").toLocaleDateString(dateLocale, { day: "numeric", month: "short", year: "numeric" })]] as const).map(([e, v, l], i) => (
              <div key={l} className="card p-4 transition-[opacity,translate] duration-300 ease-[cubic-bezier(.23,1,.32,1)] starting:opacity-0 starting:translate-y-2" style={{ transitionDelay: `${150 + i * 60}ms` }}><span className="grid place-items-center size-9 rounded-xl bg-cream">{e}</span><p className="mt-1 text-2xl font-extrabold text-ink tabular-nums">{v}</p><p className="text-xs font-semibold text-muted">{l}</p></div>
            ))}
          </div>
          {demo && <p className="mt-4 text-sm text-banana-ink">{t("Modo demo: no se guardó nada.")}</p>}
          <FunnelTracker />
          <button data-cta="bienvenida-hoy" onClick={() => { router.replace("/app"); router.refresh(); }} className="btn-primary w-full h-14 mt-8 text-base">{t("Ver mi primer entreno")} <ArrowRight className="size-5" /></button>
          {intent && intentPlan && !saved && (
            <button data-cta="bienvenida-activar" onClick={() => router.replace(intentPath(intent))} className="tap mt-4 w-full text-sm font-semibold text-muted underline underline-offset-4 transition-colors duration-150 hover:text-ink">
              {trialEnd ? t("¿Ya te decidiste? Activa {plan} desde hoy", { plan: planName(intentPlan.name, locale) }) : t("Activar {plan}", { plan: planName(intentPlan.name, locale) })}
            </button>
          )}
        </div>
      </main>
      </>
    );
  }

  return (
    <main data-own-safe-top className="min-h-dvh bg-paper flex flex-col">
      <header className="px-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="mx-auto max-w-md flex items-center justify-between h-12">
          {(step > 0 || sub > 0) && !(onboarded && step === STEPS) ? <button onClick={back} className="pressable grid place-items-center size-11 rounded-full bg-white border border-line" aria-label={t("Atrás")}><ArrowLeft weight="bold" className="size-5" /></button> : <Logo small />}
          <span className="text-sm font-bold text-muted tabular-nums">{t("{n} de {total}", { n: pos + 1, total: TOTAL })}</span>
        </div>
        <div className="mx-auto max-w-md mt-2 h-1.5 rounded-full bg-line overflow-hidden" role="progressbar" aria-label={t("Progreso")} aria-valuemin={1} aria-valuemax={TOTAL} aria-valuenow={pos + 1}><div className="h-full w-full bg-ink rounded-full origin-left transition-transform duration-300 ease-[cubic-bezier(.23,1,.32,1)]" style={{ transform: `scaleX(${(pos + (sub + 1) / flow.length) / TOTAL})` }} /></div>
      </header>

      <section key={`${step}-${sub}`} className={`flex-1 px-5 py-8 transition-[opacity,translate] duration-250 ease-[cubic-bezier(.23,1,.32,1)] starting:opacity-0 ${dir > 0 ? "starting:translate-x-6" : "starting:-translate-x-6"} motion-reduce:starting:translate-x-0`}>
        <div className="mx-auto max-w-md space-y-6">
          {step === 0 && cur === "edad" && (<>
            <h1 className="text-3xl font-extrabold tracking-tight text-ink text-balance">{promise(adPromise ?? "neutra")}</h1>
            {/* 31 dic: 6 de cada 10 se iban de aquí. Con el anuncio de la comida se ve lo mismo que en el video: el plato y sus calorías. */}
            {adPromise === "comida" ? <PlatoAnuncio t={t} /> : <ExerciseExample t={t} />}
            <div role="group" aria-labelledby="edad">
              {/* 1 ene: con "¿Y cuántas te tocan a ti al día?" y "unos 3 minutos" pasaba menos gente (3 de 15 contra 19 de 45). */}
              <h2 id="edad" className="text-xl font-extrabold text-ink">{t("Empieza con tu edad")}</h2>
              <div className="mt-3 grid grid-cols-2 gap-3">
                {AGE_BANDS.map(([lo, hi]) => (
                  <a key={lo} href={ageHref ? ageHref.replace("__EDAD__", String(lo)) : "#"} aria-current={band === lo || undefined}
                    onClick={(e) => { e.preventDefault(); setBand(lo); window.setTimeout(adv, 180); }}
                    className={`pressable grid ${adPromise === "comida" ? "h-16" : "h-24"} place-items-center rounded-3xl border-2 text-2xl font-extrabold text-ink tabular-nums transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-[.98] ${band === lo ? "border-ink bg-banana" : "border-line bg-white"}`}>
                    {lo === 50 ? t("50 o más") : t("{a} a {b}", { a: lo, b: hi })}
                  </a>
                ))}
              </div>
            </div>
            <p className="flex items-center gap-2 text-sm font-semibold text-body"><CheckCircle weight="duotone" className="size-5 shrink-0 text-peel" />{freeDays ? t("{n} días gratis. Hoy no pagas nada.", { n: freeDays }) : t("Ves tu plan antes de pagar.")}</p>
          </>)}

          {step === 0 && cur === "main" && (<>
            <div><h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("¿Qué quieres lograr?")}</h1><p className="mt-2 text-muted text-pretty">{anon ? t("Tu plan cambia según tu meta.") : t("Tu plan de entreno y comida cambia según tu meta.")}</p></div>
            <div className="space-y-3">
              {GOALS.map((g) => <Choice key={g.id} on={goalPicked && o.goal === g.id} icon={GOAL_ICON[g.id]} img={anon ? GOAL_IMG[g.id] : undefined} t={t(g.t)} d={t(g.d)}
                href={anon && goalHref ? goalHref.replace("__GOAL__", g.id) : undefined}
                onClick={() => {
                  up({ goal: g.id });
                  setGoalPicked(true);
                  // Un toque basta: en /empezar la meta avanza sola a la pregunta 2 (salvo que marque GLP-1, que pide más datos aquí).
                  if (anon && !o.glp1) setTimeout(adv, 220);
                }} />)}
            </div>
            <div className={`rounded-3xl border-2 p-4 ${o.glp1 ? "border-ink bg-white" : "border-dashed border-line"}`}>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={o.glp1} onChange={(e) => up({ glp1: e.target.checked })} className="size-5 shrink-0 accent-ink" />
                <span><span className="flex items-center gap-1.5 font-extrabold text-ink"><Syringe weight="duotone" className="size-5 text-banana-ink" />{t("Estoy en tratamiento con GLP‑1")}</span><span className="block text-sm text-muted">{t("Ozempic, Wegovy, Mounjaro, Zepbound o Saxenda, recetado por tu médico")}</span></span>
              </label>
              {o.glp1 && (
                <div className="mt-4 space-y-3 transition-[opacity,translate] duration-200 ease-[cubic-bezier(.23,1,.32,1)] starting:opacity-0 starting:-translate-y-1">
                  <p className="text-sm text-body text-pretty"><b>Banana Shield</b> {t("ajusta tu plan: más proteína, fuerza como prioridad y modo suave en días de náusea, para que pierdas grasa y no músculo.")} {t("Está incluido en {plan}", { plan: planName(COMPLETO.name, locale) })}{trialEnd ? t("; en tu prueba gratis lo tienes hasta el {day}", { day: trialEnd }) : ""}.{!nutrition ? ` ${t("Tu plan actual, Entreno, no lo incluye.")}` : intent?.plan === "entreno" ? ` ${t("El plan que elegiste, Entreno, no lo incluye después de la prueba.")}` : ""}</p>
                  <label className="block"><span className="text-sm font-bold text-ink">{t("Medicamento")}</span>
                    <select value={o.glp1Med} onChange={(e) => up({ glp1Med: e.target.value as Onboard["glp1Med"] })} className="input h-12 mt-1">{MEDS.map((m) => <option key={m.id} value={m.id}>{m.n} ({m.ex})</option>)}</select></label>
                  <label className="block"><span className="text-sm font-bold text-ink">{t("Día de inyección")}</span>
                    <select value={o.glp1Dow ?? -1} onChange={(e) => up({ glp1Dow: Number(e.target.value) < 0 ? null : Number(e.target.value) })} className="input h-12 mt-1">
                      <option value={-1}>{t("No es semanal (diario u oral)")}</option>{[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{dayName(d, locale)}</option>)}</select></label>
                </div>
              )}
            </div>
          </>)}

          {step === 0 && cur === "identA" && (
            <Ident kicker={t("Pregunta rápida: ¿te pasa esto?")} quote={t("Llego al gym y no sé qué hacer, así que copio lo que hace el de al lado.")} yes={t("Sí, me pasa")} no={t("No mucho")}
              onPick={(v) => { setIdent((x) => ({ ...x, a: v })); window.setTimeout(adv, 180); }} />
          )}

          {step === 1 && (<>
            <div><h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("Cuéntame de ti")}</h1><p className="mt-2 text-muted">{cur === "nombre" ? t("Así te llama Coach Banana en tu plan.") : cur === "sexo" && o.name.trim() ? t("Mucho gusto, {name}. Con esto estimamos cuánta energía gastas al día.", { name: o.name.trim().split(" ")[0] }) : t("Con esto estimamos cuánta energía gastas al día.")}</p></div>
            {show("nombre") && <label className="block"><span className="text-sm font-bold text-ink">{t("¿Cómo te llamas?")}</span><input value={o.name} onChange={(e) => up({ name: e.target.value })} className="input mt-1.5 h-14 text-lg" autoComplete="given-name" autoFocus={cur === "nombre"} onKeyDown={(e) => { if (e.key === "Enter" && cur === "nombre" && o.name.trim()) adv(); }} /></label>}
            {show("sexo") && <div role="group" aria-labelledby="sexo"><span id="sexo" className="text-sm font-bold text-ink">{t("Sexo biológico")}</span><div className="mt-1.5 grid grid-cols-2 gap-2">{([["m", "Hombre"], ["f", "Mujer"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => { up({ sex: k }); if (cur === "sexo") window.setTimeout(adv, 220); }} className={`pressable h-14 rounded-2xl border-2 font-bold transition-[background-color,border-color,color,transform] ${o.sex === k ? "border-ink bg-banana text-ink" : "border-line bg-white text-muted"}`} aria-pressed={o.sex === k}>{t(l)}</button>)}</div></div>}
            {show("nacimiento") && <fieldset>
              <legend className="text-sm font-bold text-ink">{t("Fecha de nacimiento")}</legend>
              <div className="mt-1.5 grid grid-cols-[1fr_1.6fr_1.2fr] gap-2">
                <select aria-label={t("Día")} value={dob.d ?? ""} onChange={(e) => setDobPart({ d: Number(e.target.value) || null })} className={SELECT} autoComplete="bday-day">
                  <option value="" disabled>{t("Día")}</option>{Array.from({ length: daysInMonth }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                </select>
                <select aria-label={t("Mes")} value={dob.m ?? ""} onChange={(e) => setDobPart({ m: Number(e.target.value) || null })} className={SELECT} autoComplete="bday-month">
                  <option value="" disabled>{t("Mes")}</option>{monthNames(locale).map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
                <select aria-label={t("Año")} value={dob.y ?? ""} onChange={(e) => setDobPart({ y: Number(e.target.value) || null })} className={SELECT} autoComplete="bday-year">
                  <option value="" disabled>{t("Año")}</option>{birthYears(band, thisYear).map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
              {age != null && <span className={`mt-1 block text-xs ${age < 18 ? "font-semibold text-bad" : "text-muted"}`} role={age < 18 ? "alert" : undefined}>{age < 18 ? t("Banana Burn es para personas mayores de 18 años.") : t("{n} años", { n: age })}</span>}
            </fieldset>}
            {show("medidas") && <>
            {o.country && !locOpen && COUNTRIES.some(([c]) => c === o.country) ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-cream px-4 py-3 text-sm">
                <span className="text-body"><b className="text-ink">{(() => { const c = COUNTRIES.find(([k]) => k === o.country)!; return countryName(c[0], c[1], locale); })()}</b> · {t(imperial ? "lb y ft/in" : "kg y cm")}</span>
                <button type="button" onClick={() => setLocOpen(true)} className="tap font-bold text-ink underline underline-offset-4">{t("Cambiar")}</button>
              </div>
            ) : (<>
            <label className="block"><span className="text-sm font-bold text-ink">{t("¿Dónde vives?")}</span><select value={o.country ?? ""} onChange={(e) => up({ country: e.target.value })} className="input mt-1.5 h-14 text-lg" autoComplete="country"><option value="" disabled>{t("Elige tu país")}</option>{COUNTRIES.map(([c, n]) => <option key={c} value={c}>{countryName(c, n, locale)}</option>)}</select><span className="mt-1 block text-xs text-muted">{t("Para tu horario, tus recordatorios y comidas de tu país.")}</span></label>
            <div role="group" aria-labelledby="unidades"><span id="unidades" className="text-sm font-bold text-ink">{t("Unidades")}</span><div className="mt-1.5 grid grid-cols-2 gap-2">{([["metric", "kg y cm"], ["imperial", "lb y ft/in"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setUnits(k)} className={`pressable h-12 rounded-2xl border-2 font-bold transition-[background-color,border-color,color,transform] ${units === k ? "border-ink bg-banana text-ink" : "border-line bg-white text-muted"}`} aria-pressed={units === k}>{t(l)}</button>)}</div></div>
            </>)}
            {imperial ? (
              <fieldset><legend className="text-sm font-bold text-ink">{t("Estatura")}</legend>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <select aria-label={t("Pies")} value={o.heightCm != null ? cmToFtIn(o.heightCm).ft : ""} onChange={(e) => { const ft = Number(e.target.value); if (ft) up({ heightCm: ftInToCm(ft, o.heightCm != null ? cmToFtIn(o.heightCm).in : 0) }); }} className={SELECT}>
                    <option value="" disabled>ft</option>{[4, 5, 6, 7].map((ft) => <option key={ft} value={ft}>{ft} ft</option>)}
                  </select>
                  <select aria-label={t("Pulgadas")} value={o.heightCm != null ? cmToFtIn(o.heightCm).in : ""} onChange={(e) => up({ heightCm: ftInToCm(o.heightCm != null ? cmToFtIn(o.heightCm).ft : 5, Number(e.target.value)) })} className={SELECT}>
                    <option value="" disabled>in</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{i} in</option>)}
                  </select>
                </div>
              </fieldset>
            ) : (
            <div><label htmlFor="estatura" className="text-sm font-bold text-ink">{t("Estatura")}</label><div className="mt-1.5"><Num id="estatura" label={t("Estatura en centímetros")} value={o.heightCm} onChange={(n) => up({ heightCm: n })} step={1} unit="cm" min={130} max={220} d={0} hint={170} less={t("Menos")} more={t("Más")} /></div>
              <p className="mt-1.5 text-xs text-muted">{t("Toca el número para escribirlo, o ajusta con − y +.")}</p></div>
            )}
            </>}
          </>)}

          {step === 2 && (<>
            <div><h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("Tu punto de partida")}</h1><p className="mt-2 text-muted">{t("Pésate en la mañana si puedes. Si no, un aproximado sirve.")}</p></div>
            <div data-falta={o.weight == null || undefined}><label htmlFor="peso" className="text-sm font-bold text-ink">{t("Peso actual")}</label><div className="mt-1.5">{imperial ? <Num id="peso" label={t("Peso actual en libras")} value={o.weight != null ? Math.round(kgToLb(o.weight)) : null} onChange={(n) => up({ weight: Math.round(lbToKg(n) * 10) / 10 })} step={1} unit="lb" min={90} max={550} d={0} hint={Math.round(kgToLb(weightHint(o.heightCm)))} range={[90, 350]} less={t("Menos")} more={t("Más")} /> : <Num id="peso" label={t("Peso actual en kilos")} value={o.weight} onChange={(n) => up({ weight: n })} step={1} unit="kg" min={40} max={250} hint={weightHint(o.heightCm)} range={[40, 160]} less={t("Menos")} more={t("Más")} />}</div>
              <p className="text-xs text-muted">{t("Toca el número para escribirlo, desliza la barra o mantén presionado + o −.")}</p></div>
            <div data-falta={o.goalWeight == null || Boolean(goalErr) || undefined}><label htmlFor="meta" className="text-sm font-bold text-ink">{t("Peso meta")}</label>
              {o.weight != null && o.heightCm != null && (() => {
                const w = o.weight, show = (kg: number) => (imperial ? Math.round(kgToLb(kg)) : kg), u = imperial ? "lb" : "kg";
                const picks = goalPicks({ goal: o.goal, weight: w, heightCm: o.heightCm });
                return picks.length > 0 && <div role="group" aria-label={t("Metas sugeridas")} className="mt-1.5 grid grid-cols-3 gap-2">{picks.map((kg) => {
                  const diff = Math.round(Math.abs(show(kg) - show(w)) * 10) / 10;
                  return <button key={kg} type="button" aria-pressed={o.goalWeight === kg} onClick={() => up({ goalWeight: kg })} className={`pressable min-h-16 rounded-2xl border-2 px-1 py-2 text-center transition-[background-color,border-color,transform] ${o.goalWeight === kg ? "border-ink bg-banana" : "border-line bg-white"}`}>
                    <span className="block text-lg font-extrabold leading-tight text-ink tabular-nums">{nf(show(kg), show(kg) % 1 ? 1 : 0)} {u}</span>
                    <span className="block text-xs font-semibold text-ink/70">{diff === 0 ? t("Mantener") : t(kg < w ? "Bajar {n}" : "Subir {n}", { n: `${nf(diff, diff % 1 ? 1 : 0)} ${u}` })}</span>
                  </button>;
                })}</div>;
              })()}
              <div className="mt-2">{imperial ? <Num id="meta" label={t("Peso meta en libras")} value={o.goalWeight != null ? Math.round(kgToLb(o.goalWeight)) : null} onChange={(n) => up({ goalWeight: Math.round(lbToKg(n) * 10) / 10 })} step={1} unit="lb" min={90} max={550} d={0} hint={o.weight != null ? Math.round(kgToLb(o.weight)) : 165} less={t("Menos")} more={t("Más")} /> : <Num id="meta" label={t("Peso meta en kilos")} value={o.goalWeight} onChange={(n) => up({ goalWeight: n })} step={1} unit="kg" min={40} max={250} hint={o.weight ?? weightHint(o.heightCm)} less={t("Menos")} more={t("Más")} />}</div>
              {goalErr && <div role="alert" className="mt-2 rounded-3xl bg-bad/10 p-4 text-sm font-semibold text-bad"><p>{goalErr}</p>
              {fix && <button type="button" onClick={() => up(fix)} className="pressable mt-3 min-h-11 rounded-full bg-white px-4 py-2 font-bold text-ink">{fix.goal !== o.goal ? t("Cambiar a Ganar fuerza con meta de {kg}", { kg: wlabel(fix.goalWeight, 0) }) : t("Usar {kg}", { kg: wlabel(fix.goalWeight, 0) })}</button>}
            </div>}
              <p className="mt-1.5 text-xs text-muted">{t(o.goal === "fuerza" ? "Puede ser igual o mayor a tu peso actual." : o.goal === "recomp" ? "En recomposición suele quedar cerca de tu peso actual." : "Elige una meta o escribe la tuya. La puedes cambiar después.")}</p></div>
            <div><span className="text-sm font-bold text-ink">{t("¿Para cuándo?")}</span>
              {o.goalDate ? (
                <label className="relative mt-1.5 flex h-14 cursor-pointer items-center justify-between rounded-2xl border-2 border-line bg-white px-4">
                  <span className="text-lg font-bold text-ink">{new Date(o.goalDate + "T12:00:00").toLocaleDateString(dateLocale, { day: "numeric", month: "long", year: "numeric" })}</span>
                  <span className="text-sm font-bold text-ink underline underline-offset-4">{t("Cambiar")}</span>
                  <input type="date" aria-label={t("Fecha meta")} value={o.goalDate} min={iso(new Date())} onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* sin selector */ } }} onChange={(e) => { if (!e.target.value) return; setTouchedDate(true); up({ goalDate: e.target.value }); }} className="absolute inset-0 size-full cursor-pointer opacity-0" />
                </label>
              ) : <p className="mt-1.5 rounded-2xl bg-cream px-4 py-3 text-sm text-muted">{t("Escribe tu peso actual y tu meta, y te sugerimos una fecha realista.")}</p>}
            </div>
            {!goalErr && pace && (
              <div className={`rounded-3xl p-4 ${pace.tooFast ? "bg-ember/10" : "bg-peel/10"}`}>
                <p className={`flex items-center gap-1.5 font-extrabold ${pace.tooFast ? "text-ember-ink" : "text-peel"}`}>{pace.tooFast ? <Warning weight="duotone" className="size-5 shrink-0" /> : <CheckCircle weight="duotone" className="size-5 shrink-0" />}{t(pace.title)}{pace.direction !== "mantiene" && (imperial ? t(": {n} lb por semana", { n: fmtNumber(kgToLb(pace.kgPerWeek), locale, 1, 1) }) : `: ${nf(pace.kgPerWeek, 2)} kg por semana`)}</p>
                <p className="mt-1 text-sm text-body">{t(pace.body)}{pace.tooFast && sug ? ` ${t("Te recomiendo el {day}.", { day: new Date(sug.date + "T12:00:00").toLocaleDateString(dateLocale, { day: "numeric", month: "long" }) })}` : ""}</p>
                {pace.tooFast && sug && <button type="button" onClick={() => { setTouchedDate(false); up({ goalDate: sug.date }); }} className="mt-3 chip h-8 bg-white text-ink">{t("Usar fecha recomendada")}</button>}
              </div>
            )}
          </>)}

          {step === 3 && cur === "main" && (<>
            <div>{anon && <p className="mb-1 text-sm font-bold text-banana-ink">{t("Tu plan de entreno, con el peso exacto de cada serie")}</p>}<h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("¿Cuánta experiencia tienes?")}</h1><p className="mt-2 text-muted">{anon ? t("Así Coach Banana elige tus ejercicios y tus pesos desde la primera serie. No hay respuesta mala.") : t("Ajustamos ejercicios, series y descansos a tu nivel.")}</p></div>
            <div className="space-y-3">
              <Choice on={o.level === "principiante"} onClick={() => pickAndGo({ level: "principiante" })} icon={<WeekIcon name="plant" />} img={anon ? LEVEL_IMG.principiante : undefined} t={t("Principiante")} d={t("Nunca o casi nunca he entrenado con pesas. Te lo explicamos paso a paso.")} />
              <Choice on={o.level === "intermedio"} onClick={() => pickAndGo({ level: "intermedio" })} icon={<Banana />} img={anon ? LEVEL_IMG.intermedio : undefined} t={t("Intermedio")} d={t("Entreno hace meses y conozco los básicos")} />
              <Choice on={o.level === "avanzado"} onClick={() => pickAndGo({ level: "avanzado" })} icon={<Gorilla />} img={anon ? LEVEL_IMG.avanzado : undefined} t={t("Avanzado")} d={t("Más de 2 años entrenando en serio")} />
            </div>
          </>)}

          {step === 3 && cur === "identB" && (
            <Ident kicker={t("¿Te identificas?")} quote={t("Empiezo con muchas ganas y a las dos semanas lo dejo.")} yes={t("Sí, soy yo")} no={t("No es mi caso")}
              onPick={(v) => { setIdent((x) => ({ ...x, b: v })); window.setTimeout(adv, 180); }} />
          )}

          {step === 3 && cur === "constancia" && (
            <Trust kicker={t("Coach Banana")}
              title={ident.b ? t("No es falta de ganas: es falta de un plan.") : t("Lo que te mantiene entrenando es saber qué hacer.")}
              body={t("Cuando cada día sabes qué ejercicio toca, con cuánto peso y cuántas repeticiones, no tienes que decidir nada: solo hacerlo. Eso es tu plan, y Coach Banana lo ajusta cada semana según cómo te fue.")} />
          )}

          {step === 4 && cur !== "foto" && (<>
            {show("dias") ? <div><h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("¿Cuántos días puedes entrenar?")}</h1><p className="mt-2 text-muted">{t("Sé realista: es mejor 4 días siempre que 6 a veces.")}</p></div>
              : <div><h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("¿Cuánto tiempo por sesión?")}</h1><p className="mt-2 text-muted">{t("Tus {n} días, con el tiempo que de verdad tienes.", { n: o.days })}</p></div>}
            {show("dias") && <div className="grid grid-cols-4 gap-2">{[3, 4, 5, 6].map((n) => <button key={n} type="button" onClick={() => { up({ days: n }); if (cur === "dias") window.setTimeout(adv, 220); }} className={`pressable h-20 rounded-3xl border-2 text-3xl font-extrabold tabular-nums transition-[background-color,border-color,color,transform] ${o.days === n ? "border-ink bg-banana text-ink" : "border-line bg-white text-muted"}`} aria-pressed={o.days === n}>{n}</button>)}</div>}
            {show("minutos") && <><div>{cur === "main" && <p className="text-sm font-bold text-ink mb-2">{t("¿Cuánto tiempo por sesión?")}</p>}<div className="grid grid-cols-5 gap-2">{[15, 20, 30, 45, 60].map((n) => <button key={n} type="button" onClick={() => up({ minutes: n })} className={`pressable h-14 rounded-2xl border-2 font-extrabold tabular-nums transition-[background-color,border-color,color,transform] ${o.minutes === n ? "border-ink bg-banana text-ink" : "border-line bg-white text-muted"}`} aria-pressed={o.minutes === n}>{n}<span className="text-xs font-bold"> min</span></button>)}</div>
              <p className="mt-2 text-xs text-muted">{t("¿Un día sin tiempo? Siempre tendrás entrenos exprés de 10 minutos.")}</p></div>
            <div className="card p-4">
              <p className="text-sm font-bold text-ink mb-2">{t("Así se vería tu semana")}</p>
              <ul className="space-y-1.5">{week.map((d) => <li key={d.dow} className="flex items-center justify-between text-sm"><span className="w-20 font-semibold text-muted capitalize">{dayName(d.dow, locale)}</span><span className={`flex-1 flex items-center gap-2 font-bold ${d.tpl ? "text-ink" : "text-faint"}`}><WeekIcon name={d.icon} className="size-4 shrink-0" />{t(d.name)}</span>{d.tpl && <span className="text-xs text-muted tabular-nums">~{d.mins} min</span>}</li>)}</ul>
            </div>
            </>}
          </>)}

          {/* 29 dic 2026 (como BitePal y Cal AI): lo que hace distinta a la app, probado con el dedo antes de pedir los datos del cuerpo. */}
          {step === 4 && cur === "foto" && (<>
            <div><h1 className="text-3xl font-extrabold tracking-tight text-ink text-balance">{t("¿Y tu comida? Solo tómale una foto")}</h1><p className="mt-2 text-muted text-pretty">{t("Ves sus calorías y macros en segundos, sin buscar alimento por alimento.")}</p></div>
            <FotoEjemplo t={t} where="empezar" />
            <p className="flex items-start gap-2 text-sm font-semibold text-body"><CheckCircle weight="duotone" className="size-5 shrink-0 text-peel" />{t("Viene en el plan Entreno + Nutrición. Al final eliges el tuyo.")}</p>
          </>)}

          {step === 5 && cur === "main" && (<>
            <div><h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("¿Dónde entrenas?")}</h1><p className="mt-2 text-muted">{t("Elegimos los ejercicios según tu equipo.")}</p></div>
            <div className="space-y-3">
              <Choice on={o.equipment === "gym"} onClick={() => pickAndGo({ equipment: "gym" })} icon={<Barbell weight="duotone" />} t={t("Gimnasio")} d={t("Barras, mancuernas, poleas y máquinas")} />
              <Choice on={o.equipment === "mixto"} onClick={() => pickAndGo({ equipment: "mixto" })} icon={<ArrowsLeftRight weight="duotone" />} t={t("Gym y casa")} d={t("A veces voy, a veces entreno en casa")} />
              <Choice on={o.equipment === "casa"} onClick={() => pickAndGo({ equipment: "casa" })} icon={<House weight="duotone" />} t={t("En casa con mancuernas")} d={t("Un par de mancuernas o bandas")} />
              <Choice on={o.equipment === "ninguno"} onClick={() => pickAndGo({ equipment: "ninguno" })} icon={<PersonSimpleRun weight="duotone" />} t={t("Sin equipo")} d={t(imperial ? "Solo tu cuerpo y un espacio de 6 × 6 ft" : "Solo tu cuerpo y un espacio de 2 × 2 m")} />
            </div>
          </>)}

          {step === 5 && cur === "freno" && (<>
            <div><h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("¿Qué te ha frenado antes?")}</h1><p className="mt-2 text-muted">{t("Elige lo que más se parece a ti.")}</p></div>
            <div className="space-y-3">
              {([["saber", "No sé qué hacer en el gym", <Target key="i" weight="duotone" />], ["calorias", "Me cansa contar calorías", <Camera key="i" weight="duotone" />], ["apps", "Uso una app para entrenar y otra para comer", <DeviceMobile key="i" weight="duotone" />], ["tiempo", "No tengo tiempo", <Timer key="i" weight="duotone" />], ["constancia", "Empiezo y lo dejo", <BananaFlame key="i" />], ["pena", "Me da pena entrenar frente a otros", <House key="i" weight="duotone" />]] as const).map(([k, l, ic]) => (
                <Choice key={k} on={ident.freno === k} icon={ic} t={t(l)} onClick={() => { setIdent((x) => ({ ...x, freno: k })); window.setTimeout(adv, 220); }} />
              ))}
            </div>
          </>)}

          {step === 5 && cur === "frenoCard" && (() => {
            const c = {
              saber: [t("Llegas al gym y ya sabes qué hacer."), t("Los ejercicios traen la animación de Coach Banana, el peso que te toca y las repeticiones. Nada de copiar al de al lado.")],
              calorias: [t("Le tomas una foto a tu plato y listo."), t("Te preguntamos por el aceite o la salsa y ves sus calorías, proteína, carbos y grasa. Lo tienes en tus 7 días gratis y después con Entreno + Nutrición.")],
              apps: [t("Tu entreno y tu comida, en una sola app."), t("Lo que entrenas y lo que comes quedan juntos, con tu agua, tus pasos y tu peso. Lo tienes todo en tus 7 días gratis y después con Entreno + Nutrición.")],
              tiempo: [t("Tu primer entreno dura 12 minutos."), t("Y el día que no tengas tiempo, hay entrenos exprés de 10 minutos. Es mejor poco y seguido que mucho de vez en cuando.")],
              constancia: [t("Tu racha y tu nivel te jalan a volver."), t("Cada entreno suma a tu nivel y a tu racha, y ves cómo sube tu fuerza semana a semana. Eso es lo que hace que vuelvas.")],
              pena: [t("Entrena donde te sientas bien."), t("Puedes empezar en casa o sin equipo. Y cuando vayas al gym, llegas con tu plan en el celular, sin preguntarle a nadie.")],
            }[ident.freno ?? "saber"];
            return <Trust kicker={t("Esto hace tu plan por ti")} title={c[0]} body={c[1]} />;
          })()}

          {step === 6 && (<>
            <div><h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("Un último detalle")}</h1><p className="mt-2 text-muted">{t("Tus datos de salud son tuyos y solo los usamos para personalizar tu plan.")}</p></div>
            <p className="flex items-start gap-2 rounded-2xl bg-cream p-4 text-sm text-body"><CheckCircle weight="duotone" className="size-5 shrink-0 text-peel" />{t("Cifrados y privados. Nunca los vendemos y puedes borrarlos cuando quieras.")}</p>
            <fieldset className="card p-5">
              <legend className="sr-only">{t("Antes de empezar")}</legend>
              <p className="text-sm font-bold text-ink">{t("Antes de empezar, ¿alguna aplica a ti?")}</p>
              <p className="mt-0.5 text-sm text-muted">{t("Si ninguna aplica, sigue.")}</p>
              <ul className="mt-2 space-y-1">
                {["Un médico me dijo que tengo una condición del corazón o presión alta no controlada", "Siento dolor de pecho, mareo o me desmayo al hacer ejercicio", "Tengo una lesión o dolor en articulaciones o espalda que empeora al moverme", o.sex === "f" ? "Estoy embarazada o di a luz hace menos de 6 meses" : "Tomo medicamentos para el corazón o la presión"].map((q, i) => (
                  <li key={i}><label className="flex min-h-11 gap-3 items-start rounded-xl py-2 text-sm text-body cursor-pointer has-[:checked]:font-semibold has-[:checked]:text-ink"><input type="checkbox" checked={parq[i]} onChange={(e) => setParq((p) => p.map((x, j) => (j === i ? e.target.checked : x)))} className="mt-0.5 size-5 shrink-0 accent-ink" />{t(q)}</label></li>
                ))}
              </ul>
              {parqYes && (
                <div className="mt-4 rounded-2xl bg-ember/10 p-3 text-sm text-body">
                  <p className="font-bold text-ember-ink">{t("Habla con tu médico antes de entrenar.")}</p>
                  <p className="mt-1">{t("Hoy puedes ver tu plan completo. Lo dejamos en nivel principiante para que empieces con cuidado.")}</p>
                  <p className="mt-1">{t("Si sientes dolor de pecho, mareo o falta de aire, detente y busca atención médica.")}</p>
                  <label data-falta={!medOk || undefined} className={`mt-3 flex min-h-14 gap-3 items-center rounded-2xl border-2 bg-white p-3 font-semibold text-ink cursor-pointer has-[:checked]:border-ink ${showMissing && !medOk ? "border-bad" : "border-line"}`}><input type="checkbox" checked={medOk} onChange={(e) => setMedOk(e.target.checked)} className="size-6 shrink-0 accent-ink" />{t("Entiendo: voy a hablar con mi médico antes de entrenar")}</label>
                </div>
              )}
            </fieldset>
            <div data-falta={!o.consent || undefined} className={`rounded-3xl border-2 p-4 has-[:checked]:border-ink ${showMissing && !o.consent ? "border-bad bg-bad/5" : "border-line bg-white"}`}>
              <label className="flex gap-3 items-start cursor-pointer">
                <input type="checkbox" checked={o.consent} onChange={(e) => up({ consent: e.target.checked })} className="size-6 shrink-0 accent-ink" aria-describedby="consent-ley" />
                <span className="text-sm text-body">{t("Autorizo a Banana Burn a procesar mis datos de salud para armar mi plan.")}</span>
              </label>
              <p id="consent-ley" className="mt-2 pl-8 text-xs text-muted text-pretty">
                {t("Según la Ley 8968 de Costa Rica, donde está la empresa. Lee la")}{" "}
                <Link href="/privacidad#sensibles" target="_blank" rel="noopener" className="tap font-semibold text-ink underline underline-offset-2">{t("Política de privacidad")}</Link> {t("(se abre en otra pestaña).")}
              </p>
            </div>
            {err && <p role="alert" className="rounded-2xl bg-bad/10 p-3 text-sm font-semibold text-bad">{t(err)}</p>}
          </>)}

          {step === STEPS && cardRequired && payHidden && (
            <PrimerMinuto name={o.name || initialName || ""} sex={o.sex} remaining={exercisesLeft} locale={locale}
              onFinish={() => { setMinuteDone(true); setMinute("hecho"); window.scrollTo({ top: 0 }); }}
              onSkip={() => { setMinute("saltado"); window.scrollTo({ top: 0 }); }} />
          )}
          {step === STEPS && cardRequired && (<div data-pay-step inert={payHidden} aria-hidden={payHidden || undefined} className={`${upTop && firstWorkout ? "space-y-4" : "space-y-6"} ${payHidden ? "pointer-events-none h-px overflow-hidden opacity-0" : ""}`}>
            {/* #269: desde el 23 de noviembre de 2026 la tarjeta es obligatoria para empezar la prueba. Hoy no se cobra nada. */}
            <div>
              {socio?.gift && !payNow && (
                <div data-socio={socio.id} className="mb-3 flex items-center gap-3 rounded-3xl bg-banana-soft p-3">
                  {/* 0082: Coach Banana con la botella Water H de H2U (imagen de la alianza). */}
                  <Image src={`/socios/${socio.id}-coach.webp`} alt={t("Coach Banana con la botella de {socio}", { socio: socio.name })} width={72} height={72} className="size-18 shrink-0 rounded-2xl" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-banana-ink">{t("Regalo de {socio}", { socio: socio.name })}</p>
                    <p className="text-sm font-semibold text-ink text-pretty">{t("Hoy no se cobra nada. Te avisamos 2 días antes del primer cobro.")}</p>
                  </div>
                </div>
              )}
              {payNow && minuteDone && exercisesLeft > 0 && (
                <div data-minuto-hecho className="mb-3 rounded-3xl bg-ink p-4 text-white">
                  <p className="flex items-center gap-2 text-sm font-extrabold"><CheckCircle weight="fill" aria-hidden className="size-5 text-banana" />{t("Calentamiento hecho. Racha: 1 día")}</p>
                  <div className="mt-2.5 flex gap-1" aria-hidden><span className="h-1.5 flex-1 rounded-full bg-banana" />{Array.from({ length: exercisesLeft }, (_, i) => <span key={i} className="h-1.5 flex-1 rounded-full bg-white/20" />)}</div>
                  <p className="mt-2 text-sm text-white/80 text-pretty">{t("Te faltan {n} ejercicios para cerrar tu primer entreno. No dejes tu racha a medias.", { n: exercisesLeft })}</p>
                </div>
              )}
              <h1 className="text-2xl font-extrabold tracking-tight text-ink text-balance">{payNow ? (minuteDone ? t("Desbloquea tu entreno completo") : t("Tu plan está listo. Empieza hoy")) : socio ? t("Tu plan está listo. Empieza gratis") : t("Deja tu tarjeta para empezar tus {n} días gratis", { n: TRIAL_DAYS })}</h1>
              {!(upTop && firstWorkout) && <p className="mt-2 text-muted text-pretty">{payNow ? (choice.plan === "completo" ? t("Entreno, Coach Banana, nutrición y Banana Shield desde el primer minuto.") : t("Tu rutina, el peso de cada serie y Coach Banana desde el primer minuto.")) : t("Tienes todo incluido: entreno, Coach Banana, nutrición y Banana Shield.")}</p>}
            </div>
            {socio && !payNow && firstWorkout && !(payments || demo) && <p className="-mt-2 text-muted text-pretty">{t("Hoy no se cobra nada. Los 7 días tienes todo, también la foto de tu comida.")}</p>}
            {payNow && upTop && firstWorkout && <FirstWorkoutCard settings={firstWorkout} locale={locale} />}
            {/* 30 dic 2026: con los 7 días gratis, el entreno y sumar nutrición bajan del botón: la tarjeta empieza en la primera pantalla. */}
            {/* 15 dic 2026: con pago hoy, el formulario sube: antes la tarjeta empezaba a ~1,360 px (casi 2 pantallas de celular) y
                nadie la tocaba. Plan elegido → tarjeta; el resumen del plan y los pasos del cobro van debajo del botón. */}
            {/* 1 ene 2027: su plan primero; el cobro se dice una vez, dentro del plan elegido; la tarjeta, en su caja. */}
            {upTop && !payNow && firstWorkout && <PlanArriba items={readyItems} settings={firstWorkout} />}
            <PlanPicker value={choice} onChange={setChoice} disabled={pending} promo compact={upTop} trialDay={socio && !payNow ? chargeDay : null}
              dates={upTop && !payNow && (payments || demo) ? <ChargeStrip inside trust={trustCopy(locale, false)} ariaLabel={requiredLine(chargeDay, choice, t)} line={t("Cancelas antes y no pagas nada.")}
                cols={[[t("Hoy"), t("Pagas $0")], [t("2 días antes"), t("Te avisamos por correo")], [chargeDay ?? t("Al terminar tu prueba"), `${money2(choice.billing === "mes" ? promoPrice(choice.plan) : PLANS.find((p) => p.id === choice.plan)!.price.anual)} USD`]]} /> : undefined} />
            {payNow && (payments || demo) && <PayTrustStrip trust={trustCopy(locale, payNow)} line={t("Garantía de {n} días y cancelas cuando quieras.", { n: GUARANTEE_DAYS })} />}
            {!upTop && <ChargeSteps ariaLabel={requiredLine(chargeDay, choice, t)} rows={chargeRows(chargeDay, choice, t)} />}
            {payments || demo ? (
              <>
                {payNow ? (
                  <CardForm shown={!payHidden} choice={choice} demo={demo} payToday submitLabel={payLabel} onSaved={(r) => (r.outcome === "rechazado" ? setErr(t("Tu banco no aprobó el cobro. Prueba con otra tarjeta.")) : finish(r))} beforeStart={saveBeforePay} where="bienvenida"
                    note={
                      // Lo que más frena pagar, justo debajo del botón y sin hacer scroll: devolución, cancelar y una persona real.
                      <ul data-pay-assurance aria-label={t("Tu compra está protegida")} className="space-y-1.5 rounded-2xl bg-banana-soft px-4 py-3 text-sm font-semibold text-ink">
                        {[
                          t("Garantía de {n} días: si no es para ti, te devolvemos el 100 %", { n: GUARANTEE_DAYS }),
                          t("Cancelas en 2 toques desde Mi plan, sin llamadas"),
                          t("Dudas: hola@bananaburn.app, te responde una persona"),
                        ].map((l) => <li key={l} className="flex items-start gap-2"><Check weight="bold" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" /><span className="text-pretty">{l}</span></li>)}
                      </ul>
                    }
                    consent={(promo = true) => consentFor({ button: payLabel, ...choice, promo, day: null, today: true }, t)} />
                ) : (
                  <CardForm boxed choice={choice} demo={demo} stripeTrial={!!socio} submitLabel={t("Empezar mis {n} días gratis", { n: TRIAL_DAYS })} onSaved={(r) => finish(r)} beforeStart={saveBeforePay} where="bienvenida"
                    note={
                      <ul data-trial-assurance aria-label={t("Antes de dejar tu tarjeta")} className="space-y-1.5 rounded-2xl bg-banana-soft px-4 py-3 text-sm font-semibold text-ink">
                        {[
                          t("¿Por qué la pedimos hoy? Para que tu plan siga sin cortes si te gusta"),
                          t("Dudas: hola@bananaburn.app, te responde una persona"),
                        ].map((l) => <li key={l} className="flex items-start gap-2"><Check weight="bold" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" /><span className="text-pretty">{l}</span></li>)}
                      </ul>
                    }
                    consent={(promo = true) => consentFor({ button: t("Empezar mis {n} días gratis", { n: TRIAL_DAYS }), ...choice, promo, day: chargeDay }, t)} />
                )}
                {/* Con pago hoy: hoy, la garantía y el mes 2, y lo que ya armamos para esta persona, debajo del botón. */}
                {payNow && <ChargeSteps payNow ariaLabel={payNowLine(choice, t)} rows={payNowRows(choice, t)} />}
                {payNow && <PlanReady items={readyItems} />}
                {!payNow && <AsiSeCancela />}
                {socio && !payNow && chargeDay && <PhotoUpsell value={choice} onChange={setChoice} disabled={pending} trialDay={chargeDay} />}
                {upTop && !payNow && !firstWorkout && <PlanReady items={readyItems} />}
                {/* #323: quién guarda la tarjeta y qué garantizamos, pegado al formulario. */}
                {payNow ? <SecurePay trust={trustCopy(locale, payNow)} /> : <PagoPreguntas trust={trustCopy(locale, false)} />}
              </>
            ) : (
              <p className="rounded-2xl bg-banana-soft p-4 text-sm font-semibold text-banana-ink">{t("Los pagos todavía no están activos. Escríbenos a hola@bananaburn.app.")}</p>
            )}
            <p className="flex items-start gap-2 rounded-2xl bg-cream/70 p-3 text-xs leading-relaxed text-muted text-pretty"><Info weight="duotone" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" /><span>{payNow ? t("El 50 % aplica solo al primer mes del plan mensual, una vez por cuenta, si nunca pagaste un plan. Desde el segundo mes se cobra el precio normal. El plan anual no tiene este descuento.") : t(PROMO_TERMS)}</span></p>
            {pending && <p role="status" className="flex items-center gap-2 text-sm text-muted"><CircleNotch weight="bold" className="size-4 animate-spin motion-reduce:animate-none" />{t("Creando tu plan…")}</p>}
            {err && <p role="alert" className="rounded-2xl bg-bad/10 p-3 text-sm font-semibold text-bad">{t(err)}</p>}
          </div>)}

          {step === STEPS && cardOffer && !cardRequired && (<>
            {/* La tarjeta es opcional y se dice primero: muchas personas preguntaban si era obligatoria para usar la prueba. */}
            <div className="rounded-3xl bg-ink p-5 text-white">
              <p className="text-xl font-extrabold text-balance">{t("La tarjeta es opcional")}</p>
              <p className="mt-1 text-sm text-white/80 text-pretty">{trialBeta && betaLastFree ? `Puedes usar todo gratis hasta el ${betaLastFree} sin dejar ninguna tarjeta.` : t("Tus {n} días gratis funcionan igual sin tarjeta.", { n: TRIAL_DAYS })} {t("No te pedimos nada para empezar.")}</p>
              <button type="button" data-cta="bienvenida-sin-tarjeta-arriba" disabled={pending} onClick={() => finish()} className="btn-banana mt-4 w-full h-14 text-base">{t("Empezar gratis sin tarjeta")} <ArrowRight className="size-5" /></button>
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-muted">{t("Opcional")}</p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink text-balance">{t(PROMO_TITLE)}</h1>
              <p className="mt-2 text-muted text-pretty">{trialBeta && betaLastFree ? `Tienes todo incluido gratis hasta el ${betaLastFree}, con o sin tarjeta.` : t("Tus {n} días gratis ya empezaron, con o sin tarjeta.", { n: TRIAL_DAYS })} {t("Si la dejas lista hoy, tu primer mes cuesta la mitad.")}</p>
            </div>
            <ul className="rounded-2xl bg-banana-soft px-4 py-3 text-sm font-semibold text-ink space-y-1.5">
              {[
                t("Hoy no te cobramos"),
                chargeDay ? t("El {day} se cobra tu primer mes con 50 % de descuento", { day: chargeDay }) : t("Al terminar tu prueba se cobra tu primer mes con 50 % de descuento"),
                t("Te avisamos 2 días antes"),
                t("Cancela cuando quieras desde Mi plan"),
              ].map((l) => <li key={l} className="flex items-start gap-2"><Check weight="bold" aria-hidden className="mt-0.5 size-4 shrink-0" /><span className="text-pretty">{l}</span></li>)}
            </ul>
            <PlanPicker value={choice} onChange={setChoice} disabled={pending} promo />
            {payments || demo ? (
              <CardForm choice={choice} demo={demo} submitLabel={cardOfferLabel(choice, t)} onSaved={(r) => finish(r)} beforeStart={saveBeforePay} where="bienvenida"
                consent={(promo = true) => consentFor({ button: cardOfferLabel(choice, t), ...choice, promo, day: chargeDay }, t)}
                note={chargeDay ? (promoApplies("primer_mes_50", choice.billing) ? <>{t(promoChargeLine("{day}"), { day: chargeDay })} {t("Monto: {price}; desde el segundo mes, {full} al mes.", { price: money2(promoPrice(choice.plan)), full: money2(PLANS.find((p) => p.id === choice.plan)!.price.mes) })}</> : <>{t("Hoy no te cobramos. El {day} se cobran {price} del plan anual, salvo que canceles antes desde Mi plan.", { day: chargeDay, price: money2(PLANS.find((p) => p.id === choice.plan)!.price[choice.billing]) })}</>) : null} />
            ) : (
              <p className="rounded-2xl bg-banana-soft p-4 text-sm font-semibold text-banana-ink">{t("Los pagos todavía no están activos, así que no podemos guardar tu tarjeta. Puedes seguir sin tarjeta.")}</p>
            )}
            <p className="flex items-start gap-2 rounded-2xl bg-cream/70 p-3 text-xs leading-relaxed text-muted text-pretty"><Info weight="duotone" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" /><span>{t(PROMO_TERMS)}</span></p>
            {pending && <p role="status" className="flex items-center gap-2 text-sm text-muted"><CircleNotch weight="bold" className="size-4 animate-spin motion-reduce:animate-none" />{t("Creando tu plan…")}</p>}
            {err && <p role="alert" className="rounded-2xl bg-bad/10 p-3 text-sm font-semibold text-bad">{t(err)}</p>}
          </>)}
        </div>
      </section>

      {/* Fijo abajo: en pantallas bajas el botón siempre queda a la vista, sin tener que buscarlo con scroll. En la primera
          pregunta de /empezar no hace falta (un toque en la meta avanza) y tapaba la última opción; vuelve si marca GLP-1. */}
      <footer hidden={(step === STEPS && cardRequired) || anon && ((step === 0 && cur === "main" && !o.glp1) || ONE_TAP.has(cur))} className="sticky bottom-0 z-10 border-t border-line/60 bg-paper/95 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto max-w-md">
          {step < STEPS - 1 ? (<>
            {showMissing && missingLine && !canGo && <p role="alert" className="mb-2 text-center text-sm font-semibold text-bad">{missingLine}</p>}
            <button aria-disabled={!canGo} onClick={() => tryNext(adv)} className="btn-primary w-full h-14 text-base">{t("Continuar")} <ArrowRight className="size-5" /></button></>
          ) : step === STEPS - 1 ? (
            <>{showMissing && missingLine && !canNext && <p role="alert" className="mb-2 text-center text-sm font-semibold text-bad">{missingLine}</p>}
            <button disabled={pending} aria-disabled={!canNext} onClick={() => tryNext(next)} data-cta={anon ? "empezar-ver-plan" : undefined} className="btn-banana w-full h-14 text-base">{pending ? <><CircleNotch weight="bold" className="size-5 animate-spin" />{t("Calculando tu plan…")}</> : <>{anon ? t("Ver mi plan") : cardStep ? t("Continuar") : t("Crear mi plan")} <ArrowRight className="size-5" /></>}</button></>
          ) : step === STEPS && cardOffer && !cardRequired ? (
            <>
              <button data-cta="bienvenida-sin-tarjeta" disabled={pending} onClick={() => finish()} className="btn-primary w-full h-14 text-base">{t("Empezar gratis sin tarjeta")} <ArrowRight className="size-5" /></button>
              <p className="mt-1.5 text-center text-xs text-muted">{t("Si quieres el 50 %, puedes dejar tu tarjeta después desde Mi plan.")}</p>
            </>
          ) : null}
        </div>
      </footer>
    </main>
  );
}
