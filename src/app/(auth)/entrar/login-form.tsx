"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, CircleNotch, Envelope, Eye, EyeSlash, Lock, MonkeyBanana } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import { safeNext } from "@/lib/security/redirect";
import { INTENT_COOKIE, INTENT_MAX_AGE, encodeIntent, parseIntent } from "@/lib/checkout-intent";
import { DRAFT_NEXT } from "@/lib/plan-borrador";
import { PLANS } from "@/lib/plans";
import { TRIAL_DAYS } from "@/lib/copy";
import { NATIVE_AUTH, socialButtonsFor } from "@/lib/native/auth-options";
import type { AppPlatform } from "@/lib/platform";
import { CopyLink } from "@/components/install/install-helper";
import { afterSocialSignIn, confirmAndCheck, signUpConfirmed, signUpWithoutPassword } from "./actions";
import { emailError, signupError, signupReason } from "./validate";
import { track } from "@/components/analytics";
import { useT } from "@/lib/i18n/client";

type Step = "email" | "code" | "reset";
/** Cuenta bloqueada desde el panel (0056): Supabase responde "User is banned". */
const BLOCKED_MSG = "Tu cuenta está pausada. Escríbenos a hola@bananaburn.app y te ayudamos.";
type Method = "password" | "code";

const authError = (m: string) =>
  /banned/i.test(m) ? BLOCKED_MSG :
  /invalid login credentials/i.test(m) ? "Correo o contraseña incorrectos." :
  /email not confirmed/i.test(m) ? "Tu correo aún no está confirmado. Busca el correo de confirmación (revisa Correo no deseado) o pide ayuda a soporte." :
  /already registered|already been registered|user already exists/i.test(m) ? "Ya existe una cuenta con ese correo. Entra con tu contraseña." :
  /password.*(at least|characters|weak|pwned|leaked)/i.test(m) ? "Esa contraseña es muy débil. Usa al menos 8 caracteres, con letras y números." :
  /rate limit|security purposes/i.test(m) ? "Demasiados intentos. Espera un minuto e intenta de nuevo." :
  "No pudimos completar el acceso. Intenta de nuevo.";

const linkError = (e: string | null) =>
  e === "recuperacion" ? "Ese enlace para cambiar tu contraseña ya se usó o venció. Pide uno nuevo." :
  e ? "Ese enlace ya se usó o venció. Pide un código nuevo." : null;

const setCookie = (k: string, v: string, maxAge: number) => { try { document.cookie = `${k}=${v}; path=/; max-age=${maxAge}; samesite=lax`; } catch { /* sin cookies */ } };

/** Logo oficial de Google, con sus cuatro colores. */
function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** Logo de Apple para "Continuar con Apple" (botón negro, guía de Apple). */
function AppleLogo() {
  return (
    <svg viewBox="0 0 814 1000" className="size-5 -mt-0.5" fill="currentColor" aria-hidden>
      <path d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z" />
    </svg>
  );
}

/**
 * `signupChecks`: las dos marcas bajo el registro según la fecha (offer.ts, las calcula el servidor para no depender del reloj del teléfono).
 * `platform`: la calcula el servidor (user agent). En la app nativa, Google y Apple usan el login del sistema (auth-options.ts).
 * `openIn`: dentro de Instagram o Facebook, el navegador donde abrirla ("Safari" o "Chrome"). Ahí Google no deja entrar,
 * así que no se muestra su botón y queda un enlace para copiar la página.
 */
export function LoginForm({ configured, googleEnabled = false, signupChecks = ["7 días gratis", "Todo incluido"], platform = "web", openIn = null, payNow = false, sinClave = false }: { configured: boolean; googleEnabled?: boolean; signupChecks?: string[]; platform?: AppPlatform; openIn?: "Safari" | "Chrome" | null; /** #357: desde el 1 dic se paga al registrarse (garantía de 7 días). */ payNow?: boolean;
  /** REGISTRO_SIN_CLAVE: quien llega con su plan listo deja solo el correo; la contraseña se elige después de pagar. */ sinClave?: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const t = useT();
  const isSignup = params.get("modo") === "registro";
  const next = safeNext(params.get("next"), "/app");
  // #358: viene de /empezar con su plan ya armado (el borrador está en este navegador): el registro solo lo guarda.
  const fromPlan = next.startsWith(DRAFT_NEXT);
  // Solo correo: quien ya vio su plan y toca "Guardar mi plan". En el resto del sitio nada cambia.
  const soloCorreo = sinClave && isSignup && fromPlan;
  // #362: salió de Instagram para pagar en Chrome o Safari: entra con su cuenta y sigue en el paso del pago.
  const fromPay = params.get("desde") === "pago";
  const programa = params.get("programa");
  const objetivo = params.get("objetivo");
  const intent = parseIntent(params.get("plan"), params.get("pago"));
  const chosen = intent ? PLANS.find((p) => p.id === intent.plan) : null;
  const [step, setStep] = useState<Step>(params.get("recuperar") ? "reset" : "email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [method, setMethod] = useState<Method>("password");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(linkError(params.get("error")));
  const [wait, setWait] = useState(0);
  const [openHelp, setOpenHelp] = useState(false);
  const social = socialButtonsFor(platform, NATIVE_AUTH, googleEnabled, openIn !== null);
  const native = platform !== "web";
  /** Google existe en la web pero este navegador lo bloquea: se ofrece abrir la misma página en Safari o Chrome. */
  const googleElsewhere = !native && googleEnabled && openIn !== null;
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);

  // Lo que el visitante eligió en la landing (objetivo, programa GLP-1, plan) sobrevive al registro en cookies de 1 día.
  // Se escriben después de montar, nunca durante el render.
  useEffect(() => {
    if (programa === "glp1") setCookie("bb_programa", "glp1", 86400);
    if (objetivo && ["grasa", "recomp", "fuerza"].includes(objetivo)) setCookie("bb_objetivo", objetivo, 86400);
    if (intent) setCookie(INTENT_COOKIE, encodeIntent(intent), INTENT_MAX_AGE);
  }, [programa, objetivo, intent?.plan, intent?.billing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Embudo del registro (#236): una vista por llegada al modo registro (también al pasar desde "Entrar").
  // signup_view lo mide la página (/entrar), una sola vez y con `inapp` detectado en el servidor (#235).

  // Si la persona vuelve desde Google con "Atrás", la página sale del bfcache con el botón trabado: lo liberamos.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  if (!configured) {
    return (
      <div className="space-y-5">
        <span className="grid place-items-center size-16 rounded-2xl bg-banana-soft text-banana-ink"><MonkeyBanana className="size-10" /></span>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">{t("Modo demo")}</h1>
        <p className="text-muted">{t("Estamos abriendo cuentas por invitación muy pronto. Mientras tanto, explora Banana Burn completa con datos de ejemplo.")}</p>
        <Link href="/app" className="btn-primary w-full">{t("Explorar Banana Burn")}</Link>
      </div>
    );
  }

  const sb = () => createClient();
  const callback = (n: string) => `${location.origin}/auth/callback?next=${encodeURIComponent(n)}`;
  /** Navega tras entrar. Si el router no sale de /entrar (sesión recién creada, caché), forzamos la carga completa. */
  /** Error del registro: lo muestra y, en modo registro, manda solo el motivo corto (nunca el correo ni el mensaje). */
  const fail = (msg: string, reason = signupReason(msg)) => {
    if (isSignup) track("signup_error", { reason });
    setBusy(false);
    setErr(msg);
  };
  const go = () => {
    router.replace(next);
    router.refresh();
    setTimeout(() => { if (location.pathname.startsWith("/entrar")) location.assign(next); }, 1500);
  };

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (wait > 0) return;
    // Solo el primer envío desde el formulario cuenta como intento de registro; "Reenviar" no.
    const counted = isSignup && step === "email";
    if (counted) track("signup_submit", { method: "code" });
    setBusy(true); setErr(null);
    const { error } = await sb().auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true, emailRedirectTo: callback(next) } });
    setBusy(false);
    if (error) {
      const rate = error.status === 429 || /rate limit|security purposes/i.test(error.message);
      const secs = Number(error.message.match(/after (\d+) seconds/)?.[1] ?? 0);
      if (secs) setWait(secs);
      if (counted) track("signup_error", { reason: rate ? "rate_limit" : signupReason(error.message) });
      return setErr(rate ? `${t("Ya te enviamos un correo hace poco.")} ${secs ? t("Puedes pedir otro en {secs} segundos.", { secs }) : t("Espera unos minutos antes de pedir otro.")} ${t("Revisa también Correo no deseado.")}` : "No pudimos enviar el correo. Revisa que la dirección esté bien e intenta de nuevo.");
    }
    setWait(60);
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    const { error } = await sb().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) return fail("Código incorrecto o vencido.", "bad_code");
    go();
  }

  /** Solo correo: la cuenta se crea sin contraseña y la sesión se abre en el servidor. */
  async function withEmailOnly(e: React.FormEvent) {
    e.preventDefault();
    const wrong = emailError(email);
    if (wrong) return fail(wrong);
    track("signup_submit", { method: "sin_clave" });
    setBusy(true); setErr(null); setInfo(null);
    const mail = email.trim().toLowerCase();
    try {
      const r = await signUpWithoutPassword(mail);
      if (r.ok) return go();
      // Sin service_role o con la variable apagada: se sigue con el camino de siempre, con contraseña.
      if (r.fallback) { setBusy(false); setMethod("password"); return; }
      return fail(r.error, signupReason(r.error));
    } catch {
      return fail("Sin conexión. Revisa tu internet e intenta de nuevo.", "network");
    }
  }

  async function withPassword(e: React.FormEvent) {
    e.preventDefault();
    if (isSignup) track("signup_submit", { method: "password" });
    setBusy(true); setErr(null); setInfo(null);
    const mail = email.trim().toLowerCase();
    try {
      if (isSignup) {
        const invalid = signupError(mail, password);
        if (invalid) return fail(invalid);
        // Primero en el servidor: cuenta ya confirmada, sin esperar un correo que puede no llegar.
        const r = await signUpConfirmed(mail, password);
        if (r.ok) {
          const { error } = await sb().auth.signInWithPassword({ email: mail, password });
          if (error) return fail(authError(error.message), signupReason(error.message));
        } else if (r.fallback) {
          const { data, error } = await sb().auth.signUp({ email: mail, password, options: { emailRedirectTo: callback(next) } });
          if (error) return fail(authError(error.message), signupReason(error.message));
          if (!data.session) { setBusy(false); return setInfo("Cuenta creada. Te enviamos un correo para confirmarla; ábrelo y luego entra con tu contraseña."); }
        } else return fail(r.error);
      } else {
        let { error } = await sb().auth.signInWithPassword({ email: mail, password });
        if (error && /email not confirmed/i.test(error.message)) {
          // La cuenta existe pero nunca se confirmó (correo que no llegó): la confirmamos y reintentamos una vez.
          const r = await confirmAndCheck(mail, password);
          if (r.ok) ({ error } = await sb().auth.signInWithPassword({ email: mail, password }));
          else if (!r.fallback) { setBusy(false); return setErr(r.error); }
        }
        if (error) { setBusy(false); return setErr(authError(error.message)); }
      }
    } catch {
      return fail("No pudimos conectar. Revisa tu internet e intenta de nuevo.", "network");
    }
    go();
  }

  async function sendReset(e: React.FormEvent) {
    e.preventDefault();
    if (wait > 0) return;
    setBusy(true); setErr(null); setInfo(null);
    const { error } = await sb().auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: `${location.origin}/auth/callback?type=recovery` });
    setBusy(false);
    if (error && (error.status === 429 || /rate limit|security purposes/i.test(error.message))) return setErr("Ya te enviamos un enlace hace poco. Espera un minuto y revisa también Correo no deseado.");
    if (error) return setErr("No pudimos enviar el correo. Revisa que la dirección esté bien e intenta de nuevo.");
    setWait(60);
    // Mismo mensaje exista o no la cuenta: no revelamos qué correos están registrados.
    setInfo(t("Si hay una cuenta con {email}, te llegará un enlace para crear una contraseña nueva. Revisa también Correo no deseado.", { email: email.trim() }));
  }

  async function google() {
    if (isSignup) track("signup_submit", { method: "google" });
    setBusy(true); setErr(null);
    try {
      const { error } = await sb().auth.signInWithOAuth({ provider: "google", options: { redirectTo: callback(next) } });
      if (error) throw error;
    } catch {
      fail("El acceso con Google no está disponible todavía. Usa tu correo.", "oauth_blocked");
    }
  }

  /** App nativa: hoja de login del sistema y sesión con el id token. Cerrar la hoja no es un error. */
  async function nativeSocial(provider: "google" | "apple") {
    if (isSignup) track("signup_submit", { method: provider });
    setBusy(true); setErr(null);
    const { signInNative } = await import("@/lib/native/auth");
    const r = await signInNative(provider);
    if (!r.ok) {
      if (!r.canceled) return fail(t("No pudimos entrar con {provider}. Intenta de nuevo o usa tu correo.", { provider: provider === "apple" ? "Apple" : "Google" }), "oauth_blocked");
      setBusy(false);
      return;
    }
    const after = await afterSocialSignIn().catch(() => null);
    if (after?.ask) return location.assign("/entrar/unir?nuevo=1");
    go();
  }

  const backToEmail = () => { setStep("email"); setCode(""); setErr(null); setInfo(null); };

  return (
    <div className="animate-rise">
      {step === "email" && (
        <>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink text-balance">{isSignup ? (fromPlan ? t("Guarda tu plan") : payNow ? t("Crea tu cuenta") : t("Crea tu cuenta gratis")) : fromPlan ? t("Entra para guardar tu plan") : fromPay ? t("Entra para terminar tu pago") : t("Qué bueno verte")}</h1>
          <p className="mt-2 text-muted text-pretty">{isSignup ? (fromPlan ? t("Crea tu cuenta con tu correo. Tu plan ya está armado: en el siguiente paso lo activas y entrenas hoy.") : payNow ? t("Solo necesitas tu correo. Después nos cuentas de ti y armamos tu plan para entrenar hoy.") : t("Solo necesitas tu correo. Después respondes 7 preguntas rápidas y tienes {n} días gratis con todo incluido.", { n: TRIAL_DAYS })) : fromPay ? t("Usa el mismo correo de tu cuenta. Sigues justo en el pago, con tu plan guardado.") : t("Entra para ver qué te toca hoy.")}</p>
          {isSignup && chosen && intent && !native && (
            <p className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-cream px-4 py-3 text-sm text-body">
              <span>{t("Elegiste")} <b className="text-ink">{t(chosen.name)}</b>, {intent.billing === "anual" ? t("pago anual") : t("pago mensual")}. {payNow ? t("Lo eliges de nuevo antes de pagar.") : t("Lo activas cuando termine tu prueba.")}</span>
              <Link href="/precios" className="tap font-semibold text-ink underline underline-offset-2">{t("Cambiar")}</Link>
            </p>
          )}
          {social.google || social.apple ? (<>
            <div className="mt-8 space-y-3">
              {social.apple && <button type="button" onClick={() => nativeSocial("apple")} disabled={busy} data-cta={isSignup ? "registro-apple" : "entrar-apple"} className="btn w-full h-13 bg-black text-white"><AppleLogo />{t("Continuar con Apple")}</button>}
              {social.google && <button type="button" onClick={native ? () => nativeSocial("google") : google} disabled={busy} data-cta={isSignup ? "registro-google" : "entrar-google"} className="btn-ghost w-full h-13"><GoogleG />{t("Continuar con Google")}</button>}
            </div>
            <div className="my-6 flex items-center gap-3 text-xs font-semibold text-faint"><span className="h-px flex-1 bg-line" />{t("o con tu correo")}<span className="h-px flex-1 bg-line" /></div>
          </>) : <div className="mt-8" />}
          <form onSubmit={soloCorreo ? withEmailOnly : method === "password" ? withPassword : sendCode} noValidate={soloCorreo} className="space-y-3">
            <label className="block text-sm font-semibold text-ink" htmlFor="email">{t("Correo electrónico")}</label>
            <input id="email" type="email" required autoComplete="email" inputMode="email" placeholder={t("tucorreo@gmail.com")} value={email} onChange={(e) => setEmail(e.target.value)} className="input h-13" />
            {method === "password" && !soloCorreo && (<>
              <div className="flex items-end justify-between pt-1">
                <label className="block text-sm font-semibold text-ink" htmlFor="password">{t("Contraseña")}</label>
                {!isSignup && <button type="button" onClick={() => { setStep("reset"); setErr(null); setInfo(null); }} className="tap text-sm font-semibold text-muted underline-offset-4 transition-colors duration-150 hover:text-ink hover:underline">{t("¿Olvidaste tu contraseña?")}</button>}
              </div>
              <div className="relative">
                <input id="password" type={show ? "text" : "password"} required minLength={isSignup ? 8 : 1} autoComplete={isSignup ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} className="input h-13 pr-14" aria-describedby={isSignup ? "pw-hint" : undefined} />
                <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-1 top-1/2 -translate-y-1/2 grid place-items-center size-11 rounded-full text-muted hover:text-ink" aria-label={show ? t("Ocultar contraseña") : t("Mostrar contraseña")}>{show ? <EyeSlash weight="bold" className="size-5" /> : <Eye weight="bold" className="size-5" />}</button>
              </div>
              {isSignup && <p id="pw-hint" className="text-xs text-muted">{t("Mínimo 8 caracteres. Una frase que recuerdes sirve.")}</p>}
            </>)}
            <button disabled={busy || (!soloCorreo && !email) || (method === "password" && !soloCorreo && !password)} data-cta={soloCorreo ? "registro-sin-clave" : isSignup ? `registro-${method}` : `entrar-${method}`} className="btn-primary w-full h-13">{busy ? <CircleNotch weight="bold" className="size-5 animate-spin" /> : method === "password" ? <Lock weight="duotone" className="size-5" /> : <Envelope weight="duotone" className="size-5" />}{soloCorreo ? t("Guardar mi plan") : method === "password" ? (isSignup ? (fromPlan ? t("Guardar mi plan") : payNow ? t("Crear mi plan") : t("Empezar mi prueba gratis")) : t("Entrar")) : t("Enviarme un código")}</button>
            {isSignup && (
              <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 pt-1 text-xs font-semibold text-muted">
                {signupChecks.map((s) => <li key={s} className="inline-flex items-center gap-1"><Check weight="bold" aria-hidden className="size-3.5 text-peel" />{s}</li>)}
                <li className="inline-flex items-center gap-1"><Check weight="bold" aria-hidden className="size-3.5 text-peel" />{t("Tu plan a tu medida")}</li>
              </ul>
            )}
          </form>
          {/* La salida sin contraseña era un enlace de texto y casi nadie la veía: ahora es un botón del mismo tamaño
              que el de arriba. Quien llega de un anuncio no quiere inventarse una clave para ver su plan. */}
          {!soloCorreo && (<>
          <div className="my-4 flex items-center gap-3 text-xs font-semibold text-faint"><span className="h-px flex-1 bg-line" />{t("o")}<span className="h-px flex-1 bg-line" /></div>
          <button type="button" onClick={() => { setMethod(method === "password" ? "code" : "password"); setErr(null); setInfo(null); }} data-cta={isSignup ? `registro-cambiar-${method === "password" ? "code" : "password"}` : `entrar-cambiar-${method === "password" ? "code" : "password"}`} className="btn-ghost w-full h-13">
            {method === "password" ? <><Envelope weight="duotone" className="size-5" />{t("Sin contraseña, mándame un código")}</> : <><Lock weight="duotone" className="size-5" />{t("Usar mi contraseña")}</>}
          </button>
          </>)}
          {googleElsewhere && (
            <div className="mt-2 text-center">
              <button type="button" onClick={() => setOpenHelp((o) => !o)} aria-expanded={openHelp} data-cta={isSignup ? "registro-google-fuera" : "entrar-google-fuera"} className="tap text-xs font-semibold text-muted underline underline-offset-4 hover:text-ink">{t("¿Prefieres Google? Ábrelo en {browser}", { browser: openIn ?? "" })}</button>
              {openHelp && (
                <div className="mt-2 rounded-2xl bg-cream p-3 text-left">
                  <p className="text-sm text-body">{t("Google no deja entrar desde esta app. Copia el enlace y pégalo en {browser}.", { browser: openIn ?? "" })}</p>
                  <CopyLink path={`/entrar${params.toString() ? `?${params.toString()}` : ""}`} where={isSignup ? "registro" : "entrar"} />
                </div>
              )}
            </div>
          )}
          {info && <p role="status" className="mt-4 rounded-2xl bg-peel/10 p-3 text-sm font-semibold text-peel">{t(info)}</p>}
          <p className="mt-6 text-sm text-muted text-center">
            {isSignup ? <>{t("¿Ya tienes cuenta?")} <Link href={fromPlan ? `/entrar?next=${encodeURIComponent(next)}` : "/entrar"} className="tap font-semibold text-ink underline">{t("Entrar")}</Link></> : <>{t("¿Nuevo aquí?")} <Link href={fromPlan ? `/entrar?modo=registro&next=${encodeURIComponent(next)}` : payNow && !native ? "/empezar" : "/entrar?modo=registro"} className="tap font-semibold text-ink underline">{payNow ? t("Crear mi cuenta") : t("Prueba gratis {n} días", { n: TRIAL_DAYS })}</Link></>}
          </p>
        </>
      )}

      {step === "code" && (
        <>
          <button type="button" onClick={backToEmail} className="tap inline-flex items-center gap-1 text-sm font-semibold text-muted transition-colors duration-150 hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Cambiar correo")}</button>
          <h1 className="mt-4 flex items-center gap-3 text-3xl font-extrabold tracking-tight text-ink"><Envelope weight="duotone" className="size-8 text-banana-ink" />{t("Revisa tu correo")}</h1>
          <p className="mt-2 text-muted">{t("Te enviamos un código a")} <b className="text-ink">{email}</b>. {t("Escríbelo aquí o toca el enlace del correo.")}</p>
          <p className="mt-3 rounded-2xl bg-cream p-3 text-sm text-body">{t("¿No llega en un minuto? Busca en")} <b>{t("Correo no deseado")}</b> {t("o")} <b>{t("Promociones")}</b>{t("; Hotmail y Outlook a veces lo mandan ahí. El remitente es Banana Burn.")}</p>
          <form onSubmit={verify} className="mt-8 space-y-3">
            <input autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" maxLength={10} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="input h-16 text-center text-3xl font-extrabold tracking-[.5em]" aria-label={t("Código")} />
            <button disabled={busy || code.length < 6} className="btn-primary w-full h-13">{busy && <CircleNotch weight="bold" className="size-5 animate-spin" />}{t("Entrar")}</button>
          </form>
          <button type="button" onClick={sendCode} disabled={busy || wait > 0} className="tap mt-4 w-full text-sm font-semibold text-muted tabular-nums transition-colors duration-150 hover:text-ink disabled:opacity-60">{wait > 0 ? t("Reenviar código en {s} s", { s: wait }) : t("Reenviar código")}</button>
        </>
      )}

      {step === "reset" && (
        <>
          <button type="button" onClick={backToEmail} className="tap inline-flex items-center gap-1 text-sm font-semibold text-muted transition-colors duration-150 hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Volver")}</button>
          <h1 className="mt-4 flex items-center gap-3 text-3xl font-extrabold tracking-tight text-ink text-balance"><Lock weight="duotone" className="size-8 shrink-0 text-banana-ink" />{t("Recupera tu cuenta")}</h1>
          <p className="mt-2 text-muted text-pretty">{t("Escribe tu correo y te mandamos un enlace para crear una contraseña nueva.")}</p>
          <form onSubmit={sendReset} className="mt-8 space-y-3">
            <label className="block text-sm font-semibold text-ink" htmlFor="reset-email">{t("Correo electrónico")}</label>
            <input id="reset-email" type="email" required autoComplete="email" inputMode="email" placeholder={t("tucorreo@gmail.com")} value={email} onChange={(e) => setEmail(e.target.value)} className="input h-13" />
            <button disabled={busy || !email || wait > 0} className="btn-primary w-full h-13 tabular-nums">{busy ? <CircleNotch weight="bold" className="size-5 animate-spin" /> : <Envelope weight="duotone" className="size-5" />}{wait > 0 ? t("Reenviar en {s} s", { s: wait }) : t("Enviarme el enlace")}</button>
          </form>
          {info && <p role="status" className="mt-4 rounded-2xl bg-peel/10 p-3 text-sm font-semibold text-peel">{t(info)}</p>}
        </>
      )}
      {err && <p role="alert" className="mt-4 rounded-2xl bg-bad/10 text-bad text-sm font-semibold p-3">{t(err)}</p>}
    </div>
  );
}
