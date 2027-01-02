"use client";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";
import { canNameStore, STORE_MANAGE_URL, type Store } from "@/lib/store-plan";
import { appPlatform } from "@/lib/platform";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowsLeftRight, Banana, BananaFlame, Barbell, BrandIcon, CheckCircle, DownloadSimple, Gorilla, House, PersonSimpleRun, Scales, SignOut, Trash, WarningCircle } from "@/components/icons";
import { updateTraining } from "./actions";
import { safeAction } from "@/lib/action-client";
import { useIsNativeApp } from "@/components/platform-provider";

type Eq = "gym" | "casa" | "mixto" | "ninguno";
type Lv = "principiante" | "intermedio" | "avanzado";
type Mode = "acelerada" | "recomp" | "fuerza";

export function TrainingSettings({ days: d0, equipment: e0, mode: m0, level: l0, minutes: n0 }: { days: number; equipment: Eq; mode: Mode; level: Lv; minutes: number | null }) {
  const t = useT();
  const [level, setLevel] = useState<Lv>(l0);
  const [mins, setMins] = useState<number | null>(n0);
  const [days, setDays] = useState(d0);
  const [eq, setEq] = useState<Eq>(e0);
  const [mode, setMode] = useState<Mode>(m0);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const dirty = days !== d0 || eq !== e0 || mode !== m0 || level !== l0 || mins !== n0;
  const seg = (on: boolean) => `pressable inline-flex items-center justify-center gap-1.5 px-2 h-11 rounded-2xl text-sm font-bold border-2 ${on ? "border-ink bg-banana text-ink" : "border-line bg-white text-muted"}`;
  return (
    <div className="space-y-5">
      <div><p className="text-sm font-bold text-ink mb-2">{t("Días por semana")}</p><div className="grid grid-cols-4 gap-2">{[3, 4, 5, 6].map((n) => <button key={n} onClick={() => setDays(n)} aria-pressed={days === n} className={seg(days === n)}>{n}</button>)}</div></div>
      <div><p className="text-sm font-bold text-ink mb-2">{t("Minutos por sesión")}</p><div className="grid grid-cols-3 sm:grid-cols-6 gap-2">{([[null, "Sin límite"], [15, "15"], [20, "20"], [30, "30"], [45, "45"], [60, "60"]] as const).map(([n, l]) => <button key={l} onClick={() => setMins(n)} aria-pressed={mins === n} className={seg(mins === n)}>{t(l)}</button>)}</div></div>
      {/* Nivel: por debajo de 440 px el ícono va arriba del texto ("Avanzado" con ícono no cabía en un tercio y se salía). */}
      <div><p className="text-sm font-bold text-ink mb-2">{t("Nivel")}</p><div className="grid grid-cols-3 gap-2">{([["principiante", <BrandIcon key="i" name="plant" className="size-5 shrink-0" />, "Inicio"], ["intermedio", <Banana key="i" className="size-5 shrink-0" />, "Medio"], ["avanzado", <Gorilla key="i" className="size-5 shrink-0" />, "Avanzado"]] as const).map(([k, icon, l]) => <button key={k} onClick={() => setLevel(k)} aria-pressed={level === k} className={`${seg(level === k)} max-[439px]:h-auto max-[439px]:min-h-14 max-[439px]:flex-col max-[439px]:gap-0.5 max-[439px]:py-1.5`}>{icon}{t(l)}</button>)}</div></div>
      <div><p className="text-sm font-bold text-ink mb-2">{t("Dónde entrenas")}</p><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{([["gym", <Barbell key="i" weight="duotone" className="size-5 shrink-0" />, "Gym"], ["mixto", <ArrowsLeftRight key="i" weight="duotone" className="size-5 shrink-0" />, "Ambos"], ["casa", <House key="i" weight="duotone" className="size-5 shrink-0" />, "Casa"], ["ninguno", <PersonSimpleRun key="i" weight="duotone" className="size-5 shrink-0" />, "Sin equipo"]] as const).map(([k, icon, l]) => <button key={k} onClick={() => setEq(k)} aria-pressed={eq === k} className={seg(eq === k)}>{icon}{t(l)}</button>)}</div>
        {eq === "ninguno" && <p className="mt-2 text-xs text-muted">{t("Solo peso corporal en un espacio de 2 × 2 m: búlgaras, flexiones pica, remo invertido en una mesa…")}</p>}
        {eq === "casa" && <p className="mt-2 text-xs text-muted">{t("Usamos mancuernas, bandas y peso corporal: goblet en vez de sentadilla con barra, remo invertido en vez de dominadas…")}</p>}</div>
      <div><p className="text-sm font-bold text-ink mb-2">{t("Ritmo")}</p><div className="grid grid-cols-1 sm:grid-cols-3 gap-2">{([["acelerada", <BananaFlame key="i" className="size-5 shrink-0" />, "Bajar grasa (−500)"], ["recomp", <Scales key="i" weight="duotone" className="size-5 shrink-0" />, "Recomposición (−200)"], ["fuerza", <Barbell key="i" weight="duotone" className="size-5 shrink-0" />, "Ganar fuerza (+250)"]] as const).map(([k, icon, l]) => <button key={k} onClick={() => setMode(k)} aria-pressed={mode === k} className={seg(mode === k)}>{icon}{t(l)}</button>)}</div></div>
      <div className="flex items-center gap-3">
        <button disabled={!dirty || pending} onClick={() => start(async () => { const r = await safeAction(updateTraining({ days, equipment: eq, mode, level, minutes: mins })); setMsg(r.ok ? { ok: true, t: t(r.demo ? "Demo: no se guardó." : "Plan actualizado") } : { ok: false, t: t(r.error ?? "No pudimos guardar tu plan. Intenta de nuevo.") }); if (r.ok) router.refresh(); })} className="btn-primary h-11 px-6">{t(pending ? "Guardando…" : "Guardar cambios")}</button>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`flex items-center gap-1.5 text-sm font-semibold ${msg.ok ? "text-peel" : "text-bad"}`}>{msg.ok ? <CheckCircle weight="fill" className="size-4 shrink-0" /> : <WarningCircle weight="fill" className="size-4 shrink-0" />}{msg.t}</p>}
      </div>
    </div>
  );
}

export function DataControls({ store }: { /** Su plan lo cobra Apple o Google Play: borrar la cuenta no lo cancela. */ store?: Store }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // App nativa: el WebView no descarga archivos; se guarda en el teléfono y se abre Compartir (src/lib/native/files.ts).
  const native = useIsNativeApp();
  const [exporting, setExporting] = useState(false);
  const [exportErr, setExportErr] = useState<string | null>(null);
  const exportNative = async () => {
    setExporting(true); setExportErr(null);
    try {
      const res = await fetch("/api/cuenta/exportar", { credentials: "same-origin" });
      if (!res.ok) throw new Error("exportar");
      const { shareTextFile } = await import("@/lib/native/files");
      await shareTextFile(`banana-burn-mis-datos-${new Date().toISOString().slice(0, 10)}.json`, await res.text(), t("Mis datos de Banana Burn"));
    } catch (e) {
      // Cerrar la hoja de Compartir no es un error.
      if (!/cancel/i.test(String((e as Error)?.message ?? e))) setExportErr(t("No pudimos preparar tus datos. Intenta de nuevo."));
    } finally {
      setExporting(false);
    }
  };
  return (
    <div className="space-y-3">
      {native
        ? <button type="button" onClick={exportNative} disabled={exporting} className="btn-ghost w-full h-12 justify-start px-4"><DownloadSimple weight="bold" className="size-5" />{t(exporting ? "Preparando tus datos" : "Descargar mis datos (JSON)")}</button>
        : <a href="/api/cuenta/exportar" className="btn-ghost w-full h-12 justify-start px-4"><DownloadSimple weight="bold" className="size-5" />{t("Descargar mis datos (JSON)")}</a>}
      {exportErr && <p role="alert" className="text-sm font-semibold text-bad">{exportErr}</p>}
      <form action="/auth/salir" method="post"><button className="btn-ghost w-full h-12 justify-start px-4"><SignOut weight="bold" className="size-5" />{t("Cerrar sesión")}</button></form>
      {!open ? (
        <button onClick={() => setOpen(true)} className="btn w-full h-12 justify-start px-4 text-bad hover:bg-bad/5"><Trash weight="bold" className="size-5" />{t("Borrar mi cuenta")}</button>
      ) : (
        <div className="rounded-3xl border-2 border-bad/30 bg-bad/5 p-4 space-y-3">
          <p className="font-bold text-bad">{t("¿Borrar tu cuenta para siempre?")}</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-body">
            <li>{t("Se eliminan tu perfil, pesos, medidas, fotos, entrenos, comidas, publicaciones y conversaciones con el coach.")}</li>
            {store
              // Se ve solo después de tocar t("Borrar mi cuenta"), así que aquí ya se sabe la plataforma.
              ? !canNameStore(store, appPlatform())
                ? <li><b>{t("Tu plan se seguirá cobrando si no lo cancelas antes.")}</b> {t("Nosotros no podemos cancelarlo: hazlo en la tienda de apps donde lo compraste.")}</li>
                : store === "apple"
                  ? <li><b>{t("Apple te seguirá cobrando si no cancelas antes.")}</b> {t("Nosotros no podemos cancelarlo: en tu iPhone abre Ajustes, tu nombre, Suscripciones.")} <a className="underline underline-offset-2" href={STORE_MANAGE_URL.apple} target="_blank" rel="noopener noreferrer">{t("Cancelar en Apple")}</a></li>
                  : <li><b>{t("Google Play te seguirá cobrando si no cancelas antes.")}</b> {t("Nosotros no podemos cancelarlo: en Google Play toca tu foto, Pagos y suscripciones, Suscripciones.")} <a className="underline underline-offset-2" href={STORE_MANAGE_URL.google} target="_blank" rel="noopener noreferrer">{t("Cancelar en Google Play")}</a></li>
              : <li>{t("Si tienes una suscripción, la cancelamos automáticamente: no habrá más cobros.")}</li>}
            <li>{t("No se puede deshacer. Si quieres una copia, descarga tus datos primero.")}</li>
          </ul>
          <label htmlFor="confirmar-borrado" className="block text-sm font-bold text-ink">{rich(t("Para confirmar, escribe {word}"), { word: <b>BORRAR</b> })}</label>
          <input id="confirmar-borrado" value={text} onChange={(e) => setText(e.target.value.toUpperCase())} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="input h-11 text-[16px]" />
          {err && <p role="alert" className="text-sm font-semibold text-bad">{err}</p>}
          <div className="flex gap-2">
            <button onClick={() => { setOpen(false); setText(""); }} className="btn-ghost h-11 flex-1">{t("Cancelar")}</button>
            <button disabled={text.trim() !== "BORRAR" || pending} onClick={() => start(async () => {
              const r = await fetch("/api/cuenta/borrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: text.trim() }) }).then((x) => x.json()).catch(() => ({ ok: false }));
              // En la app nativa la cuenta borrada vuelve al login (la landing es de la web).
              if (r.ok) { window.location.href = r.demo ? "/app" : native ? "/entrar" : "/?cuenta=borrada"; } else setErr(t(r.error ?? "No pudimos borrar tu cuenta. Intenta de nuevo."));
            })} className="btn h-11 flex-1 bg-bad text-white disabled:opacity-40">{t(pending ? "Borrando…" : t("Borrar mi cuenta"))}</button>
          </div>
        </div>
      )}
    </div>
  );
}
