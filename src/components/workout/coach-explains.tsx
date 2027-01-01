"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Monkey, SpeakerHigh, SpeakerSlash, X } from "@/components/icons";
import { RichTip } from "@/components/rich-tip";
import { coachScript } from "@/lib/coach-script";
import type { Technique } from "@/lib/engine/technique";
import { canSpeak, hush, sayAll } from "./device";
import { isEs } from "./lang";
import { useLang } from "./use-lang";

type Explained = Pick<Technique, "how" | "cues" | "err" | "mono">;
const named = (text: string, coach?: string) => (coach ? text.replaceAll("Coach Banana", coach) : text);

/** Botón para que el coach explique el ejercicio en voz alta; otro toque lo calla. No aparece si el teléfono no tiene voz. */
export function ListenCoach({ name, tech, coach }: { name: string; tech: Explained; coach?: string }) {
  const L = useLang(), { t } = L;
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  const playing = useRef(false);
  useEffect(() => { setCan(canSpeak()); return () => { if (playing.current) hush(); }; }, []);
  if (!can || !tech.how.length) return null;
  const set = (v: boolean) => { playing.current = v; setOn(v); };
  return (
    <button type="button" aria-pressed={on} className="btn-ghost w-full"
      onClick={() => { if (on) { set(false); hush(); return; } set(true); sayAll(coachScript(name, { ...tech, mono: named(tech.mono, coach) }, t), () => set(false), !isEs(L)); }}>
      {on ? <SpeakerSlash weight="bold" className="size-5" /> : <SpeakerHigh weight="bold" className="size-5" />}
      {on ? t("Parar la explicación") : t("Escuchar a {coach}", { coach: coach ?? "Coach Banana" })}
    </button>
  );
}

/** El coach explica cómo se hace: pasos, claves, errores y su consejo. La misma en el entreno y en los circuitos. */
export function CoachExplains({ name, tech, coach }: { name: string; tech: Explained; coach?: string }) {
  const { t } = useLang();
  return (
    <>
      <p className="flex items-center gap-2 font-extrabold text-ink"><Monkey className="size-6 shrink-0 text-banana-ink" />{t("{coach} te explica cómo se hace", { coach: coach ?? "Coach Banana" })}</p>
      <ListenCoach name={name} tech={tech} coach={coach} />
      {tech.how.length > 0 && <ol className="space-y-2">{tech.how.map((h, i) => <li key={i} className="flex gap-2.5"><span className="grid place-items-center size-6 shrink-0 rounded-full bg-banana text-xs font-bold text-ink">{i + 1}</span><span>{h}</span></li>)}</ol>}
      {tech.cues.length > 0 && <div className="flex flex-wrap gap-2">{tech.cues.map((c) => <span key={c} className="chip bg-peel/10 text-peel"><Check weight="bold" className="size-3.5" />{c}</span>)}</div>}
      {tech.err.length > 0 && <div className="space-y-1"><p className="text-sm font-extrabold text-ink">{t("Evita:")}</p>{tech.err.map((c) => <p key={c} className="flex gap-1.5 text-sm text-ember-ink"><X weight="bold" className="mt-0.5 size-4 shrink-0" />{c}</p>)}</div>}
      {tech.mono && <p className="flex gap-2.5 rounded-2xl bg-white p-3 text-sm"><Monkey className="size-6 shrink-0 text-banana-ink" /><span><RichTip text={named(tech.mono, coach)} /></span></p>}
    </>
  );
}
