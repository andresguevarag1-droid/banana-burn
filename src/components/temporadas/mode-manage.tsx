"use client";
// Acciones del Modo deporte: empezar el ciclo siguiente, cancelar al fin del mes pagado o deshacer la cancelación.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleNotch } from "@/components/icons";

type Action = "ciclo" | "cancelar" | "seguir";
const LABEL: Record<Action, string> = { ciclo: "Empezar mi ciclo siguiente", cancelar: "Cancelar el Modo deporte", seguir: "Seguir con el Modo deporte" };

export function ModeAction({ action, label, confirm, variant = "link" }: { action: Action; label?: string; confirm?: string; variant?: "primary" | "link" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = () => start(async () => {
    setError(null);
    const r = await fetch("/api/modo-deporte", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!r || !j?.ok) { setError(j?.error ?? "No pudimos hacerlo. Intenta de nuevo."); return; }
    setAsking(false);
    router.refresh();
  });
  const text = label ?? LABEL[action];
  const cls = variant === "primary" ? "btn-primary w-full h-12" : "tap inline-flex min-h-11 items-center text-sm font-semibold text-muted underline underline-offset-4";
  return (
    <div className="space-y-2">
      {asking && confirm ? (
        <div className="space-y-2 rounded-2xl bg-cream p-3">
          <p className="text-sm text-body text-pretty">{confirm}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={run} className="btn-primary h-11">{pending ? <CircleNotch weight="bold" className="size-4 animate-spin" aria-hidden /> : "Sí, cancelar"}</button>
            <button type="button" onClick={() => setAsking(false)} className="btn-ghost h-11">No, seguir</button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={pending} onClick={() => (confirm ? setAsking(true) : run())} className={cls}>
          {pending ? <CircleNotch weight="bold" className="size-4 animate-spin" aria-hidden /> : text}
        </button>
      )}
      {error && <p role="alert" className="rounded-2xl bg-bad/10 p-3 text-sm font-semibold text-bad">{error}</p>}
    </div>
  );
}
