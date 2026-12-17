"use client";
import { useState } from "react";
import { Check } from "@/components/icons";
import { ANNUAL_SEASON_NOTE, PLANS, annualSaving, annualSavingPct, perDayLine, usd, type Billing, type PlanId } from "@/lib/plans";
import { money } from "@/lib/copy";
import { PROMO_PCT, promoPrice } from "@/lib/trial";

export type PlanChoice = { plan: PlanId; billing: Billing };

/**
 * Elegir plan y periodo antes de guardar la tarjeta (bienvenida y Mi plan). Solo muestra precios: el monto del cobro lo
 * decide el servidor con plans.ts. Sin descuentos por nivel (esos son solo para programas Premium).
 * `promo` (0043): el plan mensual muestra el precio tachado y el del primer mes con 50 %; el anual va a precio normal.
 */
export function PlanPicker({ value, onChange, disabled, promo = false, compact = false }: { value: PlanChoice; onChange: (v: PlanChoice) => void; disabled?: boolean; promo?: boolean; compact?: boolean }) {
  const promoOn = promo && value.billing === "mes";
  const [open, setOpen] = useState(!compact);
  // 17 dic 2026 (compact, pantalla de pago): un solo plan ya elegido y los demás detrás de "Ver otros planes". Elegir entre
  // 4 combinaciones justo al sacar la tarjeta hacía dudar. El precio dice USD para que nadie dude de la moneda.
  if (!open) {
    const p = PLANS.find((x) => x.id === value.plan) ?? PLANS[0];
    return (
      <div data-plan-compact className="rounded-2xl border-2 border-ink bg-banana-soft p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="block font-extrabold text-ink">{p.name}{value.billing === "anual" ? " anual" : ""}</span>
            <span className="block text-sm text-muted text-pretty">{p.tagline}</span>
          </div>
          <div className="text-right shrink-0">
            {promoOn && <span className="block text-xs text-muted tabular-nums"><s><span className="sr-only">Precio normal </span>{usd(p.price.mes)}</s></span>}
            <span className="block font-extrabold tabular-nums text-ink">{promoOn ? money(promoPrice(p.id)) : usd(p.price[value.billing])} USD</span>
            <span className="block text-xs text-muted">{promoOn ? "tu primer mes" : value.billing === "anual" ? "al año" : "al mes"}</span>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted text-pretty">{promoOn ? `Luego ${usd(p.price.mes)} USD al mes. ` : ""}Precios en dólares: tu banco lo convierte a tu moneda.</p>
        <button type="button" disabled={disabled} onClick={() => setOpen(true)} className="pressable mt-2 text-sm font-bold text-ink underline underline-offset-4">Ver otros planes</button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 rounded-full bg-white border border-line p-1" role="radiogroup" aria-label="Periodo de pago">
        {(["mes", "anual"] as const).map((b) => (
          <button key={b} type="button" role="radio" aria-checked={value.billing === b} disabled={disabled} onClick={() => onChange({ ...value, billing: b })}
            className={`pressable h-11 rounded-full text-sm font-bold transition-[background-color,color] duration-150 ${value.billing === b ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
            {b === "mes" ? "Mensual" : `Anual (ahorra ${Math.max(...PLANS.map(annualSavingPct))} %)`}
          </button>
        ))}
      </div>
      {promo && value.billing === "anual" && <p className="text-sm text-muted text-pretty">El {PROMO_PCT} % de descuento es solo para el primer mes del plan mensual. El anual va a su precio normal.</p>}
      <div className="grid gap-2" role="radiogroup" aria-label="Plan">
        {PLANS.map((p) => {
          const on = value.plan === p.id;
          return (
            <button key={p.id} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange({ ...value, plan: p.id })}
              className={`pressable w-full rounded-2xl border-2 p-4 text-left transition-[background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-banana/50 ${on ? "border-ink bg-banana-soft" : "border-line bg-white hover:border-ink/40"}`}>
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-extrabold text-ink">{p.name}</span>
                  <span className="block text-sm text-muted text-pretty">{p.tagline}</span>
                </span>
                {promoOn ? (
                  <span className="text-right shrink-0">
                    <span className="block text-xs text-muted tabular-nums"><s><span className="sr-only">Precio normal </span>{usd(p.price.mes)}</s></span>
                    <span className="block font-extrabold tabular-nums text-ink">{money(promoPrice(p.id))}</span>
                    <span className="block text-xs text-muted">tu primer mes</span>
                    <span className="block text-xs font-semibold text-peel tabular-nums">{perDayLine(promoPrice(p.id), "mes")}</span>
                  </span>
                ) : (
                  <span className="text-right shrink-0">
                    <span className="block font-extrabold tabular-nums text-ink">{usd(p.price[value.billing])}</span>
                    <span className="block text-xs text-muted">{value.billing === "anual" ? `al año, ahorras ${money(annualSaving(p))}` : "al mes"}</span>
                    <span className="block text-xs font-semibold text-peel tabular-nums">{perDayLine(p.price[value.billing], value.billing)}</span>
                    {value.billing === "anual" && <span className="block text-xs font-semibold text-peel">{ANNUAL_SEASON_NOTE}</span>}
                  </span>
                )}
              </span>
              <span className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span aria-hidden className={`inline-flex items-center gap-1 text-xs font-bold ${on ? "text-ink" : "text-transparent"}`}><Check weight="bold" className="size-3.5" />Elegido</span>
                {promoOn && <span className="text-xs text-muted tabular-nums">Luego {usd(p.price.mes)} al mes</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
