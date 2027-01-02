"use client";
// Solo modo demo: el formulario de la tarjeta sin Stripe. No manda nada a ningún lado.
import { useId, useState } from "react";
import { CircleNotch, CreditCard, Info } from "@/components/icons";
import { cardInputErrors, formatCardNumber, formatExp, onlyDigits, type CardErrors, type CardInput } from "@/lib/card-input";
import { useT } from "@/lib/i18n/client";
import type { CardSaved } from "./card-form";
import { CardBox } from "./card-box";

const EMPTY: CardInput = { holder: "", number: "", exp: "", cvv: "" };

export function DemoCardForm({ submitLabel, note, consentText, onSaved, onStart, boxed }: { boxed?: boolean; submitLabel: string; note: React.ReactNode; consentText: React.ReactNode; onSaved: (r: CardSaved) => void; onStart?: () => void }) {
  const id = useId();
  const t = useT();
  const [c, setC] = useState<CardInput>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const errors: CardErrors = touched ? cardInputErrors(c) : {};
  const up = (p: Partial<CardInput>) => setC((x) => ({ ...x, ...p }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(cardInputErrors(c)).length) return;
    onStart?.();
    setBusy(true);
    await new Promise((r) => setTimeout(r, 500));
    setBusy(false);
    setC(EMPTY);
    onSaved({ demo: true, card: { brand: "visa", last4: onlyDigits(c.number).slice(-4) } });
  }

  const field = "input h-12 text-base";
  const errText = (k: keyof CardInput) => errors[k] && <span id={`${id}-${k}-e`} className="mt-1 block text-xs font-semibold text-bad">{t(errors[k]!)}</span>;
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <p className="flex items-start gap-2 rounded-2xl bg-ink p-3 text-sm text-white/90"><Info weight="duotone" className="mt-0.5 size-5 shrink-0 text-banana" /><span><b>{t("Modo demo:")}</b> {t("no se guarda ninguna tarjeta real ni se hace ningún cobro. Usa cualquier número de prueba, como 4242 4242 4242 4242.")}</span></p>
      <CardBox on={boxed}>
      <label className="block">
        <span className="text-sm font-bold text-ink">{t("Nombre en la tarjeta")}</span>
        <input value={c.holder} onChange={(e) => up({ holder: e.target.value.slice(0, 80) })} autoComplete="cc-name" className={`${field} mt-1`} aria-invalid={Boolean(errors.holder)} aria-describedby={errors.holder ? `${id}-holder-e` : undefined} />
        {errText("holder")}
      </label>
      <label className="block">
        <span className="text-sm font-bold text-ink">{t("Número de tarjeta")}</span>
        <span className="relative mt-1 block">
          <input value={c.number} onChange={(e) => up({ number: formatCardNumber(e.target.value) })} inputMode="numeric" autoComplete="cc-number" placeholder="0000 0000 0000 0000" className={`${field} pr-12 tabular-nums`} aria-invalid={Boolean(errors.number)} aria-describedby={errors.number ? `${id}-number-e` : undefined} />
          <CreditCard weight="duotone" aria-hidden className="pointer-events-none absolute right-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
        </span>
        {errText("number")}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-sm font-bold text-ink">{t("Vencimiento")}</span>
          <input value={c.exp} onChange={(e) => up({ exp: formatExp(e.target.value) })} inputMode="numeric" autoComplete="cc-exp" placeholder={t("MM/AA")} className={`${field} mt-1 tabular-nums`} aria-invalid={Boolean(errors.exp)} aria-describedby={errors.exp ? `${id}-exp-e` : undefined} />
          {errText("exp")}
        </label>
        <label className="block">
          <span className="text-sm font-bold text-ink">{t("Código (CVV)")}</span>
          <input value={c.cvv} onChange={(e) => up({ cvv: onlyDigits(e.target.value).slice(0, 4) })} inputMode="numeric" autoComplete="cc-csc" placeholder="123" className={`${field} mt-1 tabular-nums`} aria-invalid={Boolean(errors.cvv)} aria-describedby={errors.cvv ? `${id}-cvv-e` : undefined} />
          {errText("cvv")}
        </label>
      </div>
      </CardBox>
      {consentText}
      <button type="submit" disabled={busy} aria-busy={busy} className="btn-banana h-14 w-full text-base">
        {busy ? <><CircleNotch weight="bold" className="size-5 animate-spin motion-reduce:animate-none" />{t("Guardando tu tarjeta…")}</> : submitLabel}
      </button>
      <div className="text-sm text-ink text-pretty">{note}</div>
    </form>
  );
}
