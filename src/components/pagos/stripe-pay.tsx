"use client";
// Formularios de Stripe: pagar hoy, guardar la tarjeta sin cobrar y compras de un solo pago. Cuenta de Atlas Solutions CR LLC.
// El formulario es de Stripe (iframe): el número de la tarjeta nunca pasa por nuestro servidor. Flujo "intent diferido":
//   1. El formulario se muestra con el monto del texto de consentimiento (sin crear nada todavía).
//   2. Al tocar el botón: elements.submit() valida, el servidor crea el pago con el consentimiento (/api/pagos/stripe)
//      y stripe.confirmPayment() lo confirma aquí mismo (la verificación del banco se abre encima, sin salir de la página).
//   3. /api/pagos/stripe/confirmar lo CONSULTA en Stripe y activa el plan. El webhook hace lo mismo si se cierra la página.
import { useEffect, useMemo, useRef, useState } from "react";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { Elements, ExpressCheckoutElement, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import Image from "next/image";
import { CircleNotch, Lock } from "@/components/icons";
import type { PlanChoice } from "./plan-picker";
import type { CardSaved } from "./card-form";
import { CardRetry } from "./card-boundary";
import { CardBox } from "./card-box";
import { track, trackStartTrial } from "@/components/analytics";
import type { StartTrial } from "@/lib/meta-pixel";
import { cardField, failKind, FAIL_MESSAGE, SAVE_MESSAGE } from "@/lib/pago-fallo";
import { detectInstallEnv, inAppOpenIn } from "@/lib/install-env";
import { useLocale, useT } from "@/lib/i18n/client";
import type { CardAskWhere } from "@/app/api/track/event";

const PK = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";
let stripePromise: Promise<Stripe | null> | null = null;
// Si la descarga falla (red del celular), se olvida la promesa: antes quedaba guardada y el formulario no aparecía nunca más.
const getStripe = () => (stripePromise ??= PK ? loadStripe(PK, { locale: "es-419" }).catch((e: unknown) => { stripePromise = null; throw e; }) : Promise.resolve(null));
// 19 dic: Stripe arranca en cuanto este archivo llega al navegador (dos pasos antes de la tarjeta), no al dibujar el formulario.
if (typeof window !== "undefined") getStripe().catch(() => { /* se reintenta al mostrar el formulario */ });

/**
 * 31 dic 2026: Link va solo como botón de arriba, nunca dentro del formulario. A quien Stripe ya conoce, el formulario le mostraba su
 * tarjeta con un "Confirmar" pequeño, y nuestro botón seguía diciendo "Completa los datos de tu tarjeta": al tocarlo daba error
 * con la tarjeta a la vista. A quien no conoce le ofrecía guardar sus datos y pedía un teléfono más.
 */
const WALLETS = { applePay: "never", googlePay: "never", link: "never" } as const;

/**
 * 1 ene 2027: dentro de Facebook, Instagram o TikTok no se ofrece Link. Abre otra ventana, y una persona del anuncio lo tocó, salió a
 * esa ventana y no volvió. Apple Pay y Google Pay se quedan, si el teléfono los tiene. El nombre que se ve ahí es el de la app.
 */
const expressOptions = () => {
  const inApp = typeof navigator !== "undefined" && !!inAppOpenIn(detectInstallEnv(navigator.userAgent, { maxTouchPoints: navigator.maxTouchPoints }));
  return { buttonType: { applePay: "plain", googlePay: "plain" }, buttonHeight: 52, paymentMethods: { applePay: "auto", googlePay: "auto", link: inApp ? "never" : "auto", amazonPay: "never", paypal: "never", klarna: "never" } } as const;
};
const stripeLocale = (l: string) => (l === "en-US" ? "en" : "es-419") as "en" | "es-419";

/** Colores de la marca para el formulario de Stripe (sin emojis, tipografía del sistema). */
const appearance = {
  theme: "stripe" as const,
  variables: { colorPrimary: "#1F1A0E", colorText: "#1F1A0E", colorDanger: "#B42318", borderRadius: "14px", fontSizeBase: "16px", spacingUnit: "4px" },
  rules: { ".Input": { padding: "14px", border: "1px solid #E7DEC8" }, ".Label": { fontWeight: "600" } },
};

/** La promesa de Stripe para <Elements> y su reintento: `failed` si no se pudo descargar; `attempt` va de key para montar de nuevo. */
function useStripeLoader(onFail?: () => void) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const stripe = useMemo(getStripe, [attempt]);
  const failRef = useRef(onFail);
  useEffect(() => {
    let on = true;
    stripe.catch(() => { if (on) { setFailed(true); failRef.current?.(); } });
    return () => { on = false; };
  }, [stripe]);
  return { stripe, attempt, failed, retry: () => { setFailed(false); setAttempt((n) => n + 1); } };
}
const loadFail = (where?: CardAskWhere) => () => { if (where) track("card_form_fail", { where, reason: "error" }); };

type Accepted = { consent?: { version: string; first_amount_minor: number; full_amount_minor: number } };

export function StripePay(props: { choice: PlanChoice; amountMinor: number; submitLabel: string; accepted: Accepted; consentText: React.ReactNode; onPaid: (r: CardSaved) => void; onConsentFix: (j: { consent?: { promo?: boolean } }) => void; onStart?: () => void; onFirstInput?: () => void; beforeStart?: () => Promise<boolean>; where?: CardAskWhere; shown?: boolean }) {
  const { stripe, attempt, failed, retry } = useStripeLoader(loadFail(props.where));
  const tt = useT(), lang = useLocale();
  if (!PK) return <p className="text-sm text-muted">{tt("Este pago no está disponible por ahora.")}</p>;
  if (failed) return <CardRetry onRetry={retry} />;
  return (
    <Elements key={attempt} stripe={stripe} options={{ mode: "payment", amount: props.amountMinor, currency: "usd", setupFutureUsage: "off_session", allowedPaymentMethodTypes: ["card"], appearance, locale: stripeLocale(lang) }}>
      <Inner {...props} />
    </Elements>
  );
}

function Inner({ choice, submitLabel, accepted, consentText, onPaid, onConsentFix, onStart, onFirstInput, beforeStart, where, shown = true }: Parameters<typeof StripePay>[0]) {
  const t = useT();
  const watch = useCardWatch(where, onFirstInput);
  const load = useLoadWatch(where, shown);
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  // 25 dic 2026: el 24 dic alguien tocó pagar con la tarjeta a medio llenar, vio "Revisa los datos" y se fue. Mientras no
  // esté completa, el botón dice qué falta; si la toca igual, la pantalla lleva al campo con el problema.
  const [complete, setComplete] = useState(false);
  const slotRef = useRef<HTMLDivElement>(null);
  // 13 dic: Apple Pay / Google Pay arriba, como botón propio (Express Checkout). Solo aparece si el teléfono lo tiene.
  const [express, setExpress] = useState(false);
  const expressOpts = useMemo(expressOptions, []);
  const [closed, setClosed] = useState(false); // abrió Apple Pay, Google Pay o Link y lo cerró
  const [empty, setEmpty] = useState(true);
  const fail = (code: string | null | undefined, hint?: string | null) => {
    const kind = failKind(code ?? "error", hint);
    if (where) track("card_step_error", { where, reason: kind });
    setErr(FAIL_MESSAGE[kind]);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await pay();
  }

  /** El mismo cobro para la tarjeta y para Apple Pay / Google Pay (los dos viven en el mismo grupo de Elements). */
  async function pay() {
    if (!stripe || !elements || busy) return;
    setErr(null);
    setBusy(true);
    watch.submitted();
    onStart?.();
    try {
      // 1. Validación del formulario (campos vacíos, número inválido) antes de crear nada.
      const { error: invalid } = await elements.submit();
      // 25 dic 2026: estas salidas no dejaban motivo (un "tocó pagar" del 24 dic quedó sin explicación). Ahora sí.
      if (invalid) {
        if (where) track("card_step_error", { where, reason: "datos", campo: cardField(invalid) });
        elements.getElement("payment")?.focus(); setErr(invalid.message ? `${invalid.message} ${t("Revisa el campo marcado en rojo.")}` : t("Revisa los datos de tu tarjeta."));
        slotRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
        setBusy(false); return;
      }
      if (beforeStart && !(await beforeStart())) { if (where) track("card_step_error", { where, reason: "error" }); setBusy(false); return; }
      // 2. El servidor crea el pago con el consentimiento que se ve arriba del botón.
      const r = await fetch("/api/pagos/stripe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: choice.plan, billing: choice.billing, ...accepted }) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; clientSecret?: string; order?: string; error?: string; consent?: { promo?: boolean } };
      if (!j.ok || !j.clientSecret) {
        onConsentFix(j);
        if (where) track("card_step_error", { where, reason: r.status >= 500 ? "conexion" : "error" });
        setErr(r.status >= 500 || !j.error ? "No pudimos abrir el pago. Intenta de nuevo en un momento." : j.error);
        setBusy(false);
        return;
      }
      // 3. Confirmación aquí mismo. La verificación del banco (3DS) se abre encima; solo algunos métodos salen y vuelven.
      if (where) track("card_stage", { where, paso: "servidor" });
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements, clientSecret: j.clientSecret, redirect: "if_required",
        confirmParams: { return_url: `${window.location.origin}/api/pagos/stripe/vuelta` },
      });
      if (error) { fail(error.decline_code ?? error.code, error.message); setBusy(false); return; }
      // 4. El servidor lo consulta en Stripe y activa el plan.
      if (where) track("card_stage", { where, paso: "banco" });
      const c = await fetch("/api/pagos/stripe/confirmar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paymentIntent: paymentIntent?.id }) });
      const cj = (await c.json().catch(() => ({}))) as { outcome?: string; kind?: string; error?: string };
      if (cj.outcome === "pago_ok") { onPaid({ outcome: "enviado", charge: null, ...(j.order ? { sub: `str:${j.order}` } : {}) }); return; }
      if (cj.outcome === "confirmando") { if (where) track("card_step_error", { where, reason: "sin_confirmar" }); setErr(FAIL_MESSAGE.sin_confirmar); setBusy(false); return; }
      fail(cj.kind ?? "rechazada");
    } catch {
      if (where) track("card_step_error", { where, reason: "conexion" });
      setErr(FAIL_MESSAGE.conexion);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {/* Con Apple Pay / Google Pay disponible, las condiciones van arriba para que se lean antes de cualquiera de los dos botones. */}
      {express && consentText}
      <div hidden={!express}>
        <ExpressCheckoutElement
          options={expressOpts}
          onReady={(e) => { const m = e.availablePaymentMethods, any = !!m && Object.values(m).some(Boolean); setExpress(any); if (any) watch.express("visto"); }}
          onClick={(e) => { setClosed(false); watch.touched(); watch.express("tocado", e.expressPaymentType); e.resolve({ business: { name: "Banana Burn" } }); }}
          onCancel={() => { setClosed(true); watch.express("cerrado"); }}
          onConfirm={() => { void pay(); }}
        />
        {closed && <p role="status" className="mt-2 rounded-2xl bg-banana-soft p-3 text-sm font-semibold text-ink text-pretty">{t("No se guardó nada. Inténtalo otra vez o escribe tu tarjeta aquí abajo.")}</p>}
        <p className="mt-2 text-xs text-muted text-pretty">{t("Con Apple Pay, Google Pay o Link pagas con un toque, sin escribir la tarjeta. Aplican las mismas condiciones de arriba.")}</p>
        <div className="mt-4 flex items-center gap-3 text-xs font-semibold text-muted"><span className="h-px flex-1 bg-line" />{t("o paga con tarjeta")}<span className="h-px flex-1 bg-line" /></div>
      </div>
      <div ref={slotRef} className="scroll-mt-24"><PaymentSlot ready={ready}>
        <PaymentElement onReady={() => { setReady(true); load.ready(); }} onLoadError={load.error} onFocus={watch.touched} onChange={(e) => { watch.changed(e); setComplete(!!e.complete); setEmpty(!!e.empty); if (e.complete) setErr(null); }} options={{ layout: "tabs", wallets: WALLETS, fields: { billingDetails: { address: "if_required" } }, terms: { card: "never" } }} />
      </PaymentSlot></div>
      {!express && consentText}
      {err && <p role="alert" className="rounded-2xl bg-red-50 p-3 text-sm text-red-800 text-pretty">{t(err)}</p>}
      <button type="submit" disabled={!stripe || !ready || busy} className="btn-primary w-full h-14 text-base">
        {busy ? <CircleNotch className="size-5 animate-spin" aria-hidden /> : null}
        {busy ? t("Procesando tu pago") : ready && !complete && !empty ? t("Completa los datos de tu tarjeta") : submitLabel}
      </button>
      <p className="flex items-start gap-2 text-xs text-muted text-pretty"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden />{t("Pago seguro procesado por Stripe para Atlas Solutions CR LLC. Banana Burn nunca ve el número de tu tarjeta. En tu estado de cuenta aparece como ATLASLLC* BANANA BURN.")}</p>
    </form>
  );
}

/**
 * Mientras aparece el formulario de Stripe (17 dic 2026; tarda 1 a 3 s, más en el navegador de Instagram): la forma de los
 * campos en gris y Coach Banana pequeño con "Preparando tu pago seguro". Así la pantalla no salta cuando llega el
 * formulario y la espera refuerza que el pago es seguro. Si pasan 4 s, avisa que la conexión va lenta.
 */
function CardLoading() {
  const t = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setSlow(true), 4000); return () => window.clearTimeout(id); }, []);
  const bar = "rounded-xl bg-[linear-gradient(90deg,rgba(27,21,5,.06)_0%,rgba(27,21,5,.11)_50%,rgba(27,21,5,.06)_100%)] bg-[length:200%_100%] motion-safe:animate-[bb-shimmer_1.4s_linear_infinite]";
  return (
    <div role="status" aria-live="polite" data-card-loading className="space-y-3">
      <div className="flex items-center gap-3">
        <Image src="/brand/mascota-sola.webp" alt="" width={44} height={44} priority className="size-11 shrink-0 rounded-full bg-banana object-cover object-top motion-safe:animate-[floaty_1.6s_ease-in-out_infinite]" />
        <p className="text-sm font-bold text-ink text-pretty">{slow ? t("Casi listo, tu conexión está un poco lenta.") : t("Preparando tu pago seguro…")}</p>
      </div>
      <div className={`h-12 ${bar}`} />
      <div className="grid grid-cols-2 gap-3"><div className={`h-12 ${bar}`} /><div className={`h-12 ${bar}`} /></div>
    </div>
  );
}

/** El formulario de Stripe con su espera: CardLoading encima hasta que Stripe avisa que está listo, luego aparece con un fundido corto. */
function PaymentSlot({ ready, children }: { ready: boolean; children: React.ReactNode }) {
  return (
    <div className="relative">
      {!ready && <CardLoading />}
      <div className={ready ? "motion-safe:animate-[fade_200ms_ease-out]" : "pointer-events-none absolute inset-x-0 top-0 opacity-0"} aria-hidden={!ready}>{children}</div>
    </div>
  );
}

/**
 * ¿Le apareció el formulario de Stripe? (15 dic 2026). card_form_ready con los segundos que tardó, o card_form_fail:
 * "error" si Stripe avisó que no pudo cargar, "slow" si a los 10 s seguía sin aparecer. Una vez cada uno por pantalla.
 * `shown` (27 dic 2026): el formulario puede cargar escondido detrás de "Tu primer minuto". Los segundos son los que la persona
 * esperó viéndolo: 0 si ya estaba listo cuando lo mostramos. Si nunca llega a verlo, no se cuenta nada.
 */
function useLoadWatch(where: CardAskWhere | undefined, shown: boolean) {
  const t0 = useRef<number | null>(null);
  const loaded = useRef(false);
  const done = useRef({ ready: false, fail: false });
  const sendReady = useRef(() => {});
  sendReady.current = () => {
    if (done.current.ready || t0.current === null) return;
    done.current.ready = true;
    if (where) track("card_form_ready", { where, secs: Math.min(300, Math.round((Date.now() - t0.current) / 1000)) });
  };
  useEffect(() => {
    if (!shown) return;
    t0.current ??= Date.now();
    if (loaded.current) { sendReady.current(); return; }
    const id = setTimeout(() => {
      if (!done.current.ready && !done.current.fail && where) { done.current.fail = true; track("card_form_fail", { where, reason: "slow" }); }
    }, 10_000);
    return () => clearTimeout(id);
  }, [where, shown]);
  return useMemo(() => ({
    ready: () => { loaded.current = true; sendReady.current(); },
    error: () => { if (done.current.fail) return; done.current.fail = true; if (where) track("card_form_fail", { where, reason: "error" }); },
  }), [where]);
}

/**
 * Lo que la persona hace en el formulario de Stripe, sin ningún dato de la tarjeta: tocó el primer campo (card_form_start,
 * por onFirstInput, el mismo contador del pedido), lo llenó completo (card_complete) y tocó el botón (card_submit). Una vez cada uno.
 */
function useCardWatch(where: CardAskWhere | undefined, onFirstInput?: () => void) {
  const seen = useRef({ touched: false, complete: false, submit: false, visto: false, tocado: false, cerrado: false });
  return useMemo(() => ({
    touched: () => { if (seen.current.touched) return; seen.current.touched = true; onFirstInput?.(); },
    changed: (e: { empty?: boolean; complete?: boolean }) => {
      if (!e.empty && !seen.current.touched) { seen.current.touched = true; onFirstInput?.(); }
      if (e.complete && !seen.current.complete) { seen.current.complete = true; if (where) track("card_complete", { where }); }
    },
    express: (paso: "visto" | "tocado" | "cerrado", tipo?: string) => { if (seen.current[paso]) return; seen.current[paso] = true; if (where) track("card_express", { where, paso, ...(tipo ? { tipo } : {}) }); },
    submitted: () => { if (seen.current.submit) return; seen.current.submit = true; if (where) track("card_submit", { where }); },
  }), [where, onFirstInput]);
}

/**
 * Guarda la tarjeta con Stripe SIN cobrar (SetupIntent, "intent diferido" igual que arriba).
 *   1. elements.submit() valida. 2. El servidor crea el SetupIntent con el consentimiento de arriba del botón.
 *   3. stripe.confirmSetup() aquí mismo (la verificación del banco se abre encima). 4. El servidor la lee en Stripe y la guarda.
 * `kind`: "prueba" empieza los días gratis de un socio (0082, H2U); "tarjeta" la deja para un cobro programado.
 */
const SAVE_API = { prueba: "/api/pagos/stripe/prueba", tarjeta: "/api/pagos/stripe/tarjeta" } as const;

export function StripeCardSave(props: { boxed?: boolean; kind: keyof typeof SAVE_API; choice: PlanChoice; condo?: string; submitLabel: string; accepted: Accepted; consentText: React.ReactNode; onSaved: (r: CardSaved) => void; onConsentFix: (j: { consent?: { promo?: boolean } }) => void; onStart?: () => void; onFirstInput?: () => void; beforeStart?: () => Promise<boolean>; where?: CardAskWhere; shown?: boolean }) {
  const { stripe, attempt, failed, retry } = useStripeLoader(loadFail(props.where));
  const tt = useT(), lang = useLocale();
  if (!PK) return <p className="text-sm text-muted">{tt("No se puede guardar la tarjeta por ahora. Escríbenos a hola@bananaburn.app.")}</p>;
  if (failed) return <CardRetry onRetry={retry} />;
  return (
    <Elements key={attempt} stripe={stripe} options={{ mode: "setup", currency: "usd", setupFutureUsage: "off_session", allowedPaymentMethodTypes: ["card"], appearance, locale: stripeLocale(lang) }}>
      <SaveInner {...props} />
    </Elements>
  );
}

function SaveInner({ boxed, kind: use, choice, condo, submitLabel, accepted, consentText, onSaved, onConsentFix, onStart, onFirstInput, beforeStart, where, shown = true }: Parameters<typeof StripeCardSave>[0]) {
  const t = useT();
  const MSG = use === "prueba" || condo ? SAVE_MESSAGE : FAIL_MESSAGE; // cambiar la tarjeta de un plan vencido sí cobra
  const watch = useCardWatch(where, onFirstInput);
  const load = useLoadWatch(where, shown);
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // La tarjeta ya usó sus días gratis en otra cuenta: puede empezar pagando hoy su primer mes.
  const [used, setUsed] = useState(false);
  const [ready, setReady] = useState(false);
  // 30 dic 2026: lo mismo que ya tenía el pago de hoy. Alguien tocó "Empezar mis 7 días gratis" sin escribir la tarjeta, no supo
  // qué faltaba y se fue. El botón dice qué falta, la pantalla lleva al campo y Apple Pay / Google Pay van arriba.
  const [complete, setComplete] = useState(false);
  const [express, setExpress] = useState(false);
  const expressOpts = useMemo(expressOptions, []);
  const [closed, setClosed] = useState(false); // abrió Apple Pay, Google Pay o Link y lo cerró
  const [empty, setEmpty] = useState(true);
  const slotRef = useRef<HTMLDivElement>(null);
  const fail = (code: string | null | undefined, hint?: string | null) => {
    const kind = failKind(code ?? "error", hint);
    if (where) track("card_step_error", { where, reason: kind });
    setErr(MSG[kind]);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await save();
  }

  /** El mismo guardado para la tarjeta y para Apple Pay / Google Pay (los dos viven en el mismo grupo de Elements). */
  async function save() {
    if (!stripe || !elements || busy) return;
    setErr(null);
    setUsed(false);
    setBusy(true);
    watch.submitted();
    onStart?.();
    try {
      const { error: invalid } = await elements.submit();
      // 25 dic 2026: estas salidas no dejaban motivo (un "tocó pagar" del 24 dic quedó sin explicación). Ahora sí.
      if (invalid) { if (where) track("card_step_error", { where, reason: "datos", campo: cardField(invalid) }); elements.getElement("payment")?.focus(); setErr(invalid.message ? `${invalid.message} ${t("Revisa el campo marcado en rojo.")}` : t("Revisa los datos de tu tarjeta.")); slotRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }); setBusy(false); return; }
      if (beforeStart && !(await beforeStart())) { if (where) track("card_step_error", { where, reason: "error" }); setBusy(false); return; }
      const r = await fetch(SAVE_API[use], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: choice.plan, billing: choice.billing, ...(condo ? { condo } : {}), ...accepted }) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; clientSecret?: string; error?: string; consent?: { promo?: boolean } };
      if (!j.ok || !j.clientSecret) {
        onConsentFix(j);
        if (where) track("card_step_error", { where, reason: r.status >= 500 ? "conexion" : "error" });
        setErr(r.status >= 500 || !j.error ? "No pudimos abrir el formulario. Intenta de nuevo en un momento." : j.error);
        setBusy(false);
        return;
      }
      if (where) track("card_stage", { where, paso: "servidor" });
      const { error, setupIntent } = await stripe.confirmSetup({
        elements, clientSecret: j.clientSecret, redirect: "if_required",
        confirmParams: { return_url: `${window.location.origin}/api/pagos/stripe/vuelta` },
      });
      if (error) { fail(error.decline_code ?? error.code, error.message); setBusy(false); return; }
      if (where) track("card_stage", { where, paso: "banco" });
      const c = await fetch(`${SAVE_API[use]}/confirmar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ setupIntent: setupIntent?.id }) });
      const cj = (await c.json().catch(() => ({}))) as { outcome?: string; kind?: string; error?: string; result?: string; card?: CardSaved["card"]; charge?: CardSaved["charge"]; startTrial?: StartTrial | null; consent?: { promo?: boolean } };
      if (cj.outcome === "prueba_ok") { trackStartTrial(cj.startTrial); onSaved({ outcome: "prueba" }); return; }
      if (cj.outcome === "guardada") {
        // #331: si esta tarjeta empezó la prueba, StartTrial al píxel con el event_id que el servidor ya mandó a Meta.
        trackStartTrial(cj.startTrial);
        onSaved({ card: cj.card, charge: cj.charge ?? null, outcome: cj.result });
        return;
      }
      // No se guardó y no es un rechazo del banco: el monto cambió (#329), hay un cobro en curso o demasiados intentos.
      if (!cj.outcome && cj.error) { onConsentFix(cj); setErr(cj.error); setBusy(false); return; }
      if (cj.outcome === "confirmando") { if (where) track("card_step_error", { where, reason: "sin_confirmar" }); setErr(MSG.sin_confirmar); setBusy(false); return; }
      if (cj.outcome === "tarjeta_usada" && cj.error) { if (where) track("card_step_error", { where, reason: "error" }); setErr(cj.error); setUsed(true); setBusy(false); return; }
      fail(cj.kind ?? "rechazada");
    } catch {
      if (where) track("card_step_error", { where, reason: "conexion" });
      setErr(MSG.conexion);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {/* Con Apple Pay / Google Pay disponible, las condiciones van arriba para que se lean antes de cualquiera de los dos botones. */}
      {express && consentText}
      <div hidden={!express}>
        {/* Link sí: los dos cobros reales de diciembre entraron con Link y Stripe los devuelve como tarjeta. */}
        <ExpressCheckoutElement
          options={expressOpts}
          onReady={(e) => { const m = e.availablePaymentMethods, any = !!m && Object.values(m).some(Boolean); setExpress(any); if (any) watch.express("visto"); }}
          onClick={(e) => { setClosed(false); watch.touched(); watch.express("tocado", e.expressPaymentType); e.resolve({ business: { name: "Banana Burn" } }); }}
          onCancel={() => { setClosed(true); watch.express("cerrado"); }}
          onConfirm={() => { void save(); }}
        />
        {closed && <p role="status" className="mt-2 rounded-2xl bg-banana-soft p-3 text-sm font-semibold text-ink text-pretty">{t("No se guardó nada. Inténtalo otra vez o escribe tu tarjeta aquí abajo.")}</p>}
        <p className="mt-2 text-xs text-muted text-pretty">{t("Con Apple Pay, Google Pay o Link la guardas con un toque, sin escribirla. Hoy no se cobra nada y aplican las condiciones de arriba.")}</p>
        <div className="mt-4 flex items-center gap-3 text-xs font-semibold text-muted"><span className="h-px flex-1 bg-line" />{t("o escribe tu tarjeta")}<span className="h-px flex-1 bg-line" /></div>
      </div>
      <div ref={slotRef} className="scroll-mt-24 space-y-3">{err && <p role="alert" className="rounded-2xl bg-red-50 p-3 text-sm font-semibold text-red-800 text-pretty">{t(err)}</p>}<CardBox on={boxed}><PaymentSlot ready={ready}>
        <PaymentElement onReady={() => { setReady(true); load.ready(); }} onLoadError={load.error} onFocus={watch.touched} onChange={(e) => { watch.changed(e); setComplete(!!e.complete); setEmpty(!!e.empty); if (e.complete) setErr(null); }} options={{ layout: "tabs", wallets: WALLETS, fields: { billingDetails: { address: "if_required" } }, terms: { card: "never" } }} />
      </PaymentSlot></CardBox></div>
      {!express && consentText}
      {used && <a href={`/pago/checkout?plan=${choice.plan}&pago=${choice.billing}`} data-cta="tarjeta-usada-pagar" className="btn-ghost h-12 w-full">{t("Pagar hoy mi primer mes")}</a>}
      <button type="submit" disabled={!stripe || !ready || busy} className="btn-primary w-full h-14 text-base">
        {busy ? <CircleNotch className="size-5 animate-spin" aria-hidden /> : null}
        {busy ? t("Guardando tu tarjeta") : ready && !complete && !empty ? t("Completa los datos de tu tarjeta") : submitLabel}
      </button>
      {!boxed && <p className="flex items-start gap-2 text-xs text-muted text-pretty"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden />{t("Hoy no se cobra nada. Tu tarjeta la guarda Stripe para Atlas Solutions CR LLC. Banana Burn nunca ve su número.")}</p>}
    </form>
  );
}

/** Compra de un reto o una temporada: un solo cobro, sin guardar la tarjeta. El servidor ya creó el pago (clientSecret). */
export function StripeOncePay({ clientSecret, label, successHref }: { clientSecret: string; label: string; successHref: string }) {
  const { stripe, attempt, failed, retry } = useStripeLoader();
  const tt = useT(), lang = useLocale();
  if (!PK) return <p className="text-sm text-muted">{tt("Este pago no está disponible por ahora.")}</p>;
  if (failed) return <CardRetry onRetry={retry} />;
  return (
    <Elements key={attempt} stripe={stripe} options={{ clientSecret, appearance, locale: stripeLocale(lang) }}>
      <OnceInner label={label} successHref={successHref} />
    </Elements>
  );
}

function OnceInner({ label, successHref }: { label: string; successHref: string }) {
  const t = useT();
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || busy) return;
    setErr(null);
    setBusy(true);
    try {
      const { error, paymentIntent } = await stripe.confirmPayment({ elements, redirect: "if_required", confirmParams: { return_url: `${window.location.origin}/api/pagos/stripe/vuelta` } });
      if (error) { setErr(FAIL_MESSAGE[failKind(error.decline_code ?? error.code ?? "error", error.message)]); setBusy(false); return; }
      // Ya se cobró: si esta consulta falla, el webhook lo otorga y la pantalla de confirmación espera.
      await fetch("/api/pagos/stripe/compra", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paymentIntent: paymentIntent?.id }) }).catch(() => null);
      window.location.assign(successHref);
    } catch {
      setErr(FAIL_MESSAGE.conexion);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <PaymentSlot ready={ready}>
        <PaymentElement onReady={() => setReady(true)} onLoadError={() => setErr("No pudimos cargar el formulario. Revisa tu conexión y vuelve a abrir esta página.")} options={{ layout: "tabs", wallets: { applePay: "auto", googlePay: "auto", link: "never" } }} />
      </PaymentSlot>
      {err && <p role="alert" className="rounded-2xl bg-red-50 p-3 text-sm text-red-800 text-pretty">{t(err)}</p>}
      <button type="submit" disabled={!stripe || !ready || busy} aria-busy={busy} className="btn-primary w-full h-14 text-base">
        {busy ? <CircleNotch className="size-5 animate-spin" aria-hidden /> : null}
        {busy ? t("Procesando tu pago") : label}
      </button>
      <p className="flex items-start gap-2 text-xs text-muted text-pretty"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden />Pago seguro procesado por Stripe para Atlas Solutions CR LLC. En tu estado de cuenta aparece como ATLASLLC* BANANA BURN.</p>
    </form>
  );
}
