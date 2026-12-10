"use client";
// REGISTRO_SIN_CLAVE: la cuenta se creó solo con el correo, así que todavía no hay contraseña. Se pide aquí, justo
// después de pagar y con la sesión abierta, y no por correo: así nadie se queda afuera si el correo no llega.
// No bloquea: quien quiera entrenar primero puede, y la pedimos de nuevo en Mi plan.
import { useState, useTransition } from "react";
import { Eye, EyeSlash, CheckCircle, Lock } from "@/components/icons";
import { setFirstPassword } from "@/app/(auth)/entrar/actions";
import { useT } from "@/lib/i18n/client";

export function ClavePrimeraVez({ email }: { email: string }) {
  const t = useT();
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (done) {
    return (
      <p role="status" className="mb-6 flex items-center gap-2 rounded-[1.5rem] bg-peel/10 p-4 text-left text-sm font-bold text-peel">
        <CheckCircle weight="fill" className="size-5 shrink-0" />{t("Listo. Ya puedes entrar desde cualquier teléfono con tu correo y tu contraseña.")}
      </p>
    );
  }

  return (
    <form
      className="mb-6 rounded-[1.5rem] border border-line bg-white p-4 text-left shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        setErr(null);
        start(async () => {
          const r = await setFirstPassword(pw);
          if (r.ok) setDone(true);
          else setErr(r.error || t("No pudimos guardar tu contraseña. Intenta de nuevo."));
        });
      }}
    >
      <p className="flex items-center gap-2 font-extrabold text-ink"><Lock weight="duotone" className="size-5 shrink-0 text-banana-ink" />{t("Crea tu contraseña")}</p>
      <p className="mt-1 text-sm text-body text-pretty">{t("Es para volver a entrar desde otro teléfono. Tu correo es {email}.", { email })}</p>
      <div className="relative mt-3">
        <input
          type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)}
          minLength={8} autoComplete="new-password" aria-label={t("Contraseña")} className="input h-13 pr-14"
        />
        <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-1 top-1/2 -translate-y-1/2 grid place-items-center size-11 rounded-full text-muted hover:text-ink" aria-label={show ? t("Ocultar contraseña") : t("Mostrar contraseña")}>
          {show ? <EyeSlash weight="bold" className="size-5" /> : <Eye weight="bold" className="size-5" />}
        </button>
      </div>
      <p className="mt-1 text-xs text-muted">{t("Mínimo 8 caracteres. Una frase que recuerdes sirve.")}</p>
      {err && <p role="alert" className="mt-2 rounded-xl bg-ember/10 p-2 text-sm font-semibold text-ember-ink">{err}</p>}
      <button disabled={pending || pw.length < 8} data-cta="clave-primera-vez" className="btn-primary mt-3 h-12 w-full">{pending ? t("Guardando…") : t("Guardar contraseña")}</button>
    </form>
  );
}
