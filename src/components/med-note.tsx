"use client";
import { useEffect, useState } from "react";
import { WarningCircle } from "@/components/icons";
import { useT } from "@/lib/i18n/client";

// 31 dic 2026: marcar una condición de salud ya no impide ver el plan. A cambio, antes de entrenar se le recuerda hablar con
// su médico hasta que diga que ya lo hizo. Vive solo en este teléfono: no dice qué marcó ni se manda al servidor.
export const MED_KEY = "bb_medico";
export function setMedNote(on: boolean) { try { if (on) localStorage.setItem(MED_KEY, "1"); else localStorage.removeItem(MED_KEY); } catch { /* sin almacenamiento */ } }

export function MedNote({ className = "" }: { className?: string }) {
  const [on, setOn] = useState(false);
  const t = useT();
  useEffect(() => { try { setOn(localStorage.getItem(MED_KEY) === "1"); } catch { /* sin almacenamiento */ } }, []);
  if (!on) return null;
  return (
    <div role="note" className={`rounded-2xl bg-white p-4 text-left text-sm text-body ${className}`}>
      <p className="flex items-start gap-2 font-bold text-ink"><WarningCircle weight="duotone" aria-hidden className="size-5 shrink-0 text-ember-ink" />{t("Habla con tu médico antes de entrenar.")}</p>
      <p className="mt-1">{t("Si sientes dolor de pecho, mareo o falta de aire, detente y busca atención médica.")}</p>
      <button type="button" onClick={() => { setMedNote(false); setOn(false); }} className="tap mt-1 inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4">{t("Ya hablé con mi médico")}</button>
    </div>
  );
}
