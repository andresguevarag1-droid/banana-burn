"use client";
// Unirse a una temporada incluida en el plan (desde la T2): un toque y al cuestionario. Lo verifica el servidor.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CircleNotch, Gift } from "@/components/icons";
import { track } from "@/components/analytics";

export function SeasonJoin({ slug, name, late }: { slug: string; name: string; late?: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const join = () => start(async () => {
    setError(null);
    const r = await fetch("/api/temporadas/unirme", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!r || !j?.ok) { setError(j?.error ?? "No pudimos sumarte. Revisa tu conexión e intenta de nuevo."); return; }
    track("cta_click", { cta: "temporada-unirme" });
    router.push(`/app/temporadas/${slug}/cuestionario`);
    router.refresh();
  });
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 text-sm font-bold text-peel"><Gift weight="duotone" aria-hidden className="size-5 shrink-0" />Incluida en tu plan</p>
      <button type="button" disabled={pending} onClick={join} className="btn-banana w-full h-14 text-base">
        {pending ? <CircleNotch weight="bold" className="size-5 animate-spin" /> : <>Unirme a {name} <ArrowRight className="size-5" /></>}
      </button>
      {late && late > 1 ? <p className="text-center text-xs text-muted">Entras en la semana {late} de 8, como todos.</p> : null}
      {error && <p role="alert" className="rounded-2xl bg-bad/10 p-3 text-sm font-semibold text-bad">{error}</p>}
    </div>
  );
}
