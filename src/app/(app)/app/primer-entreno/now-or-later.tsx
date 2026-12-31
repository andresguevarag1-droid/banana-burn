"use client";
import { MedNote } from "@/components/med-note";
import { FotoHoy } from "@/components/hoy/foto-hoy";
import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, Barbell, Bell, CheckCircle, House, MonkeyBanana, ShieldCheck } from "@/components/icons";
import { saveNotificationPrefs } from "@/app/actions/notifications";
import { safeAction } from "@/lib/action-client";
import { TRAIN_SLOTS, reminderTimeFor, type TrainSlot } from "@/lib/train-slot";
import { REMINDER_PROMPT_KEY } from "@/components/hoy/reminder-prompt";
import { useT } from "@/lib/i18n/client";
import { ClavePrimeraVez } from "./clave-primera-vez";

const WHEN: Record<TrainSlot, string> = { manana: "en la mañana", mediodia: "al mediodía", tarde: "en la tarde", noche: "en la noche" };

export function NowOrLater({ paid = false, trial = false, clavePara = null }: { paid?: boolean;
  /** 0082: empezó los días gratis de un socio (H2U): hoy no se cobró nada. */ trial?: boolean;
  /** Correo de quien todavía no tiene contraseña (REGISTRO_SIN_CLAVE); null si ya tiene. */ clavePara?: string | null }) {
  const t = useT();
  const [later, setLater] = useState(false);
  const [done, setDone] = useState<TrainSlot | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const pick = (slot: TrainSlot) => {
    setErr(null);
    start(async () => {
      const r = await safeAction(saveNotificationPrefs({ reminder_time: reminderTimeFor(slot) }));
      if (!r.ok) return setErr(r.error ?? t("No pudimos guardar la hora. Intenta de nuevo."));
      try { localStorage.setItem(REMINDER_PROMPT_KEY, "1"); } catch { /* sin almacenamiento */ }
      setDone(slot);
    });
  };

  return (
    <div className="mx-auto max-w-md pb-4 text-center">
      {/* #315: en la primera pregunta, sin mascota arriba: el título, una línea y el botón de empezar se ven sin desplazar
          en 320 × 568, por encima de la barra de abajo. */}
      {later && <span className="mx-auto mb-4 grid size-20 place-items-center rounded-[1.75rem] bg-banana-soft text-banana-ink"><MonkeyBanana className="size-14" /></span>}
      {paid && !later && (
        <div role="status" className="mb-6 rounded-[1.5rem] bg-ink p-4 text-left text-white">
          <p className="flex items-center gap-2 font-extrabold"><CheckCircle weight="fill" className="size-6 shrink-0 text-banana" />{t("Pago recibido. Tu plan ya está activo.")}</p>
          <p className="mt-2 flex items-start gap-2 text-sm text-white/80"><ShieldCheck weight="duotone" className="mt-0.5 size-5 shrink-0 text-banana" />{t("Te enviamos el recibo a tu correo. Tienes garantía de 7 días: si no es para ti, la pides en Mi plan.")}</p>
        </div>
      )}
      {trial && !paid && !later && (
        <div role="status" className="mb-6 rounded-[1.5rem] bg-ink p-4 text-left text-white">
          <p className="flex items-center gap-2 font-extrabold"><CheckCircle weight="fill" className="size-6 shrink-0 text-banana" />{t("Tus días gratis empezaron. Hoy no se cobró nada.")}</p>
          <p className="mt-2 text-sm font-semibold text-white text-pretty">{t("Hoy haz dos cosas: tu primer entreno y una foto de tu próxima comida. Así ves si es para ti.")}</p>
          <p className="mt-2 flex items-start gap-2 text-sm text-white/80"><ShieldCheck weight="duotone" className="mt-0.5 size-5 shrink-0 text-banana" />{t("Te avisamos por correo 2 días antes del primer cobro. Si no quieres seguir, cancelas antes en Mi plan y no pagas nada.")}</p>
        </div>
      )}
      {clavePara && !later && <ClavePrimeraVez email={clavePara} />}
      {!later ? (
        <>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink text-balance">{t("¿Entrenamos ahora?")}</h1>
          <p className="mt-2 text-muted text-pretty">{t("Tu primer entreno es corto. Coach Banana te dice cada paso.")}</p>
          <div className="mt-6 flex flex-col gap-3 text-left">
            <MedNote />
            <Link href="/app/entreno?casa=1" data-cta="primer-entreno-casa" className="btn-primary flex min-h-16 h-auto w-full items-center justify-between gap-3 px-5 py-3 text-lg font-extrabold">
              <span className="flex items-center gap-3"><House weight="fill" className="size-6 shrink-0" /><span>{t("Sí, en casa")}<span className="block text-sm font-semibold">{t("Unos 12 min, sin equipo")}</span></span></span>
              <ArrowRight weight="bold" className="size-5 shrink-0" />
            </Link>
            <Link href="/app/entreno" data-cta="primer-entreno-gym" className="btn-ghost flex min-h-16 h-auto w-full items-center justify-between gap-3 px-5 py-3 text-lg font-extrabold">
              <span className="flex items-center gap-3"><Barbell weight="duotone" className="size-6 shrink-0" /><span>{t("Sí, estoy en el gym")}<span className="block text-sm font-semibold">{t("Tu entreno con las máquinas")}</span></span></span>
              <ArrowRight weight="bold" className="size-5 shrink-0" />
            </Link>
            <button type="button" onClick={() => setLater(true)} data-cta="primer-entreno-despues" className="tap mt-1 inline-flex min-h-12 items-center justify-center gap-2 font-bold text-ink underline decoration-ink/30 underline-offset-4">
              <Bell weight="duotone" className="size-5" />{t("Ahora no puedo, recuérdame")}
            </button>
          </div>
        </>
      ) : done ? (
        <>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink text-balance">{t("Listo, te escribimos {when}.", { when: t(WHEN[done]) })}</h1>
          <p className="mt-2 text-muted text-pretty">{t("Tu primer entreno te espera en Hoy. Si se te abre un rato antes, son solo 12 minutos en casa.")}</p>
          <Link href="/app" data-cta="primer-entreno-ir-hoy" className="btn-primary mt-6 h-14 w-full text-base">{t("Ver mi plan")} <ArrowRight weight="bold" className="size-5" /></Link>
        </>
      ) : (
        <>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink text-balance">{t("¿A qué hora te recordamos?")}</h1>
          <p className="mt-2 text-muted text-pretty">{t("Te avisamos a esa hora para tu primer entreno. Lo cambias cuando quieras en tu perfil.")}</p>
          <div className="mt-6 grid grid-cols-2 gap-2 text-left">
            {TRAIN_SLOTS.map((s) => (
              <button key={s.id} type="button" disabled={pending} onClick={() => pick(s.id)} data-cta={`primer-entreno-hora-${s.id}`}
                className="pressable min-h-16 rounded-2xl border-2 border-line bg-white px-3 py-2 text-ink transition-[border-color,transform] hover:border-ink disabled:opacity-60">
                <span className="block font-extrabold">{t(s.label)}</span><span className="block text-xs font-semibold text-muted">{t(s.hint)}</span>
              </button>
            ))}
          </div>
          {err && <p role="alert" className="mt-3 rounded-2xl bg-bad/10 p-3 text-sm font-semibold text-bad">{err}</p>}
          <button type="button" onClick={() => setLater(false)} className="tap mt-4 inline-flex min-h-12 items-center font-bold text-ink underline decoration-ink/30 underline-offset-4">{t("Mejor entreno ahora")}</button>
        </>
      )}
      {/* 30 dic: en los 7 días gratis, la primera foto también se hace desde aquí, entrene ahora o después. */}
      {trial && !paid && (
        <section aria-labelledby="primera-foto" className="mt-8 border-t border-line pt-6 text-left">
          <h2 id="primera-foto" className="text-lg font-extrabold text-ink">{t(later ? "Mientras tanto, prueba esto" : "¿Vas a comer ahora?")}</h2>
          <div className="mt-3"><FotoHoy /></div>
        </section>
      )}
    </div>
  );
}
