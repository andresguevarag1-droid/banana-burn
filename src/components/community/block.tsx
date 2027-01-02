"use client";
import { useT } from "@/lib/i18n/client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "@/components/icons";
import { Sheet, SheetTitle } from "@/components/sheet";
import { setBlock } from "@/app/actions/community";

/** Al bloquear, todo lo de esa persona desaparece al instante de la pantalla abierta, sin esperar al servidor. */
const EVENT = "bb:bloqueo";
const hidden = new Set<string>();
function mark(id: string, on: boolean) {
  if (on) hidden.add(id); else hidden.delete(id);
  window.dispatchEvent(new Event(EVENT));
}

export function useBlocked(id: string): boolean {
  const [is, setIs] = useState(false);
  useEffect(() => {
    const read = () => setIs(hidden.has(id));
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, [id]);
  return is;
}

export function BlockChip({ name, onClick }: { name: string; onClick: () => void }) {
  const t = useT();
  return <button type="button" onClick={onClick} className="chip pressable h-11 max-w-full px-4 bg-white border border-line text-bad"><Lock weight="duotone" className="size-4 shrink-0" /><span className="truncate">{t("Bloquear a {name}", { name })}</span></button>;
}

/** Confirmación dentro de una hoja: explica qué cambia antes de bloquear. */
export function BlockConfirm({ userId, name, onCancel, onBlocked }: { userId: string; name: string; onCancel: () => void; onBlocked: () => void }) {
  const t = useT();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function block() {
    setErr(null);
    start(async () => {
      const r = await setBlock(userId, true).catch(() => ({ ok: false, error: "Sin conexión. Intenta de nuevo." }));
      if (!r.ok) { setErr(t(r.error ?? "No pudimos bloquear a esta persona.")); return; }
      onBlocked();
      mark(userId, true);
    });
  }
  return (
    <div className="px-5 pb-5">
      <SheetTitle className="text-xl font-extrabold text-ink text-balance break-words">{t("¿Bloquear a {name}?", { name })}</SheetTitle>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] text-body">
        <li>{t("No verás sus publicaciones, comentarios ni perfil.")}</li>
        <li>{t("Tampoco verá los tuyos ni podrá seguirte.")}</li>
        <li>{t("No le avisamos. Puedes desbloquear en tu perfil.")}</li>
      </ul>
      {err && <p role="alert" className="mt-3 text-sm font-semibold text-bad">{err}</p>}
      <div className="mt-5 grid gap-2">
        <button type="button" onClick={block} disabled={pending} className="btn h-12 px-5 bg-bad text-white">{t(pending ? "Bloqueando…" : "Bloquear")}</button>
        <button type="button" data-autofocus onClick={onCancel} className="btn-ghost h-12 px-5">{t("Cancelar")}</button>
      </div>
    </div>
  );
}

/** "Bloquear a …" en publicaciones y comentarios. */
export function BlockButton({ userId, name }: { userId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <BlockChip name={name} onClick={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)}>
        <BlockConfirm userId={userId} name={name} onCancel={() => setOpen(false)} onBlocked={() => { setOpen(false); router.refresh(); }} />
      </Sheet>
    </>
  );
}

/** Fila de la lista de bloqueados. */
export function UnblockButton({ userId, name }: { userId: string; name: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (done) return <span role="status" className="text-sm font-semibold text-peel">{t("Desbloqueado")}</span>;
  return (
    <span className="flex flex-col items-end">
      <button type="button" disabled={pending} aria-label={t("Desbloquear a {name}", { name })} onClick={() => { setErr(null); start(async () => {
        const r = await setBlock(userId, false).catch(() => ({ ok: false, error: "Sin conexión. Intenta de nuevo." }));
        if (r.ok) { mark(userId, false); setDone(true); } else setErr(t(r.error ?? "No pudimos desbloquear."));
      }); }} className="btn-ghost h-11 px-4 text-sm">{t(pending ? "Un momento…" : "Desbloquear")}</button>
      {err && <span role="alert" className="mt-1 max-w-48 text-right text-xs font-semibold text-bad">{err}</span>}
    </span>
  );
}
