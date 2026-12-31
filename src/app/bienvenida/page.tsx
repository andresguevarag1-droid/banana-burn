import { isNativeRequest } from "@/lib/platform-server";
import { firstWorkoutSettings } from "@/lib/train-settings";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient, getViewer } from "@/lib/supabase/server";
import { getEntitlements } from "@/lib/entitlements";
import { INTENT_COOKIE, decodeIntent } from "@/lib/checkout-intent";
import { isCountry } from "@/lib/countries";
import { Wizard } from "./wizard";
import { TzSync } from "@/components/tz-sync";
import type { Goal } from "./goal";
import { BETA_GRACE_UNTIL, betaLive } from "@/lib/plans";
import { stripeOfferedTo } from "@/lib/stripe";
import { warmStripe } from "@/lib/stripe-warmup";
import { betaDates } from "@/components/beta-notice";
import { cardRequiredDemo, payNowDemo, payNowFor } from "@/lib/card-required";
import { isEmailClickKind } from "@/app/api/track/event";
import { getPrefs } from "@/lib/i18n/server";
import { LocaleProvider } from "@/lib/i18n/provider";
import { SOCIOS, SOCIO_COOKIE, socioTrialEnd, type Socio } from "@/lib/socios";
import { socioTrialOffer } from "@/lib/stripe-billing";

export const metadata = { title: "Bienvenida", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";


export default async function Bienvenida({ searchParams }: { searchParams: Promise<{ vista?: string; tarjeta?: string; e?: string; borrador?: string }> }) {
  const v = await getViewer();
  if (!v) redirect("/entrar?next=/bienvenida");

  // Lo que el visitante eligió en la landing viaja en cookies; se leen aquí para que el wizard
  // arranque igual en el servidor y en el navegador (sin leer document.cookie al hidratar).
  const jar = await cookies();
  const goal = jar.get("bb_objetivo")?.value;
  const initialGoal: Goal | null = goal === "grasa" || goal === "recomp" || goal === "fuerza" ? goal : null;
  const glp1 = jar.get("bb_programa")?.value === "glp1";
  const intent = decodeIntent(jar.get(INTENT_COOKIE)?.value);

  // Prueba gratis (7 días desde el registro, o el período de prueba del servicio) y si hoy tiene nutrición: misma regla
  // que el resto de la app (entitlements.ts). Con plan pagado o del equipo no hay prueba que mostrar.
  // 0043: si todavía no dejó su tarjeta (beta o prueba corriendo), al final se ofrece dejarla lista con 50 % el primer mes.
  let trialEndsAt: string | null = null, trialBeta = false, nutrition = true, cardOffer = false, chargeAt: string | null = null;
  // #269: cuenta creada desde el 23 de noviembre de 2026 sin su cobro listo: la tarjeta es obligatoria para empezar la prueba.
  // Solo demo: ?tarjeta=obligatoria lo muestra.
  const params = await searchParams;
  let cardRequired = false;
  // #357: cuenta desde el 1 dic 2026: el paso de la tarjeta cobra hoy (garantía de 7 días). Solo demo: ?tarjeta=pago.
  let payNow = false;
  let socio: Socio | null = null;
  if (v.demo) {
    // Demo igual que una cuenta real: la beta hasta su fin, o una cuenta nueva con sus 7 días.
    const beta = betaLive();
    trialEndsAt = beta ? BETA_GRACE_UNTIL : new Date(Date.now() + 7 * 864e5).toISOString();
    trialBeta = beta;
    cardOffer = true;
    chargeAt = trialEndsAt;
    cardRequired = cardRequiredDemo(true, params.tarjeta);
    payNow = payNowDemo(true, params.tarjeta);
    if (payNow) cardRequired = true;
    // Solo demo: ?tarjeta=prueba muestra el paso de la tarjeta con los 7 días gratis.
    if (params.tarjeta === "prueba") { cardRequired = true; socio = SOCIOS.web; chargeAt = socioTrialEnd(socio, new Date()).toISOString(); }
  } else {
    const ent = await getEntitlements(v);
    cardRequired = ent.cardStep === "card";
    if (cardRequired) {
      const { data: prof } = await (await createClient()).from("profiles").select("created_at").eq("id", v.id).maybeSingle();
      payNow = payNowFor((prof?.created_at as string | undefined) ?? null);
    }
    nutrition = ent.nutrition || ent.cardStep === "trial" || cardRequired;
    cardOffer = ent.cardStep === "trial" || ent.cardStep === "beta";
    if (ent.trial) { trialEndsAt = ent.trial.endsAt; trialBeta = Boolean(ent.trial.beta); }
    chargeAt = cardOffer ? (ent.cardStep === "beta" ? BETA_GRACE_UNTIL : trialEndsAt) : cardRequired ? ent.trialEndsAt ?? null : null;
    // 0082: llegó con el enlace de un socio (H2U) y su cuenta nunca tuvo un plan: días gratis con la tarjeta guardada en Stripe
    // en vez del pago de hoy. El primer cobro es al terminar esos días (desde que guarda la tarjeta).
    if (cardRequired) {
      socio = await socioTrialOffer(v, jar.get(SOCIO_COOKIE)?.value);
      if (socio) { payNow = false; chargeAt = socioTrialEnd(socio, new Date()).toISOString(); }
    }
  }
  // Dentro de la app no hay tarjeta ni cobro web: solo se arma el plan. Sin acceso, el muro de la app lleva a la compra de la tienda.
  const native = await isNativeRequest();
  if (native) {
    if (!v.demo && v.onboarded) redirect("/app");
    cardRequired = payNow = cardOffer = false; socio = null; chargeAt = null;
  }
  // #254: la bienvenida ya no ofrece la tarjeta. Primero el primer entreno (el resumen muestra la oferta, #199) y la tarjeta
  // siempre está en Mi plan. El paso solo se abre en la demo con ?vista=tarjeta, para revisarlo.
  // Solo demo: ?vista=tarjeta abre directo el paso de la tarjeta (con datos de ejemplo) para revisarlo.
  const vista = native ? undefined : params.vista;
  // #269: si ya guardó su plan y cerró la bienvenida en la tarjeta, al volver abre directo en ese paso.
  const resumeCard = cardRequired && !v.demo && v.onboarded;
  // Solo demo: ?vista=tarjeta-obligatoria abre el paso de la tarjeta obligatoria (desde el 23 nov), para revisarlo.
  if (v.demo && (vista === "tarjeta-obligatoria" || vista === "primer-minuto")) { cardRequired = true; cardOffer = true; nutrition = true; chargeAt ??= new Date(Date.now() + 7 * 864e5).toISOString(); }
  const startOnCard = v.demo && cardOffer && (vista === "tarjeta" || vista === "tarjeta-obligatoria" || vista === "primer-minuto");
  // #325: el botón de los correos de rescate (?e=tarjeta_rescate_1/2). Si ya dejó la tarjeta y terminó la bienvenida, a la app.
  const emailClick = isEmailClickKind(params.e) ? params.e : null;
  if (emailClick && !v.demo && v.onboarded && !resumeCard) redirect("/app");
  // Solo demo: ?vista=lenguaje abre el paso de experiencia para revisarlo ("Cómo te hablo" está en Perfil desde #255).
  const startOnVoice = v.demo && vista === "lenguaje";
  // #287: idioma de la cuenta (o el de /en y el navegador); las unidades guardadas solo si ya terminó la bienvenida.
  const prefs = await getPrefs();
  // #358: vuelve del registro de /empezar: la bienvenida toma el borrador de este navegador y sigue directo al pago.
  // Una cuenta que ya tenía su plan guardado no lo reemplaza con un borrador.
  const resume = params.borrador === "1" && (v.demo || !v.onboarded) && !resumeCard && !startOnCard;
  // Ya tenía su plan y entró desde /empezar con su cuenta de antes: a la app, sin rehacer la bienvenida.
  if (params.borrador === "1" && !v.demo && v.onboarded && !resumeCard) redirect("/app");

  // 20 dic 2026: "Tu primer minuto con Coach Banana" va antes de la tarjeta para quien llega recién registrado desde /empezar
  // (o en la demo con ?vista=primer-minuto&tarjeta=pago). Quien vuelve después o desde un correo va directo a la tarjeta.
  // 29 dic 2026: se quitó del registro real. De 4 cuentas nuevas del 28 dic, 3 se fueron en esa pantalla sin ver el precio.
  const firstMinute = payNow && v.demo && vista === "primer-minuto";
  // La tarjeta sale al entrar (o dos pasos después): stripe.js empieza a bajar ya, no al llegar al formulario.
  if (stripeOfferedTo(v.role) && (payNow || cardRequired || startOnCard || resumeCard)) warmStripe();
  // Vuelve a pagar con su plan ya guardado: su primer entreno real antes de la tarjeta.
  const train = resumeCard && (payNow || socio) ? await firstWorkoutSettings(await createClient(), v.id) : null;
  return (
    <>
      <TzSync current={v.tz} />
      <LocaleProvider locale={prefs.locale} units={prefs.units}><Wizard train={train} firstMinute={firstMinute} locale={prefs.locale} units={v.onboarded ? prefs.units : null} name={v.name} demo={v.demo} initialGoal={initialGoal} glp1={glp1} country={isCountry(v.country) ? v.country : null} intent={intent} trialEndsAt={trialEndsAt} trialBeta={trialBeta} nutrition={nutrition} cardOffer={startOnCard} cardRequired={cardRequired} onboarded={resumeCard} chargeAt={chargeAt} payments={!native && stripeOfferedTo(v.role)} startOnCard={startOnCard || resumeCard} startOnVoice={startOnVoice} betaFirstPaid={betaDates().firstPaid} betaLastFree={betaDates().lastFree} emailClick={emailClick} payNow={payNow} resume={resume} socio={socio ? { id: socio.id, name: socio.name, trialDays: socio.trialDays, gift: socio.gift } : null} /></LocaleProvider>
    </>
  );
}
