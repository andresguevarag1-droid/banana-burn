"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle, CircleNotch, Envelope } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/lib/i18n/client";

type Step = "ask" | "email" | "code" | "link" | "done";

/** `email`: el de la sesión actual, o null si Apple lo oculta. `canLink`: esta app puede abrir la hoja de Apple. */
export function JoinForm({ fresh, email: current, canLink, initialStep }: { fresh: boolean; email: string | null; canLink: boolean; /** Solo pruebas. */ initialStep?: Step }) {
  const t = useT();
  const [step, setStep] = useState<Step>(initialStep ?? (fresh ? "ask" : "email"));
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [apple, setApple] = useState(false);
  useEffect(() => { if (wait <= 0) return; const i = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(i); }, [wait]);
  // Carga completa: la sesión cambió de persona y nada de la anterior puede quedar en memoria.
  const enter = () => location.assign("/app");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (wait > 0 || busy) return;
    setBusy(true); setErr(null);
    try {
      // Antes de cambiar de sesión: deja la prueba de que la cuenta actual es suya. Si falla, igual puede entrar a la otra.
      const r = await fetch("/api/cuenta/unir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paso: "preparar" }) }).then((x) => x.json()).catch(() => null) as { apple?: boolean } | null;
      if (step === "email") setApple(r?.apple === true);
      // Nunca crea una tercera cuenta. Si el correo no existe se ve lo mismo: no decimos qué correos están registrados.
      const { error } = await createClient().auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: false } });
      if (error && !["otp_disabled", "signup_disabled", "user_not_found"].includes(error.code ?? "")) {
        const rate = error.status === 429;
        if (rate) setWait(60);
        setErr(rate ? "Ya te enviamos un correo hace poco. Espera un minuto antes de pedir otro." : "No pudimos enviar el correo. Revisa que la dirección esté bien e intenta de nuevo.");
        return;
      }
      setWait(60); setStep("code");
    } catch { setErr("Sin conexión. Revisa tu internet e intenta de nuevo."); } finally { setBusy(false); }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const { error } = await createClient().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
      if (error) { setErr("Código incorrecto o vencido."); return; }
      if (apple && canLink) setStep("link"); else enter();
    } catch { setErr("Sin conexión. Revisa tu internet e intenta de nuevo."); } finally { setBusy(false); }
  }

  async function link() {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const { linkApple } = await import("@/lib/native/auth");
      const r = await linkApple();
      if (r.ok) setStep("done");
      else if (!r.canceled) setErr("No pudimos conectar Apple. Tu cuenta y tu plan están bien: entra con tu correo cuando quieras.");
    } catch { setErr("No pudimos conectar Apple. Tu cuenta y tu plan están bien: entra con tu correo cuando quieras."); } finally { setBusy(false); }
  }

  const H = "text-3xl font-extrabold tracking-tight text-ink text-balance";
  const spin = busy && <CircleNotch weight="bold" className="size-5 animate-spin" />;
  return (
    <div className="animate-rise">
      {step === "ask" && (<>
        <h1 className={H}>{t("¿Ya tenías cuenta en Banana Burn?")}</h1>
        <p className="mt-2 text-muted text-pretty">{t("Apple ocultó tu correo, así que no podemos saberlo. Si ya tienes un plan, entra a esa cuenta para no pagar dos veces.")}</p>
        <button type="button" onClick={() => setStep("email")} data-cta="unir-si" className="btn-ghost mt-8 h-13 w-full">{t("Sí, usar mi cuenta")}</button>
        <button type="button" onClick={enter} data-cta="unir-no" className="btn-primary mt-3 h-13 w-full">{t("No, es mi primera vez")}</button>
      </>)}

      {step === "email" && (<>
        <button type="button" onClick={() => (fresh ? setStep("ask") : enter())} className="tap inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Volver")}</button>
        <h1 className={`mt-3 ${H}`}>{t("Entra a tu otra cuenta")}</h1>
        <p className="mt-2 text-muted text-pretty">{t("Escribe el correo con el que te registraste. Te mandamos un código y ahí está tu plan y tu progreso.")}</p>
        {current && <p className="mt-2 text-sm text-muted">{t("Ahora estás como")} <b className="break-all text-ink">{current}</b>.</p>}
        <form onSubmit={send} className="mt-8 space-y-3">
          <label className="block text-sm font-semibold text-ink" htmlFor="unir-email">{t("Correo electrónico")}</label>
          <input id="unir-email" type="email" required autoComplete="email" inputMode="email" placeholder={t("tucorreo@gmail.com")} value={email} onChange={(e) => setEmail(e.target.value)} className="input h-13" />
          <button disabled={busy || !email || wait > 0} className="btn-primary h-13 w-full tabular-nums">{spin}{wait > 0 ? t("Reenviar en {s} s", { s: wait }) : t("Enviarme un código")}</button>
        </form>
      </>)}

      {step === "code" && (<>
        <button type="button" onClick={() => { setStep("email"); setCode(""); setErr(null); }} className="tap inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Cambiar correo")}</button>
        <h1 className={`mt-3 flex items-center gap-3 ${H}`}><Envelope weight="duotone" className="size-8 shrink-0 text-banana-ink" />{t("Revisa tu correo")}</h1>
        <p className="mt-2 text-muted text-pretty">{t("Si hay una cuenta con {email}, te llega un código en un minuto. Revisa también Correo no deseado.", { email: email.trim() })}</p>
        <form onSubmit={verify} className="mt-8 space-y-3">
          <input autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" maxLength={10} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="input h-16 text-center text-2xl font-extrabold tracking-[0.3em]" aria-label={t("Código")} />
          <button disabled={busy || code.length < 6} className="btn-primary h-13 w-full">{spin}{t("Entrar")}</button>
        </form>
        <button type="button" onClick={send} disabled={busy || wait > 0} className="tap mt-4 min-h-11 w-full text-sm font-semibold text-muted tabular-nums hover:text-ink disabled:opacity-60">{wait > 0 ? t("Reenviar en {s} s", { s: wait }) : t("Reenviar código")}</button>
      </>)}

      {step === "link" && (<>
        <h1 className={H}>{t("Ya estás en tu cuenta")}</h1>
        <p className="mt-2 text-muted text-pretty">{t("Conecta Apple a esta cuenta para entrar con un toque la próxima vez.")}</p>
        <p className="mt-4 rounded-2xl bg-cream p-4 text-sm text-body text-pretty">{t("Al conectarla se borra la cuenta que acabas de crear con Apple, con lo que hayas guardado en ella. Tu cuenta de siempre, tu plan y tu progreso no cambian.")}</p>
        <button type="button" onClick={link} disabled={busy} data-cta="unir-apple" className="btn mt-6 h-13 w-full bg-black text-white">{spin}{t("Conectar con Apple")}</button>
        <button type="button" onClick={enter} disabled={busy} className="btn-ghost mt-3 h-13 w-full">{t("Ahora no, ir a mi cuenta")}</button>
      </>)}

      {step === "done" && (<>
        <h1 className={`flex items-center gap-3 ${H}`}><CheckCircle weight="fill" className="size-8 shrink-0 text-peel" />{t("Apple quedó conectado")}</h1>
        <p className="mt-2 text-muted text-pretty">{t("Desde ahora, Continuar con Apple abre esta cuenta.")}</p>
        <button type="button" onClick={enter} className="btn-primary mt-8 h-13 w-full">{t("Ir a mi cuenta")}</button>
      </>)}
      {err && <p role="alert" className="mt-4 rounded-2xl bg-bad/10 p-3 text-sm font-semibold text-bad">{t(err)}</p>}
    </div>
  );
}
