"use client";
// Formulario de la tarjeta: siempre Stripe, en todos los países. El número va del navegador directo a Stripe.
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import type { PlanChoice } from "./plan-picker";
import type { ChargeView } from "@/lib/trial";
import { CONSENT_VERSION, consentBody, type ConsentShown } from "@/lib/billing-consent";
import { track } from "@/components/analytics";
import type { CardAskWhere } from "@/app/api/track/event";
import { useT } from "@/lib/i18n/client";
import { CardBoundary } from "./card-boundary";
import { DemoCardForm } from "./demo-card-form";

const Opening = () => { const t = useT(); return <p className="grid h-40 place-items-center text-sm font-semibold text-muted">{t("Abriendo el formulario seguro…")}</p>; };
// Stripe (@stripe/stripe-js + @stripe/react-stripe-js) solo se descarga cuando de verdad se va a pagar. Antes entraba
// en la primera carga de /empezar, donde nadie paga todavía: son las 7 preguntas del cuestionario.
// Va sin ssr: monta Elements de Stripe, que solo existe en el navegador.
const StripePay = dynamic(() => import("./stripe-pay").then((m) => m.StripePay), { ssr: false, loading: Opening });
const StripeCardSave = dynamic(() => import("./stripe-pay").then((m) => m.StripeCardSave), { ssr: false, loading: Opening });

/** `sub`: la suscripción que se acaba de pagar (para /pago/exito). */
export type CardSaved = { demo?: boolean; card?: { brand: string | null; last4: string | null }; charge?: ChargeView | null; outcome?: string; sub?: string };

/** `consent`: con 409, lo que de verdad se cobra (#329): la pantalla corrige el texto y pide tocar otra vez. */
type ConsentFix = { consent?: { promo?: boolean } };

/**
 * Tres usos: pagar el plan hoy (`payToday`), empezar la prueba de un socio (`stripeTrial`) o, sin ninguno, guardar la tarjeta para
 * un cobro programado (condominio, dejarla lista, cambiarla). En modo demo se simula sin llamar a Stripe.
 * #329: `consent` da el texto del cobro recurrente (consentFor): va justo arriba del botón y, al tocarlo, se mandan la
 * versión y los montos que se vieron. Sin él el servidor no programa ni cobra un plan nuevo (solo cambia la tarjeta de un
 * cobro que ya existe). Si el servidor cobraría otro monto (p. ej. la tarjeta ya usó el 50 %), responde 409 con `promo`:
 * se vuelve a pedir el texto con ese valor y la persona toca otra vez.
 */
export function CardForm({ choice, demo, submitLabel, note, onSaved, beforeStart, condo, onStart, consent, where, payToday = false, stripeTrial = false, shown: visible = true, boxed = false }: {
  /** Los campos en su propia caja, con candado y marcas (card-box.tsx). */
  boxed?: boolean;
  /** false: carga escondido detrás de otra pantalla (la persona todavía no lo ve). */
  shown?: boolean;
  /** 0082: prueba de un socio (H2U). La tarjeta se guarda sin cobrar; el servidor ya revisó que la cuenta puede usarla. */
  stripeTrial?: boolean;
  /** #357: se cobra hoy. */
  payToday?: boolean;
  choice: PlanChoice; demo: boolean; submitLabel: string; note: React.ReactNode; onSaved: (r: CardSaved) => void;
  /** Guarda lo que haga falta antes de crear el pago (la bienvenida guarda el plan). */
  beforeStart?: () => Promise<boolean>; condo?: string;
  /** Texto y montos del consentimiento del cobro recurrente (#329), arriba del botón. `promo`: el que corrigió el servidor. */
  consent?: (promo?: boolean) => ConsentShown;
  /** Se llama al enviar el formulario (Mi plan cuenta ahí su checkout_view, #293). */
  onStart?: () => void;
  /** #325: el pedido donde va el formulario. Con él se cuentan card_form_start y card_step_error. */
  where?: CardAskWhere;
}) {
  const [promoFix, setPromoFix] = useState<boolean | undefined>(undefined);
  const shown = consent?.(promoFix);
  const accepted = shown ? { consent: consentBody(shown) } : {};
  const consentText = shown && <p data-consent={CONSENT_VERSION} className="text-sm text-ink text-pretty">{shown.text}</p>;
  // 409 con el monto correcto: el texto de arriba cambia y la persona vuelve a tocar el botón (nada se guardó).
  const fixConsent = (j: ConsentFix) => { if (typeof j.consent?.promo === "boolean") setPromoFix(j.consent.promo); };
  // #325: tocó el formulario (una vez por pantalla).
  const started = useRef(false);
  const paying = useRef(false);
  const startOnce = () => { if (started.current) return; started.current = true; if (where) track("card_form_start", { where }); };

  if (demo) return <DemoCardForm submitLabel={submitLabel} note={note} consentText={consentText} onSaved={onSaved} onStart={onStart} boxed={boxed} />;
  const common = { choice, submitLabel, accepted, consentText, onConsentFix: fixConsent, onStart: () => { paying.current = true; startOnce(); onStart?.(); }, onFirstInput: startOnce, beforeStart, where, shown: visible };
  return (
    <div className="space-y-3">
      <CardBoundary paying={() => paying.current} onFail={() => { if (where) track("card_form_fail", { where, reason: "error" }); }}>
      {payToday && shown ? <StripePay {...common} amountMinor={shown.firstMinor} onPaid={onSaved} />
        : <StripeCardSave {...common} kind={stripeTrial ? "prueba" : "tarjeta"} condo={condo} onSaved={onSaved} boxed={boxed} />}
      </CardBoundary>
      {note ? <div className="text-sm text-ink text-pretty">{note}</div> : null}
    </div>
  );
}
