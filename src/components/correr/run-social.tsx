"use client";
// Tus tenis, la tabla semanal (opcional) y compartir una carrera en la comunidad (sin mapa).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleNotch, Sneaker, Trophy, Users } from "@/components/icons";
import { createPost } from "@/app/actions/community";
import type { BoardRow, Shoe } from "@/lib/running-server";
import { M_PER_MI } from "@/lib/i18n/run-lang";
import { useRunLang } from "./use-run-lang";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
  const j = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
  return res?.ok ? null : j?.error ?? "Revisa tu conexión e intenta de nuevo.";
}

export function ShoeCard({ shoe }: { shoe: Shoe | null }) {
  const router = useRouter();
  const L = useRunLang(), { t } = L;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [startKm, setStartKm] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pct = shoe ? Math.min(100, Math.round((shoe.km / 700) * 100)) : 0;
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); const err = await call("/api/correr/tenis", "POST", { name, startKm: L.miles ? ((Number(startKm.replace(",", ".")) || 0) * M_PER_MI) / 1000 : startKm }); setBusy(false); if (err) { setError(L.text(err)); return; } setOpen(false); router.refresh(); };
  return (
    <section className="card space-y-3 p-5" aria-labelledby="shoes">
      <h2 id="shoes" className="flex items-center gap-2 text-xl font-extrabold text-ink"><Sneaker weight="duotone" className="size-6 text-[var(--run)]" />{t("Tus tenis")}</h2>
      {shoe ? (
        <>
          <div className="flex items-baseline justify-between gap-2"><p className="font-bold text-ink">{shoe.name}</p><p className="text-2xl font-extrabold tabular-nums text-ink">{L.num(shoe.km)} {L.unit}</p></div>
          <div className="h-3 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={L.u("Uso de tus tenis sobre 700 km", "Uso de tus tenis sobre 435 millas")}><div className={`h-full rounded-full ${shoe.km >= 600 ? "bg-[var(--run)]" : "bg-ink"}`} style={{ width: `${Math.max(2, pct)}%` }} /></div>
          <p className="text-sm text-body">{shoe.km >= 800 ? L.u("Ya pasaron los 800 km: es buen momento para cambiarlos.", "Ya pasaron las 500 millas: es buen momento para cambiarlos.") : shoe.km >= 600 ? L.u("Entre 600 y 800 km la amortiguación suele bajar. Fíjate cómo se sienten tus piernas.", "Entre 370 y 500 millas la amortiguación suele bajar. Fíjate cómo se sienten tus piernas.") : L.u("Te quedan unos {n} km antes de empezar a pensar en cambiarlos.", "Te quedan unas {n} millas antes de empezar a pensar en cambiarlos.", { n: Math.round(L.num(600 - shoe.km)) })}</p>
        </>
      ) : <p className="text-sm text-body">{L.u("Agrega tus tenis y te avisamos cuando lleguen a 600 a 800 km, cuando la amortiguación suele bajar.", "Agrega tus tenis y te avisamos cuando lleguen a 370 a 500 millas, cuando la amortiguación suele bajar.")}</p>}
      {open ? (
        <form onSubmit={save} className="space-y-2">
          <label className="block space-y-1"><span className="text-sm font-bold text-ink">{t("Nombre")}</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t("Mis tenis de diario")} required /></label>
          <label className="block space-y-1"><span className="text-sm font-bold text-ink">{L.u("Km que ya tenían", "Millas que ya tenían")}</span><input className="input" inputMode="decimal" value={startKm} onChange={(e) => setStartKm(e.target.value)} /></label>
          {error && <p role="alert" className="text-sm font-semibold text-bad">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary h-12 w-full">{busy && <CircleNotch weight="bold" className="size-5 animate-spin" />}{t("Guardar tenis")}</button>
        </form>
      ) : <button type="button" onClick={() => setOpen(true)} className="btn-ghost h-12 w-full">{shoe ? t("Estrené tenis nuevos") : t("Agregar mis tenis")}</button>}
    </section>
  );
}

export function BoardCard({ joined, board }: { joined: boolean; board: BoardRow[] }) {
  const router = useRouter();
  const L = useRunLang(), { t } = L;
  const [busy, setBusy] = useState(false);
  const toggle = async () => { setBusy(true); await call("/api/correr/tabla", joined ? "DELETE" : "POST"); setBusy(false); router.refresh(); };
  return (
    <section className="card space-y-3 p-5" aria-labelledby="board">
      <h2 id="board" className="flex items-center gap-2 text-xl font-extrabold text-ink"><Trophy weight="duotone" className="size-6 text-[var(--run)]" />{t("Tabla de la semana")}</h2>
      {joined ? (
        board.length ? (
          <ol className="divide-y divide-line">{board.map((b) => <li key={b.pos} className={`flex items-center gap-3 py-2 ${b.me ? "font-extrabold text-ink" : "text-body"}`}><span className="w-6 text-right tabular-nums text-muted">{b.pos}</span><span className="min-w-0 flex-1 truncate">{b.me ? `${b.name} ${t("(tú)")}` : b.name}</span><span className="tabular-nums">{L.num(b.km)} {L.unit}</span></li>)}</ol>
        ) : <p className="text-sm text-body">{t("Todavía nadie corre esta semana. Sal y estrena la tabla.")}</p>
      ) : <p className="text-sm text-body">{L.u("Compara tus km de la semana con otras personas que también se suman. Solo se ve tu nombre y tus km; nunca tus recorridos.", "Compara tus millas de la semana con otras personas que también se suman. Solo se ve tu nombre y tus millas; nunca tus recorridos.")}</p>}
      <button type="button" onClick={() => void toggle()} disabled={busy} className={joined ? "btn-ghost h-12 w-full" : "btn-primary h-12 w-full"}><Users weight="duotone" className="size-5" />{joined ? t("Salirme de la tabla") : t("Sumarme a la tabla")}</button>
    </section>
  );
}

export function ShareRunToCommunity({ km, time, pace }: { km: string; time: string; pace: string }) {
  const L = useRunLang(), { t } = L;
  const [state, setState] = useState<"idle" | "busy" | "done" | string>("idle");
  const share = async () => {
    setState("busy");
    const r = await createPost(t("Corrí {dist} en {time}, a {pace}. Registrado en Banana Run.", { dist: `${km} ${L.unit}`, time, pace: `${pace}/${L.unit}` }), undefined, null);
    setState(r.ok ? "done" : t(r.error ?? "No pudimos publicar."));
  };
  if (state === "done") return <p role="status" className="rounded-2xl bg-paper p-3 text-sm font-semibold text-ink">{t("Listo, tu carrera está en la comunidad.")}</p>;
  return (
    <div className="space-y-1">
      <button type="button" onClick={() => void share()} disabled={state === "busy"} className="btn-ghost h-12 w-full"><Users weight="duotone" className="size-5" />{t("Compartir en la comunidad")}</button>
      <p className="text-xs text-muted">{L.u("Solo tus km, tu tiempo y tu ritmo. Sin mapa.", "Solo tus millas, tu tiempo y tu ritmo. Sin mapa.")}</p>
      {state !== "idle" && state !== "busy" && <p role="alert" className="text-sm font-semibold text-bad">{state}</p>}
    </div>
  );
}
