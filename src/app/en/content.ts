// Portada en inglés (#287): textos escritos para Estados Unidos, no traducidos frase a frase de la portada en español.
// Lo que depende de la fecha (beta, prueba sin tarjeta, tarjeta al registrarse) sale de offerFor("en-US").
import { PLANS } from "@/lib/plans";
import { TRIAL_DAYS } from "@/lib/copy";
import { fmtMoney } from "@/lib/i18n/format";
import { offerFor } from "@/lib/i18n/offer";
import { cardTrust, withTrustFaq } from "@/lib/card-trust";
import { payNowNow } from "@/lib/card-required";
import { PROMO_PCT } from "@/lib/trial";

const ENTRENO = PLANS.find((p) => p.id === "entreno")!;

/** Registro desde la portada en inglés: ?idioma=en deja el idioma en la cookie en el middleware. */
export const SIGNUP_EN = "/entrar?modo=registro&idioma=en";
export const SIGNIN_EN = "/entrar?idioma=en";
export const FROM_EN = fmtMoney(ENTRENO.price.mes, "en-US");
/** #357: desde el 1 dic 2026 no hay prueba gratis. Se calcula en cada render. */
export const ctaEn = (now = new Date()) => (payNowNow(now) ? `Start today, ${PROMO_PCT}% off` : `Start your ${TRIAL_DAYS}-day free trial`);

export const NAV_EN = [
  ["/en#how-it-works", "How it works"],
  ["/en#pricing", "Pricing"],
  ["/en#faq", "FAQ"],
] as const;

/** #323: desde CARD_REQUIRED_FROM van primero las preguntas del cobro (card-trust.ts), sin repetir las que tocan lo mismo. */
export const homeFaqEn = (now = new Date()): (readonly [string, string])[] => {
  const o = offerFor("en-US", now);
  return withTrustFaq([
    ["Do I need to know how to work out?", "No. Every exercise comes with an animated demo and simple cues from Coach Banana. Your first workout is short and teaches you the basic moves at your own pace."],
    [o.payNow ? "Is there a free trial?" : "How does the free trial work?", o.faqTrial("Training + Nutrition")],
    ["Can I train at home?", "Yes. Your plan uses what you have: a full gym, a pair of dumbbells or bands, or just your body."],
    ["I'm on Ozempic or Mounjaro. Is this for me?", `Yes. Banana Shield, included in Training + Nutrition${o.payNow ? "" : " and in your free trial"}, puts strength training and protein first so the weight you lose is fat, not muscle. It doesn't replace your doctor's advice.`],
    ["Can I use pounds and feet?", "Yes. You choose lb and ft/in or kg and cm when you set up your plan, and you can change it later in your profile."],
    ["How do I cancel?", o.faqCancel],
    ["How do I pay?", "With a credit or debit card. Prices are in US dollars (USD). Card details go straight to our payment processor and never touch our servers."],
  ], cardTrust("en-US", now), ["Do I need to know how to work out?", "Can I train at home?", "How do I cancel?"]);
};
