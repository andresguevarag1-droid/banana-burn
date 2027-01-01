"use client";
// Guardar el plan sin salir del plan (28 dic 2026). Las 3 personas que vieron su plan esa madrugada tocaron "Guardar mi plan",
// cayeron en la página de "Entrar o crear cuenta" y se fueron. Ahora el correo se pide aquí mismo, en una hoja sobre su plan.
// Solo con REGISTRO_SIN_CLAVE; si el servidor no puede (r.fallback), sigue en /entrar como siempre.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { signUpWithoutPassword } from "@/app/(auth)/entrar/actions";
import { emailError, signupReason } from "@/app/(auth)/entrar/validate";
import { track } from "@/components/analytics";
import { ArrowRight, Check, CircleNotch } from "@/components/icons";
import { Sheet, SheetTitle } from "@/components/sheet";
import { DRAFT_NEXT } from "@/lib/plan-borrador";
import { warmStripe } from "@/lib/stripe-warmup";
import type { T } from "@/lib/i18n/t";

export function SavePlanSheet({ open, onClose, t, priceLine, cardNext = false, inapp, signupHref, loginHref }: {
  open: boolean; onClose: () => void; t: T; priceLine: string; /** El paso siguiente pide la tarjeta: se dice aquí para que nadie se entere al final. */ cardNext?: boolean; inapp: boolean; signupHref: string; loginHref: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [seen, setSeen] = useState(false);
  // Cuenta como ver el registro, una vez: los números del embudo siguen comparables con la página de antes.
  useEffect(() => {
    if (!open || seen) return;
    setSeen(true);
    track("signup_view", { inapp });
    warmStripe(); // la pantalla siguiente es la del pago
  }, [open, seen, inapp]);

  const fail = (msg: string, reason = signupReason(msg)) => { track("signup_error", { reason }); setBusy(false); setErr(msg); };
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const wrong = emailError(email);
    if (wrong) { fail(wrong); (e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>("#guardar-correo")?.focus(); return; }
    track("signup_submit", { method: "sin_clave" });
    setBusy(true); setErr(null);
    try {
      const r = await signUpWithoutPassword(email.trim().toLowerCase());
      if (r.ok) {
        router.replace(DRAFT_NEXT);
        router.refresh();
        setTimeout(() => { if (location.pathname.startsWith("/empezar")) location.assign(DRAFT_NEXT); }, 1500);
        return;
      }
      if (r.fallback) { router.push(signupHref); return; }
      fail(r.error);
    } catch {
      fail("Sin conexión. Revisa tu internet e intenta de nuevo.", "network");
    }
  }

  return (
    <Sheet open={open} onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={save} noValidate data-save-plan className="mx-auto max-w-md px-5 pb-5">
        <SheetTitle className="text-2xl font-extrabold tracking-tight text-ink text-balance">{t("¿Con qué correo guardamos tu plan?")}</SheetTitle>
        <p className="mt-1.5 text-sm text-body text-pretty">{cardNext ? t("Sin contraseña. Después dejas tu tarjeta: hoy no se cobra nada y te avisamos 2 días antes del primer cobro.") : t("Así no lo pierdes. Sin contraseña: en el siguiente paso lo activas y entrenas hoy.")}</p>
        <label className="mt-4 block text-sm font-semibold text-ink" htmlFor="guardar-correo">{t("Correo electrónico")}</label>
        <input id="guardar-correo" data-autofocus type="email" required autoComplete="email" inputMode="email" placeholder={t("tucorreo@gmail.com")} value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!err || undefined} aria-describedby={err ? "guardar-error" : undefined} className="input mt-1 h-13" />
        {err && <p id="guardar-error" role="alert" className="mt-2 text-sm font-semibold text-bad">{t(err)}</p>}
        <button disabled={busy} data-cta="registro-sin-clave" className="btn-banana mt-3 h-14 w-full text-base">{busy ? <><CircleNotch weight="bold" className="size-5 animate-spin" />{t("Guardando tu plan…")}</> : <>{t("Guardar y continuar")} <ArrowRight className="size-5" /></>}</button>
        {priceLine && <p className="mt-3 flex items-center justify-center gap-1 text-center text-xs font-semibold text-muted"><Check weight="bold" aria-hidden className="size-3.5 text-peel" />{priceLine}</p>}
        <p className="mt-3 text-center text-sm text-muted">{t("¿Ya tienes cuenta?")} <Link href={loginHref} className="tap font-semibold text-ink underline">{t("Entrar")}</Link></p>
        <p className="mt-2 text-center text-xs text-muted text-pretty">{t("Al continuar aceptas los")} <Link href="/terminos" className="tap underline underline-offset-2">{t("Términos")}</Link> {t("y la")} <Link href="/privacidad" className="tap underline underline-offset-2">{t("Política de privacidad")}</Link>.</p>
      </form>
    </Sheet>
  );
}
