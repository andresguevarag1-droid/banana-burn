"use client";
// "Foto de tu comida": elegir la foto, esperar la lectura y la tabla de nutrición que la persona corrige antes de guardar.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Camera, Info, Plus, X } from "@/components/icons";
import { ReportAnswer } from "@/components/report-answer";
import { useAiConsent } from "@/components/permiso-ia";
import type { FotoQuestion, FotoResult } from "@/lib/foto-comida";
import { FOTO_FAILED, FOTO_SIDE } from "@/lib/foto-comida-reglas";
import { ingAmount, sumIngs, type RecipeIng } from "@/lib/user-recipes";
import { SLOTS_MEAL, type Slot } from "@/lib/meals-shared";
import { g1, n0, scaleIng } from "./food-parts";
import { useT } from "@/lib/i18n/client";

/** Reduce la foto en el teléfono: sube rápido con datos móviles y pierde la ubicación que guardan las cámaras. */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, FOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.82));
    if (!b) throw new Error("canvas");
    return b;
  } finally { URL.revokeObjectURL(url); }
}

export async function readPhoto(file: File, signal: AbortSignal): Promise<FotoResult> {
  try {
    const body = new FormData();
    body.append("foto", await shrink(file), "comida.jpg");
    const r = await fetch("/api/comida/foto", { method: "POST", body, signal });
    const j = (await r.json().catch(() => null)) as FotoResult | null;
    return j && typeof j.ok === "boolean" ? j : { ok: false, error: FOTO_FAILED };
  } catch { return { ok: false, error: FOTO_FAILED }; }
}

/** Botón que abre la cámara o la galería del teléfono. */
export function PhotoButton({ onFile, tour, className = "" }: { onFile: (f: File) => void; tour?: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const consent = useAiConsent();
  const t = useT();
  const open = () => (consent.missing("foto") ? consent.ask({ kind: "foto", onYes: () => input.current?.click() }) : input.current?.click());
  return (
    <>
      <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
      <button type="button" data-tour={tour} onClick={open} className={`pressable flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left hover:border-ink/40 ${className}`}>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-banana text-ink"><Camera weight="fill" className="size-6" /></span>
        <span className="min-w-0"><span className="block font-extrabold text-ink">{t("Foto de tu comida")}</span><span className="block text-xs text-muted">{t("Te damos sus calorías y macros. No guardamos la foto.")}</span></span>
      </button>
    </>
  );
}

export type Shot = { url: string; error: string | null };

export function PhotoWait({ shot, onFile, onSearch }: { shot: Shot; onFile: (f: File) => void; onSearch: () => void }) {
  const t = useT();
  return (
    <div className="space-y-3 animate-enter">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={shot.url} alt={t("Tu comida")} className="max-h-[42dvh] w-full rounded-2xl bg-cream object-cover" />
      {shot.error ? (
        <>
          <p role="alert" className="text-sm font-semibold text-ink">{t(shot.error)}</p>
          <PhotoButton onFile={onFile} />
          <button onClick={onSearch} className="btn-ghost h-11 w-full">{t("Buscar mi comida")}</button>
        </>
      ) : (
        <div role="status" className="space-y-2">
          <p className="font-extrabold text-ink">{t("Calculando tu comida")}</p>
          <p className="text-sm text-muted">{t("Tarda unos segundos. Luego te hacemos unas preguntas para afinar la tabla.")}</p>
          {[0, 1, 2].map((i) => <div key={i} aria-hidden className="h-10 animate-pulse rounded-xl bg-white" />)}
        </div>
      )}
    </div>
  );
}

/** Preguntas sobre lo que la foto no muestra. Todas en una pantalla y ninguna obligatoria: sin respuesta, queda el estimado. */
export function PhotoQuestions({ url, questions, answers, setAnswer, onDone }: { url: string | null; questions: FotoQuestion[]; answers: (number | null)[]; setAnswer: (q: number, o: number | null) => void; onDone: () => void }) {
  const t = useT();
  const id = useId();
  return (
    <div className="space-y-5 animate-enter">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url && <img src={url} alt={t("Tu comida")} className="size-16 shrink-0 rounded-2xl object-cover" />}
        <p className="text-sm text-muted">{t("Esto no se ve en la foto y cambia el total. Si no sabes alguna, déjala sin responder.")}</p>
      </div>
      {questions.map((q, i) => (
        <fieldset key={i} className="space-y-2">
          <legend className="font-extrabold text-ink">{t(q.text)}</legend>
          <div className="flex flex-wrap gap-2">
            {q.options.map((o, j) => {
              const on = answers[i] === j;
              return <button key={o.label} type="button" aria-pressed={on} aria-describedby={`${id}-tip`} onClick={() => setAnswer(i, on ? null : j)}
                className={`tap pressable min-h-11 rounded-2xl border px-4 py-2 text-left text-sm font-bold text-ink ${on ? "border-ink bg-banana" : "border-line bg-white hover:border-ink/40"}`}>{t(o.label)}</button>;
            })}
          </div>
        </fieldset>
      ))}
      <button onClick={onDone} className="btn-primary h-12 w-full">{t("Ver mi tabla")}</button>
      <p id={`${id}-tip`} className="sr-only">{t("Toca de nuevo para quitar la respuesta.")}</p>
    </div>
  );
}

// En un teléfono de 320 px las columnas se ajustan: el nombre y los gramos no se cortan ni se enciman.
const COLS = "grid grid-cols-[minmax(0,1fr)_3rem_2.4rem_2.4rem_2.4rem_2rem] items-center gap-x-1 max-[359px]:grid-cols-[minmax(0,1fr)_2.6rem_2.1rem_2.1rem_2.1rem_1.5rem] max-[359px]:gap-x-0.5";

/** Tabla de nutrición de la foto: gramos editables, totales en vivo y guardar en la comida elegida. */
export function PhotoTable({ url, items, setItems, name, setName, autoName, slot, setSlot, busy, onLog, onSave, onAddMore, onAnswers }: {
  url: string | null; items: RecipeIng[]; setItems: (f: (x: RecipeIng[]) => RecipeIng[]) => void; name: string; setName: (s: string) => void; autoName: string;
  slot: Slot; setSlot: (s: Slot) => void; busy: boolean; onLog: () => void; onSave: () => void; onAddMore: () => void; onAnswers?: () => void;
}) {
  const t = useT();
  const tot = useMemo(() => sumIngs(items), [items]);
  const id = useId();
  return (
    <div className="space-y-3 animate-enter">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url && <img src={url} alt={t("Tu comida")} className="size-16 shrink-0 rounded-2xl object-cover" />}
        <label htmlFor={id} className="min-w-0 flex-1 text-xs font-bold text-ink">{t("Nombre")}
          <input id={id} value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} placeholder={autoName} maxLength={80} className="input mt-1 h-11" />
        </label>
      </div>
      <div role="table" aria-label={t("Tabla de nutrición")} className="overflow-hidden rounded-2xl border border-line bg-white">
        <div role="row" className={`${COLS} bg-cream px-2.5 py-2 text-right text-[11px] font-bold text-muted`}>
          <span role="columnheader" className="text-left">{t("Alimento")}</span><span role="columnheader">Kcal</span>
          <span role="columnheader"><abbr title={t("Proteína")} className="no-underline">{t("Prot.")}</abbr></span><span role="columnheader"><abbr title={t("Carbohidratos")} className="no-underline">{t("Carb.")}</abbr></span><span role="columnheader">{t("Grasa")}</span><span role="columnheader" className="sr-only">{t("Quitar")}</span>
        </div>
        {items.map((i, ix) => <Row key={`${i.ref ?? i.name}-${ix}-${items.length}`} i={i}
          onChange={(n) => setItems((x) => x.map((y, j) => (j === ix ? n : y)))} onRemove={() => setItems((x) => x.filter((_, j) => j !== ix))} />)}
        <div role="row" aria-live="polite" className={`${COLS} border-t-2 border-ink px-2.5 py-3 text-right text-sm font-extrabold text-ink tabular-nums`}>
          <span role="rowheader" className="text-left">{t("Total")}</span><span role="cell">{n0(tot.kcal)}</span><span role="cell">{g1(tot.protein)}</span><span role="cell">{g1(tot.carbs)}</span><span role="cell">{g1(tot.fat)}</span><span role="cell" />
        </div>
      </div>
      <p className="flex items-start gap-2 text-xs text-muted"><Info weight="bold" aria-hidden className="mt-px size-4 shrink-0" /><span>{t("Es un estimado. El aceite, el azúcar y lo que queda debajo no se ven: corrige los gramos si sabes cuánto era.")}</span></p>
      <ReportAnswer source="foto" text={items.map((i) => `${i.name}: ${i.grams ?? "?"} g, ${n0(i.kcal)} kcal`).join("\n")} className="-my-2" />
      {onAnswers && <button onClick={onAnswers} className="btn-ghost h-11 w-full">{t("Cambiar mis respuestas")}</button>}
      <button onClick={onAddMore} className="pressable inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-line text-sm font-bold text-muted hover:border-ink/40 hover:text-ink"><Plus weight="bold" className="size-4" />{t("Agregar un alimento")}</button>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label={t("Guardar en")}>
        {SLOTS_MEAL.map((s) => <button key={s.id} role="radio" aria-checked={slot === s.id} onClick={() => setSlot(s.id)} className={`tap pressable h-11 rounded-xl text-sm font-bold ${slot === s.id ? "bg-banana text-ink" : "border border-line bg-white text-muted hover:text-ink"}`}>{t(s.n).split(" ")[0]}</button>)}
      </div>
      <div className="grid gap-1.5">
        <button disabled={!items.length || busy} onClick={onLog} className="btn-primary h-12 w-full disabled:opacity-50">{t("Guardar en {slot}", { slot: t(SLOTS_MEAL.find((s) => s.id === slot)!.n).split(" ")[0].toLowerCase() })}</button>
        <button disabled={!items.length || busy} onClick={onSave} className="btn-ghost h-11 w-full disabled:opacity-50">{t("Guardar en Mis recetas")}</button>
      </div>
    </div>
  );
}

function Row({ i, onChange, onRemove }: { i: RecipeIng; onChange: (i: RecipeIng) => void; onRemove: () => void }) {
  const t = useT();
  // Siempre se escala desde los valores originales: al escribir 1, 16, 160 no se acumulan redondeos.
  const [base] = useState(i);
  const [txt, setTxt] = useState(String(i.grams ?? ""));
  useEffect(() => { setTxt(String(i.grams ?? "")); }, [i.grams]);
  // Los totales cambian mientras se escribe. Si queda vacío, al salir vuelve el último valor válido.
  const type = (s: string) => { const d = s.replace(/[^0-9]/g, "").slice(0, 4); setTxt(d); const g = Number(d); if (g > 0 && g <= 3000) onChange(scaleIng(base, { grams: g })); };
  return (
    <div role="row" className={`${COLS} border-t border-line px-2.5 py-2 text-right text-sm font-semibold text-ink tabular-nums`}>
      <span role="rowheader" className="min-w-0 text-left">
        <span className="line-clamp-2 leading-snug">{i.name}</span>
        {i.grams ? (
          <label className="mt-1 inline-flex h-11 w-24 max-w-full items-center gap-1 rounded-xl border border-line px-2.5 max-[359px]:px-1.5 focus-within:border-ink">
            <input value={txt} onChange={(e) => type(e.target.value)} onBlur={() => setTxt(String(i.grams))} inputMode="numeric" aria-label={t("Gramos de {name}", { name: i.name })} className="w-full min-w-0 bg-transparent text-[16px] font-bold outline-none" />
            <span className="text-sm font-bold text-muted">g</span>
          </label>
        ) : <span className="block text-xs text-muted">{ingAmount(i)}</span>}
      </span>
      <span role="cell">{n0(i.kcal)}</span><span role="cell">{g1(i.protein)}</span><span role="cell">{g1(i.carbs)}</span><span role="cell">{g1(i.fat)}</span>
      <span role="cell"><button onClick={onRemove} aria-label={t("Quitar {name}", { name: i.name })} className="tap pressable -mr-2 grid size-11 place-items-center rounded-full text-muted hover:bg-cream hover:text-ink"><X weight="bold" className="size-4" /></button></span>
    </div>
  );
}
