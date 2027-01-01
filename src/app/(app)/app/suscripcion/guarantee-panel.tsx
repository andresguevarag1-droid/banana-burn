"use client";
// #357: garantía de 7 días en Mi plan. Disponible: qué cubre y hasta cuándo, con un paso de confirmación que dice que el plan
// se corta hoy. Pedida: en qué va la devolución. Sin nombres de procesadores (solo "tu tarjeta").
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, CheckCircle, CircleNotch, Clock, CreditCard, ShieldCheck } from "@/components/icons";
import { usd } from "@/lib/plans";
import { useLocale, useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";
import { dayIn } from "@/lib/i18n/plan-text";

export type GuaranteeView =
  | { state: "disponible"; amount: number; until: string }
  | { state: "pedida"; status: "pendiente" | "reembolsado" | "rechazado"; requestedAt: string; amount: number | null };

const REASONS = ["No tengo tiempo ahora", "No es lo que esperaba", "Prefiero entrenar por mi cuenta", "Otro motivo"];

export function GuaranteePanel({ view, tz, demo }: { view: GuaranteeView; tz: string; demo: boolean }) {
  const router = useRouter();
  const t = useT(), locale = useLocale();
  const [step, setStep] = useState<"idle" | "confirm" | "done">("idle");
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [paid, setPaid] = useState<number | null>(view.amount);
  const heading = useRef<HTMLHeadingElement>(null);
  const day = (iso: string) => dayIn(iso, locale, tz);
  const focus = () => requestAnimationFrame(() => heading.current?.focus());

  async function send() {
    setBusy(true); setErr(null);
    const r = await fetch("/api/pagos/garantia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) })
      .then((x) => x.json()).catch(() => ({ ok: false, error: "Sin conexión. Intenta de nuevo." })) as { ok: boolean; error?: string; amountMinor?: number };
    setBusy(false);
    if (!r.ok) return setErr(t(r.error ?? "No pudimos registrar tu solicitud. Intenta de nuevo."));
    if (typeof r.amountMinor === "number") setPaid(r.amountMinor / 100);
    setStep("done"); focus();
    if (!demo) router.refresh();
  }

  if (view.state === "pedida" || step === "done") {
    const done = view.state === "pedida" && view.status === "reembolsado";
    const no = view.state === "pedida" && view.status === "rechazado";
    return (
      <section className="card p-5 sm:p-6" aria-labelledby="garantia" aria-live="polite">
        <div className="flex items-start gap-3">
          <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${done ? "bg-peel/10 text-peel" : "bg-banana-soft text-ink"}`}>{done ? <CheckCircle weight="duotone" className="size-6" /> : <Clock weight="duotone" className="size-6" />}</span>
          <div className="min-w-0">
            <h2 id="garantia" ref={heading} tabIndex={-1} className="font-extrabold text-ink outline-none">{done ? t("Tu devolución quedó hecha") : no ? t("Revisamos tu solicitud") : t("Recibimos tu solicitud de devolución")}</h2>
            <p className="mt-1 text-sm text-body text-pretty">
              {done ? t("Devolvimos {amount} a tu tarjeta. Según tu banco, puede tardar unos días en verse.", { amount: paid ? usd(paid) : t("tu pago") })
                : no ? t("Te escribimos a tu correo con el detalle. Si tienes dudas, escríbenos a hola@bananaburn.app.")
                : t("Tu plan quedó cancelado y no se te vuelve a cobrar. Te devolvemos {amount} a la misma tarjeta: según tu banco, puede tardar de 5 a 10 días hábiles en verse.", { amount: paid ? usd(paid) : t("tu pago") })}
            </p>
            {view.state === "pedida" && !done && !no && <p className="mt-2 text-xs text-faint">{t("Pedida el {day}.", { day: day(view.requestedAt) })}</p>}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-[1.5rem] border-2 border-ink bg-banana-soft p-5 sm:p-6" aria-labelledby="garantia">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ink text-banana"><ShieldCheck weight="duotone" className="size-6" /></span>
        <div className="min-w-0">
          <h2 id="garantia" ref={heading} tabIndex={-1} className="font-extrabold text-ink outline-none">{t("Garantía de 7 días")}</h2>
          <p className="mt-1 text-sm text-ink text-pretty">{t("Si Banana Burn no es para ti, te devolvemos {amount}. Sin preguntas difíciles.", { amount: usd(view.amount) })}</p>
        </div>
      </div>
      <ul className="mt-4 grid gap-2 text-sm text-ink">
        <li className="flex items-center gap-2.5"><CalendarCheck weight="duotone" className="size-5 shrink-0" /><span>{rich(t("Puedes pedirla hasta el {day}"), { day: <b>{day(view.until)}</b> })}</span></li>
        <li className="flex items-center gap-2.5"><CreditCard weight="duotone" className="size-5 shrink-0" />{t("Vuelve a la misma tarjeta con la que pagaste")}</li>
      </ul>

      {step === "idle" && <button type="button" onClick={() => { setStep("confirm"); focus(); }} className="btn-ghost mt-4 h-12 w-full sm:w-auto bg-white">{t("Pedir mi devolución")}</button>}

      {step === "confirm" && (
        <div className="mt-4 space-y-4 rounded-2xl bg-white p-4" aria-live="polite">
          <p className="text-sm text-body text-pretty">{rich(t("{hoy} y pierdes el acceso a tus rutinas desde este momento. No se te vuelve a cobrar. Tus datos no se borran."), { hoy: <b className="text-ink">{t("Tu plan se cancela hoy")}</b> })}</p>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-bold text-ink">{t("¿Qué pasó?")} <span className="font-normal text-muted">{t("(opcional)")}</span></legend>
            {REASONS.map((r) => (
              <label key={r} className={`flex h-12 cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 text-sm font-semibold transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-banana/50 ${reason === r ? "border-ink bg-banana-soft text-ink" : "border-line text-muted"}`}>
                <input type="radio" name="garantia-motivo" value={r} checked={reason === r} onChange={() => setReason(r)} className="size-4 accent-ink" />{t(r)}
              </label>
            ))}
          </fieldset>
          {err && <p role="alert" className="text-sm font-semibold text-bad">{err}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => setStep("idle")} className="btn-primary h-12 sm:flex-1">{t("Seguir entrenando")}</button>
            <button type="button" disabled={busy} onClick={send} className="btn-ghost h-12 text-bad sm:flex-1" aria-busy={busy}>{busy ? <><CircleNotch weight="bold" className="size-4 animate-spin" />{t("Enviando…")}</> : t("Sí, pedir mi devolución")}</button>
          </div>
        </div>
      )}
    </section>
  );
}
