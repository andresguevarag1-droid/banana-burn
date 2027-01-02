"use client";
import { useT } from "@/lib/i18n/client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BlockChip, BlockConfirm } from "@/components/community/block";
import { Flag } from "@/components/icons";
import { Sheet, SheetTitle } from "@/components/sheet";
import { report, type ReportReason } from "@/app/actions/community";

const REASONS: [ReportReason, string][] = [["spam", "Spam"], ["acoso", "Acoso"], ["contenido_inapropiado", "Inapropiado"], ["otro", "Otro"]];

/** Reportar un perfil (va a la cola de moderación del panel con la etiqueta "Perfil") o bloquear a la persona. */
export function ReportUser({ userId, name }: { userId: string; name: string }) {
  const t = useT();
  const [view, setView] = useState<"closed" | "report" | "block">("closed");
  const [sent, setSent] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const close = () => setView("closed");
  const send = (k: ReportReason) => start(async () => {
    const r = await report("user", userId, k).catch(() => ({ ok: false, error: "Sin conexión." }));
    setSent(r.ok ? { ok: true, t: t("Gracias, lo revisaremos.") } : { ok: false, t: t(r.error ?? "No pudimos enviar el reporte.") });
  });
  return (
    <>
      <button type="button" onClick={() => setView("report")} aria-haspopup="dialog" aria-label={t("Reportar o bloquear perfil")} className="tap pressable grid place-items-center size-11 rounded-full text-faint hover:bg-cream hover:text-ink"><Flag weight="duotone" className="size-4" /></button>
      <Sheet open={view !== "closed"} onClose={close}>
        {view === "block" ? <BlockConfirm userId={userId} name={name} onCancel={close} onBlocked={() => { close(); router.replace("/app/perfil/bloqueados"); }} /> : (
          <div className="px-5 pb-5">
            <SheetTitle className="text-xl font-extrabold text-ink text-balance break-words">{t("Reportar o bloquear a {name}", { name })}</SheetTitle>
            {!sent?.ok && (
              <>
                <p className="mt-3 text-sm font-bold text-ink">{t("¿Por qué reportas este perfil?")}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {REASONS.map(([k, l]) => <button key={k} type="button" disabled={pending} onClick={() => send(k)} className="chip pressable h-11 px-4 bg-white border border-line text-ink hover:border-ink">{t(l)}</button>)}
                </div>
              </>
            )}
            {sent && <p role={sent.ok ? "status" : "alert"} className={`mt-3 text-sm font-semibold ${sent.ok ? "text-peel" : "text-bad"}`}>{sent.t}</p>}
            <div className="mt-4 border-t border-line pt-4">
              <p className="mb-2 text-sm text-muted">{t("Si no quieres ver más a esta persona:")}</p>
              <BlockChip name={name} onClick={() => setView("block")} />
            </div>
            <button type="button" onClick={close} className="btn-ghost mt-4 h-12 w-full px-5">{t("Cerrar")}</button>
          </div>
        )}
      </Sheet>
    </>
  );
}
