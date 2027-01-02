"use client";
import { useState } from "react";
import Image from "next/image";
import { EJEMPLO_FOTO } from "@/lib/foto-ejemplo";
import { Check } from "@/components/icons";
import { ANNUAL_SEASON_NOTE, PLANS, annualSaving, annualSavingPct, perDayLine, usd, type Billing, type PlanId } from "@/lib/plans";
import { money } from "@/lib/copy";
import { PROMO_PCT, promoPrice } from "@/lib/trial";
import { useT } from "@/lib/i18n/client";

export type PlanChoice = { plan: PlanId; billing: Billing };

/**
 * Elegir plan y periodo antes de guardar la tarjeta (bienvenida y Mi plan). Solo muestra precios: el monto del cobro lo
 * decide el servidor con plans.ts. Sin descuentos por nivel (esos son solo para programas Premium).
 * `promo` (0043): el plan mensual muestra el precio tachado y el del primer mes con 50 %; el anual va a precio normal.
 */
export function PlanPicker({ value, onChange, disabled, promo = false, compact = false, trialDay = null, dates }: { /** Las fechas del cobro (ChargeStrip): van dentro del plan elegido, para decir el cobro una sola vez. */ dates?: React.ReactNode; value: PlanChoice; onChange: (v: PlanChoice) => void; disabled?: boolean; promo?: boolean; compact?: boolean; /** Día del primer cobro cuando hoy no se paga nada (7 días gratis). */ trialDay?: string | null }) {
  const promoOn = promo && value.billing === "mes";
  const [open, setOpen] = useState(!compact);
  const t = useT();
  // perDayLine viene en español ("Menos de $0.17 al día"): se pasa por el diccionario con el monto aparte.
  const perDay = (line: string) => { const m = /^(Menos de )?(\$[\d.]+) al día$/.exec(line); return m ? t(m[1] ? "Menos de {p} al día" : "{p} al día", { p: m[2] }) : line; };
  // 17 dic 2026 (compact, pantalla de pago): un solo plan ya elegido y los demás detrás de "Ver otros planes". Elegir entre
  // 4 combinaciones justo al sacar la tarjeta hacía dudar. El precio dice USD para que nadie dude de la moneda.
  if (!open) {
    const p = PLANS.find((x) => x.id === value.plan) ?? PLANS[0];
    return (
      <div data-plan-compact className={`rounded-2xl border-2 border-ink bg-banana-soft px-4 ${trialDay ? "pb-1 pt-3" : "py-4"}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="block font-extrabold text-ink">{t(p.name)}{value.billing === "anual" ? ` ${t("anual")}` : ""}</span>
            <span className="block text-sm text-muted text-pretty">{dates ? t("7 días gratis con todo, también nutrición") : t(p.tagline)}</span>
          </div>
          <div className="text-right shrink-0">
            {trialDay && <><span className="block text-2xl font-extrabold leading-tight tabular-nums text-ink">$0</span><span className="block text-xs text-muted">{t("hoy")}</span></>}
            {!trialDay && promoOn && <span className="block text-xs text-muted tabular-nums"><s><span className="sr-only">{t("Precio normal")} </span>{usd(p.price.mes)}</s></span>}
            {!trialDay && <span className="block font-extrabold tabular-nums text-ink">{promoOn ? money(promoPrice(p.id)) : usd(p.price[value.billing])} USD</span>}
            {!trialDay && <span className="block text-xs text-muted">{promoOn ? t("tu primer mes") : value.billing === "anual" ? t("al año") : t("al mes")}</span>}
          </div>
        </div>
        {dates ? <div className="mt-2">{dates}</div> : trialDay && <p className="mt-2 text-sm font-semibold text-ink text-pretty tabular-nums">{value.billing === "anual" ? t("El {day} se cobran {price} USD del año, si no cancelas antes.", { day: trialDay, price: usd(p.price.anual) }) : t("El {day} se cobra {price} USD, si no cancelas antes.", { day: trialDay, price: money(promoPrice(p.id)) })}</p>}
        <p className="mt-2 text-xs text-muted text-pretty">{promoOn ? `${t("Luego {price} USD al mes.", { price: usd(p.price.mes) })} ` : ""}{t("Precios en dólares: tu banco lo convierte a tu moneda.")}</p>
        {/* 29 dic 2026: la foto de la comida se ve en todo el registro y solo viene en Entreno + Nutrición: aquí se dice y se suma con un toque. */}
        {!trialDay && promoOn && p.id === "entreno" && (
          <button type="button" data-cta="pago-sumar-foto" disabled={disabled} onClick={() => onChange({ ...value, plan: "completo" })} className="pressable mt-3 flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-2.5 text-left">
            <span className="relative size-14 shrink-0 overflow-hidden rounded-xl"><Image src={EJEMPLO_FOTO} alt="" fill sizes="56px" className="object-cover" /></span>
            <span className="min-w-0"><span className="block text-sm font-extrabold text-ink">{t("Suma la foto de tu comida y nutrición")}</span><span className="block text-xs text-muted tabular-nums">{t("{price} USD tu primer mes, luego {full} al mes. Toca para cambiar.", { price: money(promoPrice("completo")), full: usd(PLANS.find((x) => x.id === "completo")!.price.mes) })}</span></span>
          </button>
        )}
        <button type="button" disabled={disabled} onClick={() => setOpen(true)} aria-expanded={false} className={`pressable inline-flex min-h-11 items-center text-sm font-bold text-ink underline underline-offset-4 ${trialDay ? "" : "mt-2"}`}>{t("Ver otros planes")}</button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 rounded-full bg-white border border-line p-1" role="radiogroup" aria-label={t("Periodo de pago")}>
        {(["mes", "anual"] as const).map((b) => (
          <button key={b} type="button" role="radio" aria-checked={value.billing === b} disabled={disabled} onClick={() => onChange({ ...value, billing: b })}
            className={`pressable h-11 rounded-full text-sm font-bold transition-[background-color,color] duration-150 ${value.billing === b ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
            {b === "mes" ? t("Mensual") : t("Anual (ahorra {n} %)", { n: Math.max(...PLANS.map(annualSavingPct)) })}
          </button>
        ))}
      </div>
      {promo && value.billing === "anual" && <p className="text-sm text-muted text-pretty">{t("El {n} % de descuento es solo para el primer mes del plan mensual. El anual va a su precio normal.", { n: PROMO_PCT })}</p>}
      <div className="grid gap-2" role="radiogroup" aria-label={t("Plan")}>
        {PLANS.map((p) => {
          const on = value.plan === p.id;
          return (
            <button key={p.id} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange({ ...value, plan: p.id })}
              className={`pressable w-full rounded-2xl border-2 p-4 text-left transition-[background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-banana/50 ${on ? "border-ink bg-banana-soft" : "border-line bg-white hover:border-ink/40"}`}>
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-extrabold text-ink">{t(p.name)}</span>
                  <span className="block text-sm text-muted text-pretty">{t(p.tagline)}</span>
                </span>
                {promoOn ? (
                  <span className="text-right shrink-0">
                    <span className="block text-xs text-muted tabular-nums"><s><span className="sr-only">{t("Precio normal")} </span>{usd(p.price.mes)}</s></span>
                    <span className="block font-extrabold tabular-nums text-ink">{money(promoPrice(p.id))}</span>
                    <span className="block text-xs text-muted">{t("tu primer mes")}</span>
                    <span className="block text-xs font-semibold text-peel tabular-nums">{perDay(perDayLine(promoPrice(p.id), "mes"))}</span>
                  </span>
                ) : (
                  <span className="text-right shrink-0">
                    <span className="block font-extrabold tabular-nums text-ink">{usd(p.price[value.billing])}</span>
                    <span className="block text-xs text-muted">{value.billing === "anual" ? t("al año, ahorras {money}", { money: money(annualSaving(p)) }) : t("al mes")}</span>
                    <span className="block text-xs font-semibold text-peel tabular-nums">{perDay(perDayLine(p.price[value.billing], value.billing))}</span>
                    {value.billing === "anual" && <span className="block text-xs font-semibold text-peel">{t(ANNUAL_SEASON_NOTE)}</span>}
                  </span>
                )}
              </span>
              <span className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span aria-hidden className={`inline-flex items-center gap-1 text-xs font-bold ${on ? "text-ink" : "text-transparent"}`}><Check weight="bold" className="size-3.5" />{t("Elegido")}</span>
                {promoOn && <span className="text-xs text-muted tabular-nums">{t("Luego {price} al mes", { price: usd(p.price.mes) })}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {dates}
    </div>
  );
}

/**
 * 30 dic 2026: con los 7 días gratis, sumar nutrición va debajo del botón y no antes de la tarjeta. Esos días ya tiene todo con
 * cualquier plan; esto solo decide qué conserva desde el día del cobro. Al sumarla dice el cobro nuevo, porque el texto
 * que autoriza el cobro queda más arriba.
 */
export function PhotoUpsell({ value, onChange, disabled, trialDay }: { value: PlanChoice; onChange: (v: PlanChoice) => void; disabled?: boolean; trialDay: string }) {
  const t = useT();
  const [added, setAdded] = useState(false);
  const price = money(promoPrice("completo")), full = usd(PLANS.find((x) => x.id === "completo")!.price.mes);
  if (value.billing !== "mes") return null;
  if (value.plan === "completo") return added ? <p role="status" className="rounded-2xl bg-banana-soft p-4 text-sm font-semibold text-ink text-pretty tabular-nums">{t("Listo, elegiste Entreno + Nutrición. Hoy $0. El {day} se cobra {price} USD y luego {full} al mes, si no cancelas antes.", { day: trialDay, price, full })}</p> : null;
  return (
    <button type="button" data-cta="pago-sumar-foto" disabled={disabled} onClick={() => { setAdded(true); onChange({ ...value, plan: "completo" }); }} className="pressable flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-2.5 text-left">
      <span className="relative size-14 shrink-0 overflow-hidden rounded-xl"><Image src={EJEMPLO_FOTO} alt="" fill sizes="56px" className="object-cover" /></span>
      <span className="min-w-0"><span className="block text-sm font-extrabold text-ink text-pretty">{t("¿Quieres seguir con la foto de tu comida después de los 7 días?")}</span><span className="block text-xs text-muted text-pretty tabular-nums">{t("Va en Entreno + Nutrición. Hoy $0. Tu primer mes a {price} USD, luego {full} al mes. Toca para cambiar.", { price, full })}</span></span>
    </button>
  );
}
