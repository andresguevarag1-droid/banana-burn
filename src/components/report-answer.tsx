"use client";
import { useState, useTransition } from "react";
import { createTicket } from "@/app/actions/support";
import { Flag } from "@/components/icons";
import { ANSWER_REASONS, answerTicket, type AnswerReason, type AnswerSource } from "@/lib/report-answer";
import { useT } from "@/lib/i18n/client";

/** "Reportar" debajo de una respuesta generada: motivo de un toque y listo, sin salir de la pantalla. */
export function ReportAnswer({ source, text, className = "" }: { source: AnswerSource; text: string; className?: string }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "open" | "sent">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const send = (k: AnswerReason) => start(async () => {
    setErr(null);
    const r = await createTicket({ ...answerTicket(source, k, text), page: location.pathname, origin: "soporte" }).catch(() => null);
    if (r?.ok) setState("sent"); else setErr(r?.error ?? "No se pudo enviar. Intenta de nuevo en un momento.");
  });
  if (state === "sent") return <p role="status" className={`py-2 text-xs font-semibold text-peel ${className}`}>{t("Gracias, lo revisaremos.")}</p>;
  if (state === "idle") return (
    <button type="button" onClick={() => setState("open")} className={`tap inline-flex h-11 items-center gap-1.5 text-xs font-semibold text-muted hover:text-ink ${className}`}>
      <Flag weight="duotone" className="size-4" aria-hidden />{t("Reportar respuesta")}
    </button>
  );
  return (
    <div role="group" aria-label={t("Motivo del reporte")} onKeyDown={(e) => { if (e.key === "Escape") setState("idle"); }} className={`my-1 rounded-2xl bg-cream p-3 text-left animate-fade ${className}`}>
      <p className="text-sm font-bold text-ink">{t("¿Por qué la reportas?")}</p>
      <p className="mt-0.5 text-xs text-muted text-pretty">{t("Nuestro equipo va a leer esta respuesta. Puedes seguir tu caso en Soporte.")}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {ANSWER_REASONS.map(([k, l]) => <button key={k} type="button" disabled={busy} onClick={() => send(k)} className="chip pressable h-11 border border-line bg-white px-4 text-ink hover:border-ink disabled:opacity-50">{t(l)}</button>)}
        <button type="button" disabled={busy} onClick={() => setState("idle")} className="tap h-11 px-3 text-sm font-semibold text-muted underline hover:text-ink">{t("Cancelar")}</button>
      </div>
      {err && <p role="alert" className="mt-2 text-xs font-semibold text-bad">{t(err)}</p>}
    </div>
  );
}
