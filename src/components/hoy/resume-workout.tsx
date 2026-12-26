"use client";
// "Tienes un entreno a medias": lo primero de Hoy cuando salió sin terminar. Junta lo de este teléfono y lo de la nube.
// Seguir abre el mismo entreno donde quedó; Guardar así lo pasa al historial con las series que ya hizo.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Barbell, CircleNotch } from "@/components/icons";
import { queueWorkout, sendQueued } from "@/components/offline/outbox";
import { finishedFrom, isStale, localDay, localDrafts, type Draft } from "@/lib/entreno-en-curso";
import { useT } from "@/lib/i18n/client";

/** El entreno a medias que se muestra: el más reciente, sin los de otros días que se guardan solos. */
export function pickResume(local: Draft[], cloud: Draft[], today: string, now: number): Draft | null {
  const by = new Map<string, Draft>();
  for (const d of [...cloud, ...local]) { const p = by.get(d.key); if (!p || d.savedAt >= p.savedAt) by.set(d.key, d); }
  return [...by.values()].filter((d) => !isStale(d, today, now)).sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}

export function ResumeWorkout({ drafts }: { drafts: Draft[] }) {
  const t = useT();
  const router = useRouter();
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setD(pickResume(localDrafts(localStorage), drafts, localDay(), Date.now()));
    try { read(); } catch { setD(pickResume([], drafts, localDay(), Date.now())); }
  }, [drafts]);
  if (!d) return null;
  const saveNow = async () => {
    const w = finishedFrom(d);
    if (!w) return;
    setBusy(true); setErr(null);
    const r = await sendQueued(queueWorkout(w, d.key));
    setBusy(false);
    if (r?.ok) { setD(null); router.refresh(); } else setErr(r?.error ? t(r.error) : t("Sin señal. Quedó guardado en este teléfono y se sube solo."));
  };
  return (
    <section data-tour="hoy-seguir" aria-labelledby="seguir-title" className="card p-5">
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-banana text-ink"><Barbell weight="duotone" className="size-7" /></span>
        <div className="min-w-0">
          <h2 id="seguir-title" className="text-xl font-extrabold tracking-tight text-ink text-balance">{t("Tienes un entreno a medias")}</h2>
          <p className="text-body tabular-nums">{d.title ? `${t(d.title)}: ` : ""}{t("{done} de {total} series hechas", { done: d.done, total: d.total })}</p>
        </div>
      </div>
      <Link href={d.url} data-cta="hoy-seguir-entreno" className="btn-banana mt-4 h-14 w-full text-base font-extrabold">{t("Seguir donde quedé")}<ArrowRight weight="bold" className="size-5" /></Link>
      <button type="button" onClick={saveNow} disabled={busy} aria-busy={busy} data-cta="hoy-guardar-asi" className="btn-ghost mt-2 h-12 w-full">
        {busy ? <><CircleNotch weight="bold" className="size-5 animate-spin motion-reduce:animate-none" />{t("Guardando…")}</> : t("Guardar lo que hice")}
      </button>
      {err && <p role="alert" className="mt-2 text-sm font-semibold text-ink text-pretty">{err}</p>}
    </section>
  );
}
