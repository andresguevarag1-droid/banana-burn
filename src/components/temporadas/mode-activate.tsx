"use client";
// Activar el Modo deporte (o cambiar de deporte). Con el Modo vivo o el regalo, cambia sin cobrar. Si no, muestra la
// autorización del cobro mensual arriba del botón y cobra el primer mes con la tarjeta guardada. Todo lo decide el servidor.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, CircleNotch } from "@/components/icons";
import { track } from "@/components/analytics";
import { MODE_CONSENT_VERSION, MODE_PRICE_MINOR, modeConsentText, modeSlug } from "@/lib/modo-deporte";
import type { SportId } from "@/lib/seasons";

export function ModeActivate({ sport, name, mode, free, price }: { sport: SportId; name: string; mode: string; free: boolean; price: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<{ text: string; code?: string } | null>(null);
  const go = () => start(async () => {
    setError(null);
    const r = await fetch("/api/modo-deporte", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "activar", sport, accepted: free ? null : { version: MODE_CONSENT_VERSION, amountMinor: MODE_PRICE_MINOR } }),
    }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; error?: string; code?: string; charged?: boolean } | null;
    if (!r || !j?.ok) { setError({ text: j?.error ?? "No pudimos activarlo. Revisa tu conexión e intenta de nuevo.", code: j?.code }); return; }
    track("cta_click", { cta: j.charged ? "modo-deporte-activar" : "modo-deporte-cambiar" });
    router.push(`/app/temporadas/${modeSlug(sport)}/cuestionario`);
    router.refresh();
  });
  return (
    <div className="space-y-2">
      {!free && <p className="text-xs text-muted text-pretty">{modeConsentText(name, price)}</p>}
      <button type="button" disabled={pending} onClick={go} className="btn-banana w-full h-14 text-base">
        {pending ? <CircleNotch weight="bold" className="size-5 animate-spin" aria-hidden /> : <>{free ? `Cambiar a ${mode}` : `Activar ${mode} por ${price} USD al mes`}<ArrowRight className="size-5" aria-hidden /></>}
      </button>
      {error && (
        <p role="alert" className="rounded-2xl bg-bad/10 p-3 text-sm font-semibold text-bad text-pretty">
          {error.text}{" "}
          {(error.code === "sin_tarjeta" || error.code === "sin_plan") && <Link href="/app/suscripcion" className="underline">Ir a Mi plan</Link>}
        </p>
      )}
    </div>
  );
}
