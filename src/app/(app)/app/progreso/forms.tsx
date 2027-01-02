"use client";
import { netMessage } from "@/lib/action-client";
import { useActionState, useState } from "react";
import { useT, useUnits } from "@/lib/i18n/client";
import { cmToFtIn, ftInToCm, kgToLb, lbToKg } from "@/lib/i18n/format";
import { saveProfile, type FormState } from "./actions";
import type { Athlete } from "@/lib/athlete";

function Msg({ s }: { s: FormState }) {
  const t = useT();
  if (s.ok) return <p className="text-sm font-semibold text-peel">{t(s.ok)}</p>;
  if (s.error) return <p role="alert" className="text-sm font-semibold text-bad">{t(s.error)}</p>;
  return null;
}

function F({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className="block space-y-1.5"><span className="text-sm font-semibold text-ink">{label}</span><input {...p} className="input h-12" /></label>;
}

/** Peso: se escribe en la unidad de la persona y se envía en kg. */
function Mass({ label, labelLb, name, kg }: { label: string; labelLb: string; name: string; kg: number }) {
  const lb = useUnits() === "imperial";
  const [v, setV] = useState(() => String(Math.round(kgToLb(kg) * 10) / 10));
  if (!lb) return <F label={label} name={name} inputMode="decimal" defaultValue={kg} required />;
  const n = Number(v.replace(",", "."));
  return <><F label={labelLb} inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} required /><input type="hidden" name={name} value={n ? Math.round(lbToKg(n) * 10) / 10 : ""} /></>;
}

/** Estatura: en cm, o en pies y pulgadas. Se envía en cm. */
function Height({ cm }: { cm: number }) {
  const t = useT(), us = useUnits() === "imperial";
  const [h, setH] = useState(() => cmToFtIn(cm));
  // Sin tocarla se envía tal como estaba guardada: pasar por pulgadas enteras la cambiaría un poco.
  const [touched, setTouched] = useState(false);
  if (!us) return <F label={t("Estatura (cm)")} name="height_cm" inputMode="decimal" defaultValue={cm} required />;
  const set = (x: Partial<typeof h>) => { setH({ ...h, ...x }); setTouched(true); };
  return (
    <div className="grid grid-cols-2 gap-2">
      <F label={t("Estatura (pies)")} inputMode="numeric" value={h.ft || ""} onChange={(e) => set({ ft: Number(e.target.value.replace(/\D/g, "")) })} required />
      <F label={t("Pulgadas")} inputMode="numeric" value={h.in} onChange={(e) => set({ in: Number(e.target.value.replace(/\D/g, "")) })} required />
      <input type="hidden" name="height_cm" value={touched ? ftInToCm(h.ft, h.in) : cm} />
    </div>
  );
}

/** Solo los campos del formulario: el resto del perfil (GLP-1, país, entreno) no viaja al navegador desde aquí. */
export type ProfileFormData = Pick<Athlete, "name" | "dob" | "heightCm" | "startWeight" | "goalWeight" | "goalDate" | "mode" | "sex">;
export function ProfileForm({ a }: { a: ProfileFormData }) {
  const t = useT();
  const [s, act, pending] = useActionState((st: FormState, fd: FormData) => saveProfile(st, fd).catch((): FormState => ({ error: netMessage() })), {});
  return (
    <form action={act} className="grid gap-4 sm:grid-cols-2">
      <F label={t("Nombre")} name="full_name" defaultValue={a.name} />
      <F label={t("Fecha de nacimiento")} name="dob" type="date" defaultValue={a.dob} required />
      <Height cm={a.heightCm} />
      <label className="block space-y-1.5"><span className="text-sm font-semibold text-ink">{t("Sexo")}</span>
        <select name="sex" className="input h-12" defaultValue={a.sex}><option value="m">{t("Hombre")}</option><option value="f">{t("Mujer")}</option></select></label>
      <Mass label={t("Peso inicial (kg)")} labelLb={t("Peso inicial (lb)")} name="start_weight" kg={a.startWeight} />
      <Mass label={t("Peso meta (kg)")} labelLb={t("Peso meta (lb)")} name="goal_weight" kg={a.goalWeight} />
      <F label={t("Fecha meta")} name="goal_date" type="date" defaultValue={a.goalDate} required />
      <label className="block space-y-1.5"><span className="text-sm font-semibold text-ink">{t("Modo")}</span>
        <select name="mode" className="input h-12" defaultValue={a.mode}><option value="acelerada">{t("Acelerada (−500 kcal)")}</option><option value="recomp">{t("Recomposición (−200 kcal)")}</option><option value="fuerza">{t("Ganar fuerza (+250 kcal)")}</option></select></label>
      <label className="sm:col-span-2 flex gap-3 items-start text-sm text-muted">
        <input type="checkbox" name="health_consent" required className="mt-1 size-4 accent-ink" />
        {t("Autorizo a Banana Burn a procesar mis datos de salud (peso, medidas, alimentación) para personalizar mi plan, según la Ley 8968. Puedo retirar este consentimiento y borrar mis datos cuando quiera.")}
      </label>
      <div className="sm:col-span-2 flex items-center gap-4"><button disabled={pending} className="btn-primary h-12 px-6">{t("Calcular mi plan")}</button><Msg s={s} /></div>
    </form>
  );
}
