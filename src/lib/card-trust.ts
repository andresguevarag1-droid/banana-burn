// Confianza para dejar la tarjeta (#323): cómo funciona la prueba, pago seguro, preguntas del cobro y quién está detrás.
// Solo desde CARD_REQUIRED_FROM (cardRequiredNow): antes, la prueba no pide tarjeta y nada de esto se muestra.
// Todo sale de los datos reales: precios de plans.ts y trial.ts, días de la prueba y del aviso, términos (/terminos).
// Nunca guardes estos textos en constantes de módulo: se calculan en cada render (las páginas públicas son ISR de 1 h).
import { PLANS } from "./plans";
import { TRIAL_DAYS } from "./copy";
import { PROMO_PCT, REMINDER_DAYS_BEFORE, promoPrice } from "./trial";
import { cardRequiredNow, payNowNow } from "./card-required";
import { GUARANTEE_DAYS } from "./garantia";
import { FIRST_HOME_MIN } from "./engine";
import { fmtMoney } from "./i18n/format";
import type { Locale } from "./i18n/locale";

const [ENTRENO, COMPLETO] = PLANS;
/** Día del cobro (el 8) y del aviso por correo (el 6). */
export const CHARGE_DAY = TRIAL_DAYS + 1;
export const NOTICE_DAY = CHARGE_DAY - REMINDER_DAYS_BEFORE;

export type CardTrust = {
  /** Título del bloque "Así funciona tu prueba". */
  title: string;
  /** Los 4 pasos: etiqueta corta ("Hoy", "Días 1 a 7"…), título y detalle. */
  steps: [string, string, string][];
  /** La línea bajo la línea de tiempo. */
  cancel: string;
  /** Versión de una línea, junto al formulario de tarjeta (bienvenida) y al registro (/entrar). */
  oneLine: string;
  /** Bloque "Pago seguro" (#350): título, 3 garantías (título y detalle) y la línea de abajo (conexión y empresa). */
  secureTitle: string;
  securePoints: [string, string][];
  secure: string;
  /** Marcas aceptadas, en el orden en que se muestran. */
  brandList: string[];
  brands: string;
  /** Línea chica debajo de cada botón de registro. */
  underCta: string;
  /** Quién está detrás: completa (portada) y corta (anuncio). */
  company: string;
  companyShort: string;
  /** Preguntas frecuentes del cobro. */
  faq: [string, string][];
  /** #357: textos del pago desde el día 1 (con garantía de 7 días en vez de prueba). */
  payNow?: boolean;
};

/** Textos de confianza del registro con tarjeta, o null antes de CARD_REQUIRED_FROM. */
export const cardTrust = (locale: Locale = "es-419", now = new Date()): CardTrust | null => (cardRequiredNow(now) ? trustCopy(locale, payNowNow(now)) : null);

/** Los mismos textos sin mirar la fecha: para el paso de la tarjeta de la bienvenida, que ya sabe si la cuenta la necesita. */
export function trustCopy(locale: Locale = "es-419", payNow = false): CardTrust {
  if (payNow) return payNowCopy(locale);
  const m = (n: number) => fmtMoney(n, locale);
  const [e1, c1, ea, ca] = [m(promoPrice("entreno")), m(promoPrice("completo")), m(ENTRENO.price.anual), m(COMPLETO.price.anual)];
  if (locale === "en-US") {
    const charge = `Your plan is charged: monthly with your first month at ${PROMO_PCT}% off (${e1} Training or ${c1} Training + Nutrition), or yearly (${ea} or ${ca}). USD, tax included.`;
    return {
      title: "How your trial works",
      steps: [
        ["Today", "Pick your plan and add your card", "Nothing is charged today."],
        [`Days 1 to ${TRIAL_DAYS}`, "Everything included", `Your first workout takes ${FIRST_HOME_MIN} min, and you can do it at home.`],
        [`Day ${NOTICE_DAY}`, "We email you", "We remind you before the charge, with the date and the amount."],
        [`Day ${CHARGE_DAY}`, "Your plan starts", charge],
      ],
      cancel: `Cancel in 2 taps from My plan. If you cancel before day ${CHARGE_DAY}, you pay nothing.`,
      oneLine: `Nothing is charged today. We email you on day ${NOTICE_DAY} and charge on day ${CHARGE_DAY}. Cancel before then and you pay nothing.`,
      secureTitle: "Secure payment",
      securePoints: [
        ["Nothing is charged today", `Your first charge is on day ${CHARGE_DAY}, never before.`],
        ["Banana Burn never sees your card", "Your card number goes encrypted straight to the payment processor. We only see the last 4 digits."],
        ["We remind you before charging", `We email you on day ${NOTICE_DAY} with the date and the amount. Cancel in 2 taps from My plan.`],
      ],
      secure: "Encrypted connection. Banana Burn is run by Atlas Solutions CR LLC.",
      brandList: ["Visa", "Mastercard"],
      brands: "Visa and Mastercard",
      underCta: `${TRIAL_DAYS} days free · Nothing charged today · Cancel anytime`,
      company: "Banana Burn is run by Atlas Solutions CR LLC, the company that charges your plan. Email us at hola@bananaburn.app and a real person will answer.",
      companyShort: "Banana Burn is run by Atlas Solutions CR LLC. Questions: hola@bananaburn.app.",
      faq: [
        ["Will I be charged today?", `No. Today you pick your plan and add your card, but nothing is charged. You get ${TRIAL_DAYS} days with everything included, and on day ${CHARGE_DAY} your plan is charged: monthly with your first month at ${PROMO_PCT}% off (${e1} Training or ${c1} Training + Nutrition), or yearly (${ea} or ${ca}). Prices in USD, tax included.`],
        ["Will you remind me before charging?", `Yes. On day ${NOTICE_DAY}, ${REMINDER_DAYS_BEFORE} days before the charge, we email you the date and the amount. You can always see them in My plan too.`],
        ["How do I cancel?", `Go to My plan, tap Cancel at no cost and then Confirm cancellation. No calls, no emails. If you cancel before day ${CHARGE_DAY}, nothing is charged and you keep access until your trial ends. If you already pay for a plan, you keep access until the end of the period you paid for.`],
        ["What if I change my mind after paying?", "You have 8 business days from each purchase to withdraw (right of withdrawal under Costa Rica's Law 7472). Email hola@bananaburn.app and we refund your payment. Outside that window we don't give prorated refunds for periods already started, unless the law requires it or we made a billing mistake."],
        ["Is it safe to add my card?", "Yes. Your card goes encrypted straight to the payment processor, which stores it. Banana Burn never sees your card number, only the last 4 digits. We accept Visa and Mastercard."],
        ["Does it work if I've never been to a gym?", "Yes, it's built for starting from zero. Your first workout is guided step by step, every exercise has an animated demo, and during the first week Coach Banana learns your weights."],
        ["Can I train at home?", `Yes. Choose home with dumbbells or bands, or no equipment, and your plan uses what you have. Your first workout takes ${FIRST_HOME_MIN} min and you can do it at home.`],
      ],
    };
  }
  const charge = `Se cobra tu plan: mensual con el primer mes al ${PROMO_PCT} % (${e1} Entreno o ${c1} ${COMPLETO.name}), o anual (${ea} o ${ca}). USD, IVA incluido.`;
  return {
    title: "Así funciona tu prueba",
    steps: [
      ["Hoy", "Eliges tu plan y dejas tu tarjeta", "Hoy no se cobra nada."],
      [`Días 1 a ${TRIAL_DAYS}`, "Todo incluido", `Tu primer entreno dura ${FIRST_HOME_MIN} min, también en casa.`],
      [`Día ${NOTICE_DAY}`, "Te avisamos por correo", "Antes del cobro, con la fecha y el monto."],
      [`Día ${CHARGE_DAY}`, "Empieza tu plan", charge],
    ],
    cancel: `Cancelas en 2 toques desde Mi plan. Si cancelas antes del día ${CHARGE_DAY}, no pagas nada.`,
    oneLine: `Hoy no se cobra nada. Te avisamos por correo el día ${NOTICE_DAY} y el cobro es el día ${CHARGE_DAY}. Si cancelas antes, no pagas nada.`,
    secureTitle: "Pago seguro",
    securePoints: [
      ["Hoy no se cobra nada", `El primer cobro es el día ${CHARGE_DAY}, nunca antes.`],
      ["Banana Burn nunca ve tu tarjeta", "Tu número va cifrado directo al procesador de pago. Nosotros solo vemos los últimos 4 dígitos."],
      ["Te avisamos antes de cobrar", `Te escribimos el día ${NOTICE_DAY} con la fecha y el monto. Cancelas en 2 toques desde Mi plan.`],
    ],
    secure: "Conexión cifrada. Banana Burn es de Atlas Solutions CR LLC.",
    brandList: ["Visa", "Mastercard"],
    brands: "Visa y Mastercard",
    underCta: `${TRIAL_DAYS} días gratis · Hoy no se cobra nada · Cancelas cuando quieras`,
    company: "Banana Burn es de Atlas Solutions CR LLC, la empresa que cobra tu plan. Escríbenos a hola@bananaburn.app; te responde una persona.",
    companyShort: "Banana Burn es de Atlas Solutions CR LLC. Dudas: hola@bananaburn.app.",
    faq: [
      ["¿Me cobran hoy?", `No. Hoy eliges tu plan y dejas tu tarjeta, pero no se cobra nada. Tienes ${TRIAL_DAYS} días con todo incluido y el día ${CHARGE_DAY} se cobra tu plan: mensual con tu primer mes al ${PROMO_PCT} % (${e1} en Entreno o ${c1} en ${COMPLETO.name}) o anual (${ea} o ${ca}). Precios en dólares (USD), IVA incluido.`],
      ["¿Me avisan antes de cobrar?", `Sí. El día ${NOTICE_DAY}, ${REMINDER_DAYS_BEFORE} días antes del cobro, te escribimos por correo con la fecha y el monto. También los ves siempre en Mi plan.`],
      ["¿Cómo cancelo?", `En Mi plan tocas Cancelar sin costo y luego Confirmar cancelación. Sin llamadas ni correos. Si cancelas antes del día ${CHARGE_DAY}, no se cobra nada y sigues con acceso hasta el final de tu prueba. Si ya pagas un plan, conservas el acceso hasta el final del periodo pagado.`],
      ["¿Y si me arrepiento después de pagar?", "Tienes 8 días hábiles desde cada compra para ejercer tu derecho de retracto, según la Ley 7472 de Costa Rica. Escríbenos a hola@bananaburn.app y te devolvemos el pago. Fuera de ese plazo no hacemos reembolsos proporcionales de periodos ya iniciados, salvo que la ley lo exija o por un error de cobro nuestro."],
      ["¿Es seguro poner mi tarjeta?", "Sí. Tu tarjeta va cifrada directo al procesador de pago, que es quien la guarda. Banana Burn nunca ve el número, solo los últimos 4 dígitos. Aceptamos Visa y Mastercard."],
      ["¿Sirve si nunca he ido a un gym?", "Sí, está hecha para empezar de cero. Tu primer entreno es guiado paso a paso, cada ejercicio trae su animación y la primera semana Coach Banana aprende tus pesos."],
      ["¿Puedo entrenar en casa?", `Sí. Eliges casa con mancuernas o bandas, o sin equipo, y el plan usa lo que tienes. Tu primer entreno dura ${FIRST_HOME_MIN} min y también lo puedes hacer en casa.`],
    ],
  };
}

/**
 * #357: desde el 1 de diciembre de 2026 (PAY_NOW_FROM) se paga al registrarse y se entrena ese mismo día. En vez de
 * "hoy no se cobra nada", la garantía de 7 días: si no es para ti, se devuelve el 100 % del primer cobro desde Mi plan.
 */
function payNowCopy(locale: Locale): CardTrust {
  return { ...payNowText(locale), payNow: true };
}

function payNowText(locale: Locale): CardTrust {
  const m = (n: number) => fmtMoney(n, locale);
  const G = GUARANTEE_DAYS;
  const [e1, c1, ea, ca, em, cm] = [m(promoPrice("entreno")), m(promoPrice("completo")), m(ENTRENO.price.anual), m(COMPLETO.price.anual), m(ENTRENO.price.mes), m(COMPLETO.price.mes)];
  if (locale === "en-US") {
    return {
      title: "How you start today",
      steps: [
        ["Today", "Pick your plan and pay your first month", `${e1} Training or ${c1} Training + Nutrition (${PROMO_PCT}% off), or yearly (${ea} or ${ca}). USD, tax included.`],
        ["Right after", "Your first workout", `It's ready in seconds and takes ${FIRST_HOME_MIN} min. You can do it at home.`],
        [`Days 1 to ${G}`, `${G}-day guarantee`, "Not for you? Ask for it with one tap in My plan, no questions asked. We give you 100% back."],
        ["Month 2", "Regular price", `From the second month, ${em} or ${cm} a month. Cancel anytime.`],
      ],
      cancel: `Cancel in 2 taps from My plan. If it's not for you in the first ${G} days, we refund your payment.`,
      oneLine: `Pay your first month at ${PROMO_PCT}% off and start training right away. ${G}-day guarantee: not for you, 100% back.`,
      secureTitle: "Secure payment",
      securePoints: [
        [`${G}-day guarantee, no questions asked`, "Not for you? Ask for it with one tap in My plan: no explaining, no talking to anyone. We give 100% of your first payment back to the same card."],
        ["Banana Burn never sees your card", "Your card number goes encrypted straight to the payment processor. We only see the last 4 digits."],
        ["No commitment", "Cancel in 2 taps from My plan. No calls, no emails."],
      ],
      secure: "Encrypted connection. Banana Burn is run by Atlas Solutions CR LLC.",
      brandList: ["Visa", "Mastercard"],
      brands: "Visa and Mastercard",
      underCta: `${G}-day guarantee · First month ${PROMO_PCT}% off · Cancel anytime`,
      company: "Banana Burn is run by Atlas Solutions CR LLC, the company that charges your plan. Email us at hola@bananaburn.app and a real person will answer.",
      companyShort: "Banana Burn is run by Atlas Solutions CR LLC. Questions: hola@bananaburn.app.",
      faq: [
        ["Will I be charged today?", `Yes, and you start training today. You pay your first month at ${PROMO_PCT}% off (${e1} Training or ${c1} Training + Nutrition) or the year (${ea} or ${ca}). Prices in USD, tax included. From the second month, the regular price.`],
        ["What if it's not for me?", `You have a ${G}-day guarantee. In the ${G} days after your first payment, tap Ask for my refund in My plan: your plan is canceled right away and we give you 100% back to the same card. Depending on your bank, it can take 5 to 10 business days to show.`],
        ["How do I cancel?", "Go to My plan, tap Cancel my plan and then Confirm cancellation. No calls, no emails. You keep access until the end of the period you paid for."],
        ["Is it safe to add my card?", "Yes. Your card goes encrypted straight to the payment processor, which stores it. Banana Burn never sees your card number, only the last 4 digits. We accept Visa and Mastercard."],
        ["Does it work if I've never been to a gym?", "Yes, it's built for starting from zero. Your first workout is guided step by step, every exercise has an animated demo, and during the first week Coach Banana learns your weights."],
        ["Can I train at home?", `Yes. Choose home with dumbbells or bands, or no equipment, and your plan uses what you have. Your first workout takes ${FIRST_HOME_MIN} min and you can do it at home.`],
      ],
    };
  }
  return {
    title: "Así empiezas hoy",
    steps: [
      ["Hoy", "Eliges tu plan y pagas tu primer mes", `${e1} Entreno o ${c1} ${COMPLETO.name} (${PROMO_PCT} %), o el año (${ea} o ${ca}). USD, IVA incluido.`],
      ["En seguida", "Tu primer entreno", `Queda listo en segundos y dura ${FIRST_HOME_MIN} min. También lo haces en casa.`],
      [`Días 1 a ${G}`, `Garantía de ${G} días`, "Si no es para ti, la pides con un toque en Mi plan, sin preguntas. Te devolvemos el 100 %."],
      ["Mes 2", "Precio normal", `Desde el segundo mes, ${em} o ${cm} al mes. Cancelas cuando quieras.`],
    ],
    cancel: `Cancelas en 2 toques desde Mi plan. Si en los primeros ${G} días no es para ti, te devolvemos tu pago.`,
    oneLine: `Pagas tu primer mes al ${PROMO_PCT} % y entrenas en el momento. Garantía de ${G} días sin preguntas: si no es para ti, te devolvemos el 100 %.`,
    secureTitle: "Pago seguro",
    securePoints: [
      [`Garantía de ${G} días, sin preguntas`, "Si no es para ti, la pides con un toque en Mi plan: no tienes que explicar nada ni hablar con nadie. Te devolvemos el 100 % de tu primer pago a la misma tarjeta."],
      ["Banana Burn nunca ve tu tarjeta", "Tu número va cifrado directo al procesador de pago. Nosotros solo vemos los últimos 4 dígitos."],
      ["Sin permanencia", "Cancelas en 2 toques desde Mi plan, sin llamadas ni correos."],
    ],
    secure: "Conexión cifrada. Banana Burn es de Atlas Solutions CR LLC.",
    brandList: ["Visa", "Mastercard"],
    brands: "Visa y Mastercard",
    underCta: `Garantía de ${G} días sin preguntas · Primer mes al ${PROMO_PCT} % · Cancelas cuando quieras`,
    company: "Banana Burn es de Atlas Solutions CR LLC, la empresa que cobra tu plan. Escríbenos a hola@bananaburn.app; te responde una persona.",
    companyShort: "Banana Burn es de Atlas Solutions CR LLC. Dudas: hola@bananaburn.app.",
    faq: [
      ["¿Me cobran hoy?", `Sí, y hoy mismo empiezas a entrenar. Pagas tu primer mes al ${PROMO_PCT} % (${e1} en Entreno o ${c1} en ${COMPLETO.name}) o el año (${ea} o ${ca}). Precios en dólares (USD), IVA incluido. Desde el segundo mes, el precio normal.`],
      ["¿Y si no es para mí?", `Tienes garantía de ${G} días. En los ${G} días siguientes a tu primer pago tocas Pedir mi devolución en Mi plan: tu plan se cancela en el momento y te devolvemos el 100 % a la misma tarjeta. Según tu banco, puede tardar de 5 a 10 días hábiles en verse.`],
      ["¿Cómo cancelo?", "En Mi plan tocas Cancelar mi plan y luego Confirmar cancelación. Sin llamadas ni correos. Conservas el acceso hasta el final del periodo pagado."],
      ["¿Es seguro poner mi tarjeta?", "Sí. Tu tarjeta va cifrada directo al procesador de pago, que es quien la guarda. Banana Burn nunca ve el número, solo los últimos 4 dígitos. Aceptamos Visa y Mastercard."],
      ["¿Sirve si nunca he ido a un gym?", "Sí, está hecha para empezar de cero. Tu primer entreno es guiado paso a paso, cada ejercicio trae su animación y la primera semana Coach Banana aprende tus pesos."],
      ["¿Puedo entrenar en casa?", `Sí. Eliges casa con mancuernas o bandas, o sin equipo, y el plan usa lo que tienes. Tu primer entreno dura ${FIRST_HOME_MIN} min y también lo puedes hacer en casa.`],
    ],
  };
}

/** Preguntas del cobro primero y después las demás, sin repetir temas. Antes de la fecha, la lista queda igual. */
export function withTrustFaq(items: readonly (readonly [string, string])[], trust: CardTrust | null, drop: readonly string[]): (readonly [string, string])[] {
  if (!trust) return [...items];
  return [...trust.faq, ...items.filter(([q]) => !drop.includes(q))];
}
