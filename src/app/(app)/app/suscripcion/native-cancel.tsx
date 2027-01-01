"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { CircleNotch } from "@/components/icons";

/** Cancelar, desde la app, un plan contratado en la web. Usa las mismas rutas que Mi plan en la web; aquí no se ofrece otra compra. */
export function NativeCancel({ kind, until }: { kind: "suscripcion" | "programado"; until: string | null }) {
  const router = useRouter();
  const t = useT();
  const [step, setStep] = useState<"idle" | "confirm" | "done">("idle");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function cancel() {
    setBusy(true); setErr(null);
    const [url, body] = kind === "suscripcion" ? ["/api/pagos/cancelar", {}] as const : ["/api/pagos/prueba", { action: "cancelar", keepCard: false }] as const;
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then((x) => x.json() as Promise<{ ok: boolean; error?: string }>).catch(() => ({ ok: false, error: "Sin conexión. Intenta de nuevo." }));
    setBusy(false);
    if (!r.ok) return setErr(t(r.error ?? "No pudimos cancelar. Intenta de nuevo."));
    setStep("done");
    router.refresh();
  }

  const access = `${until ? `${t("Sigues con acceso hasta el {day}.", { day: until })} ` : ""}${t("Tus datos no se borran.")}`;
  return (
    <section className="card p-5 sm:p-6" aria-labelledby="cancelar-plan" aria-live="polite">
      <h2 id="cancelar-plan" className="font-extrabold text-ink">{step === "done" ? t("Listo, cancelaste tu plan") : t("Cancelar mi plan")}</h2>
      <p className="mt-1 text-sm text-muted text-pretty">{access}</p>
      {err && <p role="alert" className="mt-2 text-sm font-semibold text-bad">{err}</p>}
      {step === "idle" && <button type="button" onClick={() => setStep("confirm")} className="btn-ghost mt-4 h-12 text-bad">{t("Cancelar mi plan")}</button>}
      {step === "confirm" && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={() => setStep("idle")} className="btn-ghost h-12 sm:flex-1">{t("Volver")}</button>
          <button type="button" disabled={busy} aria-busy={busy} onClick={cancel} className="btn h-12 bg-bad text-white sm:flex-1">{busy ? <><CircleNotch weight="bold" className="size-4 animate-spin" />{t("Cancelando…")}</> : t("Confirmar cancelación")}</button>
        </div>
      )}
    </section>
  );
}
