"use client";
// Hoja de permiso antes de enviar datos al proveedor externo (primer mensaje al coach, primera foto de comida) y los
// interruptores de Perfil para retirarlo. El servidor decide siempre: esto solo pregunta (permiso-ia-server.ts).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Toggle } from "@/components/notifications/toggle";
import { Sheet, SheetTitle } from "@/components/sheet";
import { useT } from "@/lib/i18n/client";
import { AI_COPY, AI_KINDS, AI_WHO, type AiKind } from "@/lib/permiso-ia";

const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

async function save(kind: AiKind, ok: boolean): Promise<boolean> {
  try {
    const r = await fetch("/api/permiso-datos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, ok }) });
    return r.ok;
  } catch { return false; }
}

/** `saved` se resuelve cuando el servidor lo guardó. `onYes` corre dentro del toque: iOS solo abre la cámara así. */
type Ask = { kind: AiKind; onYes: (saved: Promise<boolean>) => void; onNo?: () => void };
type Ctx = { ask: (a: Ask) => void; missing: (k: AiKind) => boolean; ready: () => Promise<boolean> };
const ConsentCtx = createContext<Ctx>({ ask: (a) => a.onYes(Promise.resolve(true)), missing: () => false, ready: () => Promise.resolve(true) });
export const useAiConsent = () => useContext(ConsentCtx);

export function AiConsentProvider({ need, children }: { need: AiKind[]; children: React.ReactNode }) {
  const t = useT();
  const [given, setGiven] = useState<AiKind[]>([]);
  const [open, setOpen] = useState<Ask | null>(null);
  // La hoja conserva su texto mientras se cierra.
  const [shown, setShown] = useState<AiKind>("coach");
  const last = useRef<Promise<boolean>>(Promise.resolve(true));
  const ask = useCallback((a: Ask) => { setShown(a.kind); setOpen(a); }, []);
  const missing = useCallback((k: AiKind) => need.includes(k) && !given.includes(k), [need, given]);
  const ready = useCallback(() => last.current, []);
  const ctx = useMemo(() => ({ ask, missing, ready }), [ask, missing, ready]);
  const c = AI_COPY[shown];
  const yes = () => {
    if (!open) return;
    const { kind, onYes } = open;
    const saved = save(kind, true);
    last.current = saved;
    void saved.then((ok) => { if (ok) setGiven((g) => [...g, kind]); });
    setOpen(null);
    onYes(saved);
  };
  const no = () => { const o = open; setOpen(null); o?.onNo?.(); };
  return (
    <ConsentCtx value={ctx}>
      {children}
      <Sheet open={open !== null} onClose={no}><div className="px-5 pb-5">
        <SheetTitle className="text-2xl font-extrabold text-ink text-balance">{t(c.title)}</SheetTitle>
        <dl className="mt-4 space-y-3 text-[15px] leading-relaxed text-body">
          {([["Qué enviamos", c.what], ["Qué no enviamos", c.not], ["A quién", AI_WHO], ["Para qué", c.why]] as const).map(([h, d]) => (
            <div key={h}><dt className="font-extrabold text-ink">{t(h)}</dt><dd>{t(d)}</dd></div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-muted text-pretty">{t(c.no)} {t("Puedes cambiarlo cuando quieras en Perfil, Permisos de datos.")} <Link href="/privacidad" className="font-bold text-ink underline">{t("Política de privacidad")}</Link></p>
        <div className="mt-5 space-y-2">
          <button type="button" onClick={yes} className="btn-primary h-12 w-full">{t("Aceptar y continuar")}</button>
          <button type="button" onClick={no} className="btn-ghost h-12 w-full">{t("No aceptar")}</button>
        </div>
      </div></Sheet>
    </ConsentCtx>
  );
}

export function AiConsentSettings({ need }: { need: AiKind[] }) {
  const t = useT();
  const router = useRouter();
  const [on, setOn] = useState<Record<AiKind, boolean>>({ coach: !need.includes("coach"), foto: !need.includes("foto") });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function change(kind: AiKind, ok: boolean) {
    setBusy(true); setError(false); setOn((s) => ({ ...s, [kind]: ok }));
    const saved = await save(kind, ok);
    if (saved) router.refresh(); else { setOn((s) => ({ ...s, [kind]: !ok })); setError(true); }
    setBusy(false);
  }
  return (
    <div className="space-y-4">
      {AI_KINDS.map((k) => <Toggle key={k} title={t(AI_COPY[k].label)} hint={t("Enviamos {what}", { what: lower(t(AI_COPY[k].what)) })} on={on[k]} disabled={busy} onChange={(v) => void change(k, v)} />)}
      {error && <p role="alert" className="text-sm font-semibold text-bad">{t("No se guardó. Intenta de nuevo.")}</p>}
    </div>
  );
}
