"use client";
import dynamic from "next/dynamic";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowCounterClockwise, ArrowSquareOut, Check, CircleNotch, Copy, CreditCard, Globe, Info, Lock, ShieldCheck, WarningCircle } from "@/components/icons";
import { cardInputErrors, formatCardNumber, formatExp, onlyDigits, onvoCardBody, onvoCardError, type CardErrors, type CardInput } from "@/lib/card-input";
import type { PlanChoice } from "./plan-picker";
import type { ChargeView } from "@/lib/trial";
import { onvoFailCode, reportPayFail } from "./report-fail";
import { CONSENT_VERSION, consentBody, type ConsentShown } from "@/lib/billing-consent";
import { track, trackStartTrial } from "@/components/analytics";
import type { StartTrial } from "@/lib/meta-pixel";
import { failKind, type FailKind } from "@/lib/pago-fallo";
import type { CardAskWhere } from "@/app/api/track/event";
import { browserIntentUrl, detectInstallEnv, inAppOpenIn, payElsewherePath } from "@/lib/install-env";
// Stripe (@stripe/stripe-js + @stripe/react-stripe-js) solo se descarga cuando de verdad se va a pagar. Antes entraba
// en la primera carga de /empezar, donde nadie paga todavía: son las 7 preguntas del cuestionario.
const StripePay = dynamic(() => import("./stripe-pay").then((m) => m.StripePay), {
  ssr: false,
  loading: () => <p className="grid h-40 place-items-center text-sm font-semibold text-muted">Abriendo el pago seguro…</p>,
});
// StripePay sí va sin ssr: monta Elements de Stripe, que solo existe en el navegador.
const StripeTrialPay = dynamic(() => import("./stripe-pay").then((m) => m.StripeTrialPay), {
  ssr: false,
  loading: () => <p className="grid h-40 place-items-center text-sm font-semibold text-muted">Abriendo el formulario seguro…</p>,
});

const ONVO_PAYMENT_METHODS = "https://api.onvopay.com/v1/payment-methods";
/** #325: si ONVO tarda más que esto en responder, se ofrece Tilopay. */
export const ONVO_SLOW_MS = 8000;

/** Mensaje para la persona: los errores 5xx del servidor pueden traer detalles técnicos, así que van con un texto claro. */
export const plainError = (r: { error?: string; status: number }, fallback: string) => (r.status >= 500 || !r.error ? fallback : r.error);

export type CardSaved = { demo?: boolean; card?: { brand: string | null; last4: string | null }; charge?: ChargeView | null; outcome?: string };

/** `consent`: con 409, lo que de verdad se cobra (#329): la pantalla corrige el texto y pide tocar otra vez. */
type ConsentFix = { consent?: { promo?: boolean } };

type Post = ConsentFix & { ok?: boolean; error?: string; demo?: boolean; customerId?: string; publicKey?: string; card?: CardSaved["card"]; charge?: ChargeView | null; outcome?: string; startTrial?: StartTrial | null };

async function post(body: Record<string, unknown>): Promise<Post & { status: number }> {
  try {
    const r = await fetch("/api/pagos/tarjeta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as Post;
    return { ...j, status: r.status };
  } catch {
    return { ok: false, error: "Sin conexión. Revisa tu internet e intenta de nuevo.", status: 0 };
  }
}

type Provider = "onvo" | "tilopay";

/** ¿Hay Tilopay para tarjetas de otros países, y cuál sugiere el servidor por país? Sin respuesta: ONVO, como siempre. */
function useProvider(skip: boolean) {
  const [info, setInfo] = useState<{ available: boolean; provider: Provider }>({ available: false, provider: "onvo" });
  useEffect(() => {
    if (skip) return;
    let alive = true;
    fetch("/api/pagos/tilopay", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { available?: boolean; suggested?: string }) => { if (alive && j.available) setInfo({ available: true, provider: j.suggested === "tilopay" ? "tilopay" : "onvo" }); })
      .catch(() => {});
    return () => { alive = false; };
  }, [skip]);
  return [info, (p: Provider) => setInfo((x) => ({ ...x, provider: p }))] as const;
}

/** 0081: ¿Stripe para el pago de hoy, y lo sugiere el servidor por país (fuera de Costa Rica)? Sin respuesta: no. */
function useStripeProvider(off: boolean) {
  const [s, setS] = useState<{ available: boolean; on: boolean }>({ available: false, on: false });
  useEffect(() => {
    if (off) return;
    let alive = true;
    fetch("/api/pagos/stripe", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { available?: boolean; suggested?: string } | null) => { if (alive && j?.available) setS({ available: true, on: j.suggested === "stripe" }); })
      .catch(() => {});
    return () => { alive = false; };
  }, [off]);
  return [s, (on: boolean) => setS((x) => ({ ...x, on }))] as const;
}

/**
 * Formulario de tarjeta. El número, el vencimiento y el CVV van del navegador DIRECTO a ONVO con la llave publicable
 * (POST /v1/payment-methods); a nuestro servidor solo llega el ID de la tarjeta que devuelve ONVO. Nada se guarda en el
 * navegador. En modo demo se simula todo sin llamar a ONVO.
 * Tarjetas de fuera de Costa Rica (Tilopay, 0042): la persona guarda la tarjeta en la página segura de Tilopay y vuelve a
 * Mi plan. `beforeRedirect` deja guardado lo que haga falta antes de salir (la bienvenida guarda el plan).
 * #329: `consent` da el texto del cobro recurrente (consentFor): va justo arriba del botón y, al tocarlo, se mandan la
 * versión y los montos que se vieron. Sin él el servidor no programa ni cobra un plan nuevo (solo cambia la tarjeta de un
 * cobro que ya existe). Si el servidor cobraría otro monto (p. ej. la tarjeta ya usó el 50 %), responde 409 con `promo`:
 * se vuelve a pedir el texto con ese valor y la persona toca otra vez.
 */
export function CardForm({ choice, demo, submitLabel, note, onSaved, beforeRedirect, condo, onStart, consent, where, payToday = null, stripeTrial = false }: {
  /** 0082: prueba de un socio (H2U). La tarjeta se guarda con Stripe sin cobrar; el servidor ya revisó que la cuenta puede usarla. */
  stripeTrial?: boolean;
  /** #357: pago desde el día 1: la página de Tilopay cobra este monto hoy (texto ya formateado, p. ej. "$4.99"), sin verificación de centavos. */
  payToday?: string | null;
  choice: PlanChoice; demo: boolean; submitLabel: string; note: React.ReactNode; onSaved: (r: CardSaved) => void; beforeRedirect?: () => Promise<boolean>; condo?: string;
  /** Texto y montos del consentimiento del cobro recurrente (#329), arriba del botón. `promo`: el que corrigió el servidor. */
  consent?: (promo?: boolean) => ConsentShown;
  /** Se llama al enviar el formulario, antes de ONVO o de salir a Tilopay (Mi plan cuenta ahí su checkout_view, #293). */
  onStart?: () => void;
  /** #325: el pedido donde va el formulario. Con él se cuentan card_form_start, card_step_error y card_tilopay_hint. */
  where?: CardAskWhere;
}) {
  const id = useId();
  const [c, setC] = useState<CardInput>({ holder: "", number: "", exp: "", cvv: "" });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState<null | "tarjeta" | "guardar">(null);
  const [err, setErr] = useState<string | null>(null);
  const errors: CardErrors = touched ? cardInputErrors(c) : {};
  const up = (p: Partial<CardInput>) => setC((x) => ({ ...x, ...p }));
  // Condominio con tarjeta (0066): solo tarjetas verificadas con ONVO (el token de Tilopay no se puede verificar).
  const [pay, setProvider] = useProvider(demo || !!condo);
  // Stripe (0081) solo para el pago de hoy de una cuenta nueva (#357); cambiar la tarjeta sigue con ONVO o Tilopay.
  const [str, setStripe] = useStripeProvider(demo || !!condo || payToday === null);
  const tilopay = !(str.available && str.on) && pay.available && pay.provider === "tilopay";
  const [promoFix, setPromoFix] = useState<boolean | undefined>(undefined);
  const shown = consent?.(promoFix);
  const accepted = shown ? { consent: consentBody(shown) } : {};
  const consentText = shown && <p data-consent={CONSENT_VERSION} className="text-sm text-ink text-pretty">{shown.text}</p>;
  // 409 con el monto correcto: el texto de arriba cambia y la persona vuelve a tocar el botón (nada se guardó).
  const fixConsent = (j: ConsentFix) => { if (typeof j.consent?.promo === "boolean") setPromoFix(j.consent.promo); };
  // #325: tocó el formulario (una vez por pantalla), el procesador la rechazó, o ONVO falló o tardó: se ofrece Tilopay.
  const started = useRef(false);
  const startOnce = () => { if (started.current) return; started.current = true; if (where) track("card_form_start", { where }); };
  const fail = (reason: FailKind) => { if (where) track("card_step_error", { where, reason }); };
  const [onvoTrouble, setOnvoTrouble] = useState(false);
  useEffect(() => {
    if (busy !== "tarjeta" || tilopay) return;
    const t = setTimeout(() => setOnvoTrouble(true), ONVO_SLOW_MS);
    return () => clearTimeout(t);
  }, [busy, tilopay]);
  const tilopayHint = pay.available && !tilopay && onvoTrouble;
  useEffect(() => { if (tilopayHint && where) track("card_tilopay_hint", { where }); }, [tilopayHint, where]);

  // #362: dentro de Instagram o Facebook, la página de Tilopay (que sale del sitio y vuelve, a veces con la verificación del
  // banco en otra ventana) se corta. Antes de salir se ofrece abrir el pago en el navegador predeterminado; se puede seguir aquí.
  const [openIn, setOpenIn] = useState<"Safari" | "Chrome" | null>(null);
  const [stay, setStay] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    try { setOpenIn(inAppOpenIn(detectInstallEnv(navigator.userAgent, { standalone: matchMedia("(display-mode: standalone)").matches, maxTouchPoints: navigator.maxTouchPoints }))); } catch { /* sin navegador */ }
  }, []);
  const android = openIn === "Chrome";
  const askBrowser = tilopay && !!openIn && !stay;
  useEffect(() => { if (askBrowser && where) track("card_browser_ask", { where }); }, [askBrowser, where]);
  const resumeUrl = () => `${window.location.origin}${payElsewherePath(window.location.pathname)}`;
  async function openBrowser() {
    if (where) track("card_browser_open", { where });
    if (beforeRedirect && !(await beforeRedirect())) return;
    if (android) { window.location.href = browserIntentUrl(resumeUrl()); return; }
    try { await navigator.clipboard.writeText(resumeUrl()); setCopied(true); } catch { setCopied(true); }
  }

  async function goTilopay(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy("tarjeta");
    startOnce();
    onStart?.();
    if (beforeRedirect && !(await beforeRedirect())) { setBusy(null); return; }
    try {
      const r = await fetch("/api/pagos/tilopay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ purpose: "tarjeta", plan: choice.plan, billing: choice.billing, ...accepted }) });
      const j = (await r.json().catch(() => ({}))) as ConsentFix & { ok?: boolean; url?: string; error?: string };
      if (j.ok && j.url) { if (where) track("card_tilopay_go", { where, inapp: !!openIn }); window.location.assign(j.url); return; }
      fixConsent(j);
      fail("error");
      setErr(plainError({ error: j.error, status: r.status }, "No pudimos abrir la página de pago. Intenta de nuevo."));
    } catch {
      fail("conexion");
      setErr("Sin conexión. Revisa tu internet e intenta de nuevo.");
    }
    setBusy(null);
  }

  const switcher = str.available && shown && !tilopay ? (
    <button type="button" onClick={() => { setErr(null); setStripe(true); }} className="tap text-sm font-semibold text-ink underline underline-offset-2">¿Tu tarjeta es de otro país? Paga con Apple Pay, Google Pay o tarjeta</button>
  ) : pay.available && (
    <button type="button" onClick={() => { setErr(null); setProvider(tilopay ? "onvo" : "tilopay"); }} className="tap text-sm font-semibold text-ink underline underline-offset-2">
      {tilopay ? "¿Tu tarjeta es de Costa Rica?" : "¿Tu tarjeta es de otro país?"}
    </button>
  );

  if (stripeTrial && shown && !demo) {
    return (
      <StripeTrialPay choice={choice} submitLabel={submitLabel} accepted={accepted as { consent: ReturnType<typeof consentBody> }} consentText={consentText}
        onSaved={onSaved} onConsentFix={fixConsent} onStart={() => { startOnce(); onStart?.(); }} onFirstInput={startOnce} beforeStart={beforeRedirect} where={where} />
    );
  }

  if (str.available && str.on && shown) {
    return (
      <StripePay choice={choice} amountMinor={shown.firstMinor} submitLabel={submitLabel} accepted={accepted as { consent: ReturnType<typeof consentBody> }} consentText={consentText}
        onPaid={onSaved} onConsentFix={fixConsent} onStart={() => { startOnce(); onStart?.(); }} onFirstInput={startOnce} beforeStart={beforeRedirect} where={where} />
    );
  }

  if (tilopay) {
    return (
      <form onSubmit={goTilopay} noValidate className="space-y-3" aria-describedby={`${id}-sec`}>
        {/* Lo que la persona va a ver en la página de pago, antes de ir: la verificación temporal que muestra esa página
            (Total $0.10 y pre-autorización de $1) asustaba y casi todos cancelaban en segundos. */}
        <ul aria-label="Antes de seguir" className="space-y-3 rounded-[1.5rem] border border-line bg-white p-4 shadow-sm">
          {[
            [ShieldCheck, "Página de pago segura", "Escribes tu tarjeta en una página cifrada y vuelves aquí sola al terminar."],
            payToday
              ? [ArrowCounterClockwise, `Verás el cobro de hoy: ${payToday}`, "Es tu primer pago. Tienes garantía de 7 días: si no es para ti, te devolvemos el 100 % desde Mi plan."]
              : [ArrowCounterClockwise, "Verás una verificación de centavos", "Tu banco hace una retención temporal (de $0.10 hasta $1) para confirmar que la tarjeta es real y la libera al instante. No es el cobro de tu plan."],
            [Globe, "Tarjetas de cualquier país", "Se cobra en dólares. Si tu banco lo pide, activa las compras internacionales."],
          ].map(([Icon, title, detail]) => {
            const I = Icon as typeof ShieldCheck;
            return (
              <li key={title as string} className="flex gap-3">
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-peel/10"><I weight="duotone" className="size-[18px] text-peel" /></span>
                <div><p className="text-sm font-extrabold text-ink">{title as string}</p><p className="mt-0.5 text-sm leading-relaxed text-body text-pretty">{detail as string}</p></div>
              </li>
            );
          })}
        </ul>
        {err && <p role="alert" className="flex gap-2 rounded-2xl border border-bad/20 bg-bad/5 p-3 text-sm font-semibold text-bad"><WarningCircle weight="duotone" className="size-5 shrink-0" />{err}</p>}
        {askBrowser ? (
          <div data-pay-browser={openIn} className="space-y-3 rounded-[1.5rem] border-2 border-ink bg-banana-soft p-4">
            <p className="text-base font-extrabold text-ink">Para pagar, ábrelo en tu navegador predeterminado</p>
            <p className="text-sm leading-relaxed text-body text-pretty">Desde Instagram la página de pago a veces se cierra antes de terminar. En tu navegador entras con tu correo y sigues justo aquí, con tu plan guardado.</p>
            {android ? (
              <button type="button" onClick={openBrowser} data-cta="pago-abrir-navegador" className="btn-banana h-14 w-full text-base"><ArrowSquareOut weight="bold" className="size-5" />Abrir en mi navegador</button>
            ) : (
              <>
                <button type="button" onClick={openBrowser} data-cta="pago-copiar-enlace" className="btn-banana h-14 w-full text-base">
                  {copied ? <><Check weight="bold" className="size-5" />Enlace copiado</> : <><Copy weight="bold" className="size-5" />Copiar enlace</>}
                </button>
                <p className="text-sm text-body text-pretty">{copied ? "Ahora toca ··· arriba a la derecha y elige «Abrir en el navegador externo», o pega el enlace en tu navegador." : "Después toca ··· arriba a la derecha y elige «Abrir en el navegador externo»."}</p>
              </>
            )}
            <button type="button" onClick={() => { setStay(true); if (where) track("card_browser_stay", { where }); }} data-cta="pago-seguir-aqui" className="tap w-full text-center text-sm font-semibold text-muted underline underline-offset-4 hover:text-ink">Pagar aquí de todas formas</button>
          </div>
        ) : (
          <>
            {consentText}
            <button type="submit" disabled={Boolean(busy)} aria-busy={Boolean(busy)} className="btn-banana h-14 w-full text-base">
              {busy ? <><CircleNotch weight="bold" className="size-5 animate-spin motion-reduce:animate-none" />Abriendo la página segura…</> : submitLabel}
            </button>
          </>
        )}
        <div className="text-sm text-ink text-pretty">{note}</div>
        <div>{switcher}</div>
        <p id={`${id}-sec`} className="flex items-start gap-2 text-xs text-muted text-pretty"><Lock weight="duotone" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" />Banana Burn nunca ve tu número de tarjeta: solo los últimos 4 dígitos.</p>
      </form>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setErr(null);
    if (Object.keys(cardInputErrors(c)).length) return;
    onStart?.();
    if (demo) {
      setBusy("guardar");
      await new Promise((r) => setTimeout(r, 500));
      setBusy(null);
      setC({ holder: "", number: "", exp: "", cvv: "" });
      return onSaved({ demo: true, card: { brand: "visa", last4: onlyDigits(c.number).slice(-4) } });
    }
    setBusy("tarjeta");
    const prep = await post({ action: "preparar" });
    if (!prep.ok || !prep.customerId || !prep.publicKey) {
      setBusy(null);
      if (prep.status === 0 || prep.status >= 500) { fail(prep.status === 0 ? "conexion" : "error"); setOnvoTrouble(true); }
      return setErr(plainError(prep, "No pudimos preparar el pago. Intenta de nuevo."));
    }
    // Directo a ONVO: nuestro servidor nunca ve estos datos.
    let pmId: string | null = null;
    try {
      const r = await fetch(ONVO_PAYMENT_METHODS, {
        method: "POST",
        headers: { Authorization: `Bearer ${prep.publicKey}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(onvoCardBody(c, prep.customerId)),
      });
      const j = (await r.json().catch(() => null)) as { id?: unknown } | null;
      if (!r.ok || !j || typeof j.id !== "string") {
        setBusy(null);
        const code = j ? onvoFailCode(j) : `onvo_${r.status}`;
        reportPayFail({ provider: "onvo", stage: "tarjeta", code, plan: choice.plan, billing: choice.billing });
        const kind = failKind(code);
        fail(kind);
        // El procesador no respondió bien (no es la tarjeta): se ofrece Tilopay.
        if (kind === "conexion" || r.status >= 500) setOnvoTrouble(true);
        return setErr(onvoCardError(j));
      }
      pmId = j.id;
    } catch {
      setBusy(null);
      reportPayFail({ provider: "onvo", stage: "tarjeta", code: "conexion", plan: choice.plan, billing: choice.billing });
      fail("conexion");
      setOnvoTrouble(true);
      return setErr("No pudimos abrir el pago seguro. Revisa tu conexión e intenta de nuevo.");
    }
    setBusy("guardar");
    const saved = await post({ action: "guardar", paymentMethodId: pmId, plan: choice.plan, billing: choice.billing, ...(condo ? { condo } : {}), ...accepted });
    setBusy(null);
    if (!saved.ok) {
      fixConsent(saved);
      fail(saved.status === 0 ? "conexion" : saved.status === 400 ? "rechazada" : "error");
      return setErr(plainError(saved, "No pudimos guardar tu tarjeta. Intenta de nuevo."));
    }
    setC({ holder: "", number: "", exp: "", cvv: "" });
    // #331: si esta tarjeta empezó la prueba, StartTrial al píxel con el event_id que el servidor ya mandó a Meta.
    trackStartTrial(saved.startTrial);
    onSaved({ card: saved.card, charge: saved.charge ?? null, outcome: saved.outcome });
  }

  const field = "input h-12 text-base";
  const errText = (k: keyof CardInput) => errors[k] && <span id={`${id}-${k}-e`} className="mt-1 block text-xs font-semibold text-bad">{errors[k]}</span>;
  return (
    <form onSubmit={submit} onFocusCapture={startOnce} noValidate className="space-y-3" aria-describedby={`${id}-sec`}>
      {demo && <p className="flex items-start gap-2 rounded-2xl bg-ink p-3 text-sm text-white/90"><Info weight="duotone" className="mt-0.5 size-5 shrink-0 text-banana" /><span><b>Modo demo:</b> no se guarda ninguna tarjeta real ni se hace ningún cobro. Usa cualquier número de prueba, como 4242 4242 4242 4242.</span></p>}
      <label className="block">
        <span className="text-sm font-bold text-ink">Nombre en la tarjeta</span>
        <input value={c.holder} onChange={(e) => up({ holder: e.target.value.slice(0, 80) })} autoComplete="cc-name" className={`${field} mt-1`} aria-invalid={Boolean(errors.holder)} aria-describedby={errors.holder ? `${id}-holder-e` : undefined} />
        {errText("holder")}
      </label>
      <label className="block">
        <span className="text-sm font-bold text-ink">Número de tarjeta</span>
        <span className="relative mt-1 block">
          <input value={c.number} onChange={(e) => up({ number: formatCardNumber(e.target.value) })} inputMode="numeric" autoComplete="cc-number" placeholder="0000 0000 0000 0000" className={`${field} pr-12 tabular-nums`} aria-invalid={Boolean(errors.number)} aria-describedby={errors.number ? `${id}-number-e` : undefined} />
          <CreditCard weight="duotone" aria-hidden className="pointer-events-none absolute right-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
        </span>
        {errText("number")}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-sm font-bold text-ink">Vencimiento</span>
          <input value={c.exp} onChange={(e) => up({ exp: formatExp(e.target.value) })} inputMode="numeric" autoComplete="cc-exp" placeholder="MM/AA" className={`${field} mt-1 tabular-nums`} aria-invalid={Boolean(errors.exp)} aria-describedby={errors.exp ? `${id}-exp-e` : undefined} />
          {errText("exp")}
        </label>
        <label className="block">
          <span className="text-sm font-bold text-ink">Código (CVV)</span>
          <input value={c.cvv} onChange={(e) => up({ cvv: onlyDigits(e.target.value).slice(0, 4) })} inputMode="numeric" autoComplete="cc-csc" placeholder="123" className={`${field} mt-1 tabular-nums`} aria-invalid={Boolean(errors.cvv)} aria-describedby={errors.cvv ? `${id}-cvv-e` : undefined} />
          {errText("cvv")}
        </label>
      </div>
      {err && <p role="alert" className="flex gap-2 rounded-2xl border border-bad/20 bg-bad/5 p-3 text-sm font-semibold text-bad"><WarningCircle weight="duotone" className="size-5 shrink-0" />{err}</p>}
      {consentText}
      <button type="submit" disabled={Boolean(busy)} aria-busy={Boolean(busy)} className="btn-banana h-14 w-full text-base">
        {busy ? <><CircleNotch weight="bold" className="size-5 animate-spin motion-reduce:animate-none" />{busy === "tarjeta" ? "Guardando tu tarjeta…" : "Confirmando…"}</> : submitLabel}
      </button>
      {tilopayHint && (
        <button type="button" onClick={() => { setErr(null); setProvider("tilopay"); }} className="btn-ghost h-12 w-full text-base">¿No carga? Prueba con la otra página de pago</button>
      )}
      <div className="text-sm text-ink text-pretty">{note}</div>
      {switcher && <div>{switcher}</div>}
      <p id={`${id}-sec`} className="flex items-start gap-2 text-xs text-muted text-pretty"><Lock weight="duotone" aria-hidden className="mt-0.5 size-4 shrink-0 text-peel" />Tu tarjeta viaja cifrada directo al procesador de pago. Banana Burn nunca ve el número: solo la marca y los últimos 4 dígitos.</p>
    </form>
  );
}
