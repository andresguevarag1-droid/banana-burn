import { LegalPage, type LegalSection } from "../legal";
import { social } from "../seo";
import { TRIAL_DAYS } from "@/lib/copy";
import { BETA_ENDS_AT, BETA_GRACE_UNTIL, PLANS, betaLive } from "@/lib/plans";
import { money } from "@/lib/copy";
import { PROMO_PCT, PROMO_TERMS, promoPrice } from "@/lib/trial";
import { CARD_REQUIRED_FROM, PAY_NOW_FROM, WEB_TRIAL_FROM, cardRequiredNow, payNowNow, webTrialNow } from "@/lib/card-required";
import { GUARANTEE_DAYS } from "@/lib/garantia";
import { AUTO_ATTEMPTS, LAST_RETRY_DAY, RETRY_AFTER_DAYS } from "@/lib/trial";
import { RENEWAL_MAX_ATTEMPTS } from "@/lib/tilopay-renewal";
import { CONDO_FREE_DAYS, CONDO_TRY_DAYS } from "@/lib/condos";
import { REF_BASE_MONTHS, REF_ANNUAL_MONTHS, REF_GROUP_SIZE, REF_MAX_REWARDS_YEAR, REF_WINDOW_DAYS } from "@/lib/referrals";

// Pública e igual para todos: ISR (la CDN la sirve y se regenera cada hora; nada depende de la persona).
export const revalidate = 3600;

const ENTRENO = PLANS.find((p) => p.id === "entreno")!;

const TZ = "America/Costa_Rica";
const day = (ms: number) => new Date(ms).toLocaleDateString("es-419", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });

/**
 * Prueba gratis, tarjeta opcional y 50 % del primer mes (0043). Hasta el fin de la beta se muestran las reglas de la beta
 * y las de las cuentas nuevas desde el 1 de noviembre; desde esa fecha, las nuevas y el cierre de la beta. Las cuentas de la
 * beta siguen gratis 7 días después del lanzamiento (BETA_GRACE_UNTIL, 0045). Se calcula en cada render.
 */
function trialSection(now = new Date()): LegalSection {
  const launch = Date.parse(BETA_ENDS_AT), grace = Date.parse(BETA_GRACE_UNTIL);
  const lastBeta = day(launch - 1), launchDay = day(launch);
  const lastFree = day(grace - 1), firstPaid = day(grace);
  const promo = [
    `Dejar tu tarjeta lista es opcional. Si la guardas antes de tu primer cobro y nunca pagaste un plan, tu primer mes del plan mensual cuesta ${PROMO_PCT} % menos (por ejemplo, ${money(promoPrice("entreno"))} en vez de ${money(ENTRENO.price.mes)}). ${PROMO_TERMS}`,
    "El día que guardas la tarjeta no se te cobra nada. Te avisamos 2 días antes del cobro por correo, y también en la app y por notificación si las tienes activadas. En Mi plan siempre ves la fecha y el monto del cobro.",
    "Cancelas en 2 toques desde Mi plan: tocas Cancelar mi plan y confirmas. Si cancelas antes del cobro no se te cobra nada y sigues con acceso hasta el final de tu prueba. Al cancelar eliges si quitamos tu tarjeta guardada o si la conservamos, y te enviamos la confirmación por correo.",
    "Si el cobro no pasa, el acceso queda en pausa (no se borra nada), te avisamos y lo intentamos una sola vez más al día siguiente. Puedes cambiar tu tarjeta en Mi plan cuando quieras; el cobro se hace en ese momento.",
    "Desde el segundo mes se cobra el precio normal del plan y la suscripción se renueva cada mes o cada año hasta que la canceles.",
    "El número de tu tarjeta lo escribes en la página de nuestro procesador de pagos (Stripe, en todos los países) y nunca pasa por nuestros servidores. Solo guardamos la marca, los últimos 4 dígitos y el vencimiento para mostrártelos.",
  ];
  const rules = [
    `Al crear tu cuenta tienes ${TRIAL_DAYS} días de prueba gratis desde el registro, con todas las funciones, incluida la nutrición y Banana Shield, sin tarjeta. Al terminar, si no elegiste un plan, verás la pantalla de planes; tus datos quedan guardados.`,
    [`Si dejas tu tarjeta lista durante la prueba, el primer cobro es el día en que termina tu prueba (${TRIAL_DAYS} días después del registro), salvo que canceles antes. Guardar la tarjeta no alarga la prueba.`, ...promo, "La prueba gratis es una por persona y solo para cuentas nuevas."],
  ] as LegalSection["p"];
  const beta = `Las cuentas creadas durante el acceso anticipado (hasta el ${lastBeta}) tienen acceso completo y gratis hasta el ${lastFree}, sin tarjeta.`;
  // #357: desde el 1 de diciembre de 2026 no hay prueba gratis: el primer cobro es al registrarse, con garantía de 7 días.
  if (payNowNow(now)) {
    const from = day(Date.parse(PAY_NOW_FROM)), cardFrom = day(Date.parse(CARD_REQUIRED_FROM));
    return { id: "prueba", t: `Primer cobro y garantía de ${GUARANTEE_DAYS} días`, p: [
      `Desde el ${from}, al crear tu cuenta eliges tu plan y dejas tu tarjeta. Ese mismo día se cobra tu primer mes con ${PROMO_PCT} % de descuento (por ejemplo, ${money(promoPrice("entreno"))} en vez de ${money(ENTRENO.price.mes)}) o tu año, y empiezas a entrenar en el momento. No hay prueba gratis. El ${PROMO_PCT} % de descuento aplica solo al primer mes del plan mensual, una vez por cuenta, si nunca pagaste un plan. Desde el segundo mes se cobra el precio normal. El plan anual no tiene este descuento.`,
      [
        `Garantía de ${GUARANTEE_DAYS} días: si en los ${GUARANTEE_DAYS} días siguientes a tu primer cobro decides que Banana Burn no es para ti, tocas Pedir mi devolución en Mi plan. Tu plan se cancela en ese momento y te devolvemos el 100 % de ese primer cobro a la misma tarjeta; según tu banco, puede tardar de 5 a 10 días hábiles en verse. La garantía es una por persona, aplica solo al primer cobro de una cuenta nueva y no reemplaza tu derecho de retracto.`,
        "Si el cobro no pasa, el plan no se activa y no se te cobra nada: puedes intentarlo con otra tarjeta.",
        "Desde el segundo mes se cobra el precio normal del plan y la suscripción se renueva cada mes o cada año hasta que la canceles. Cancelas en 2 toques desde Mi plan y mantienes el acceso hasta el final del periodo que ya pagaste.",
        promo[5],
      ],
      `Desde el ${from} estas reglas aplican a todas las cuentas, también a las creadas antes: ya no hay prueba gratis. Hasta esa fecha hubo una prueba de ${TRIAL_DAYS} días (con tarjeta desde el ${cardFrom}).`,
    ] };
  }
  // 30 dic 2026: 7 días gratis con la tarjeta guardada en Stripe para las cuentas que nunca tuvieron un plan.
  if (webTrialNow(now)) {
    const from = day(Date.parse(WEB_TRIAL_FROM)), paid = day(Date.parse(PAY_NOW_FROM));
    return { id: "prueba", t: "Prueba gratis, tarjeta y primer cobro", p: [
      `Desde el ${from}, si tu cuenta nunca tuvo un plan, dejas tu tarjeta y empiezas ${TRIAL_DAYS} días gratis con todas las funciones, incluida la nutrición y Banana Shield. El día que la guardas no se te cobra nada.`,
      [`El primer cobro llega ${TRIAL_DAYS} días después de guardar tu tarjeta, salvo que canceles antes. Tu primer mes del plan mensual cuesta ${PROMO_PCT} % menos (por ejemplo, ${money(promoPrice("entreno"))} en vez de ${money(ENTRENO.price.mes)}). Desde el segundo mes se cobra el precio normal. El plan anual no tiene este descuento.`,
        "Te avisamos por correo 2 días antes del primer cobro, con la fecha y el monto.",
        "Si cancelas desde Mi plan antes del primer cobro, no pagas nada y conservas el acceso hasta el final de tus días gratis.",
        "Al terminar la prueba tienes las funciones del plan que elegiste: la nutrición y la foto de tu comida siguen solo en Entreno + Nutrición.",
        `Si el primer cobro no pasa, te avisamos y lo intentamos hasta ${AUTO_ATTEMPTS} veces en total: ese día, ${RETRY_AFTER_DAYS} día después y ${LAST_RETRY_DAY} días después. Sigues con acceso hasta el segundo intento; si tampoco pasa, el acceso queda en pausa y no se borra nada. Puedes cambiar tu tarjeta en Mi plan cuando quieras, y el cobro se hace en ese momento.`,
        "La prueba gratis es una por persona y una por tarjeta. Si ya la usaste o ya tuviste un plan, al empezar se cobra tu plan ese mismo día.",
        promo[5]],
      `Garantía de ${GUARANTEE_DAYS} días: quien paga el mismo día que empieza, sin prueba gratis, desde el ${paid}, puede pedir la devolución del 100 % de su primer cobro desde Mi plan durante los ${GUARANTEE_DAYS} días siguientes. Una por persona.`,
    ] };
  }
  // #269: desde el 23 de noviembre de 2026 la tarjeta se deja al registrarse. Las cuentas de antes conservan sus reglas.
  if (cardRequiredNow(now)) {
    const from = day(Date.parse(CARD_REQUIRED_FROM));
    return { id: "prueba", t: "Prueba gratis, tarjeta y primer cobro", p: [
      `Desde el ${from}, al crear tu cuenta dejas tu tarjeta para empezar tu prueba gratis de ${TRIAL_DAYS} días, con todas las funciones, incluida la nutrición y Banana Shield. El día que la guardas no se te cobra nada.`,
      [`El primer cobro es el día en que termina tu prueba (${TRIAL_DAYS} días después del registro), salvo que canceles antes. Si nunca pagaste un plan, tu primer mes del plan mensual cuesta ${PROMO_PCT} % menos (por ejemplo, ${money(promoPrice("entreno"))} en vez de ${money(ENTRENO.price.mes)}). ${PROMO_TERMS}`, ...promo.slice(1), "La prueba gratis es una por persona y solo para cuentas nuevas."],
      `Las cuentas creadas antes del ${from} conservan sus reglas: ${TRIAL_DAYS} días de prueba desde el registro, sin tarjeta, y el ${PROMO_PCT} % de descuento en el primer mes del plan mensual si dejaron su tarjeta lista antes de su primer cobro. ${beta}`,
    ] };
  }
  if (!betaLive(now)) return { id: "prueba", t: "Prueba gratis, tarjeta y primer cobro", p: [...rules, `Las cuentas creadas durante el acceso anticipado (hasta el ${lastBeta}) tienen acceso completo y gratis hasta el ${lastFree}, sin tarjeta. Si dejan su tarjeta lista antes, el primer cobro es el ${firstPaid}, con el ${PROMO_PCT} % de descuento en el primer mes si es mensual, salvo que cancelen antes. Si no la dejan, desde el ${firstPaid} ven la pantalla de planes hasta que elijan uno y paguen. No reciben días gratis adicionales después del ${lastFree}.`] };
  return { id: "prueba", t: "Acceso anticipado, prueba gratis y primer cobro", p: [
    `Hasta el ${lastBeta} Banana Burn está en acceso anticipado: todas las cuentas tienen acceso completo y gratis, sin tarjeta. Banana Burn se lanza el ${launchDay}, y las cuentas creadas durante el acceso anticipado siguen con acceso completo y gratis hasta el ${lastFree}.`,
    `Desde el ${firstPaid} se cobran los planes a esas cuentas. Si ya tienes cuenta, puedes dejar tu tarjeta lista antes de esa fecha: no se cobra nada al guardarla y el ${firstPaid} se cobra el plan que elegiste (con el ${PROMO_PCT} % de descuento en tu primer mes si es mensual), salvo que canceles antes. Si no la guardas, desde el ${firstPaid} verás la pantalla de planes hasta que elijas uno y pagues. Las cuentas creadas durante el acceso anticipado no reciben días gratis adicionales después del ${lastFree}.`,
    [...promo],
    `Para las cuentas nuevas desde el ${launchDay} aplica lo siguiente:`,
    ...rules,
  ] };
}

const DESCRIPTION = `Condiciones de uso de Banana Burn: servicio, salud, prueba gratis de ${TRIAL_DAYS} días y primer cobro, suscripciones, retos premium, condominios, referidos, comunidad y responsabilidad.`;
export const metadata = { title: "Términos y condiciones", description: DESCRIPTION, ...social({ title: "Términos y condiciones de Banana Burn", description: DESCRIPTION, path: "/terminos" }) };

/** La sección "prueba" se arma en cada render con trialSection() (depende de la fecha). */
/** #357: desde el 1 dic 2026 (sin prueba gratis para ninguna cuenta) estas secciones cambian su texto. */
const PAY_NOW_SECTIONS: Record<string, LegalSection> = {
  "cobro-recurrente": { id: "cobro-recurrente", t: "Cobro recurrente y cómo cancelar", p: [
    "Antes de pagar ves, justo arriba del botón, el monto que se cobra hoy y el monto que se cobra después cada mes o cada año. Al tocar el botón autorizas el cobro de hoy y el cobro recurrente hasta que canceles en Mi plan.",
    [`Plan mensual: hoy se cobra tu primer mes con ${PROMO_PCT} % de descuento si te toca (por ejemplo, ${money(promoPrice("entreno"))}), y luego se cobra ${money(ENTRENO.price.mes)} cada mes.`, `Plan anual: hoy se cobra el precio del año (por ejemplo, ${money(ENTRENO.price.anual)}) y luego se cobra lo mismo cada año.`, `Garantía de ${GUARANTEE_DAYS} días sobre tu primer cobro: la pides en Mi plan y te devolvemos el 100 %.`, "Cancelas cuando quieras desde Mi plan: conservas el acceso hasta el final del periodo pagado y no se te vuelve a cobrar. Si un cobro de renovación no pasa, el acceso se pausa hasta que se pague.", "Guardamos la fecha y la hora en que aceptaste, el plan, los montos y el país de tu conexión (nunca la dirección IP completa), como prueba de tu autorización."],
  ] },
  temporadas: { id: "temporadas", t: "Modo deporte (temporadas)", p: [
    "El Modo deporte es un extra mensual de US$2.99 (dólares) que se suma a tu plan pago. Cambia tu rutina por un programa de 8 semanas de Quema, Running, Raquetas o Cross Training. No tiene fechas oficiales: empieza el día que lo activas y, al terminar las 8 semanas, puedes seguir con un nuevo ciclo sin volver a pagar inscripción. La Temporada 1 (running, raquetas y cross training) se compró con un pago único y sigue disponible para quien la compró.",
    ["Antes de activarlo ves, justo arriba del botón, el monto y que se cobra cada mes. Al tocarlo autorizas el cobro de hoy a tu tarjeta guardada y el mismo cobro cada mes hasta que lo canceles.", "Lo cancelas cuando quieras desde la sección Modo deporte: conservas el modo hasta el final del mes pagado y no se te vuelve a cobrar. Si cancelas tu plan, el Modo deporte termina con él.", "Si un cobro mensual no pasa, lo reintentamos hasta 3 veces en los días siguientes; si no pasa, el Modo deporte se cancela y vuelves a tu rutina normal.", "Puedes cambiar de deporte cuando quieras sin costo extra: tu nuevo ciclo de 8 semanas empieza ese día.", "Quienes ya tenían un plan pago antes del 20 de diciembre de 2026 reciben el Modo deporte sin costo mientras su plan siga activo.", "Para usar el Modo deporte necesitas un plan pago activo. El cuestionario del modo solo acomoda tus días y cambia ejercicios: no es una evaluación médica. Si tienes dolor o una lesión, consulta a un profesional."],
  ] },
  reembolsos: { id: "reembolsos", t: "Reembolsos y derecho de retracto", p: [
    "Si contrataste a distancia puedes ejercer tu derecho de retracto dentro de los 8 días hábiles siguientes a la compra, conforme a la Ley N.º 7472 de Promoción de la Competencia y Defensa Efectiva del Consumidor, escribiendo a hola@bananaburn.app. Fuera de ese plazo no hacemos reembolsos proporcionales de periodos ya iniciados, salvo cuando la ley lo exija o por un error de cobro de nuestra parte.",
    `Además, tu primer cobro tiene la garantía de ${GUARANTEE_DAYS} días, que se pide en Mi plan (ver «Primer cobro y garantía de ${GUARANTEE_DAYS} días»).`,
  ] },
};

const SECTIONS: LegalSection[] = [
  { id: "servicio", t: "El servicio", p: [
    // TODO(dueño): agregar la cédula jurídica de Atlas Resources SRL cuando esté confirmada.
    "Banana Burn es una aplicación web de entrenamiento y nutrición con un entrenador basado en inteligencia artificial. Es una marca de Atlas Solutions CR LLC (9251 SW 13th St, Miami, FL 33174, Estados Unidos), la empresa que cobra los planes. La aplicación la opera Atlas Resources SRL, sociedad costarricense con domicilio en San José, Costa Rica, que también responde por tus datos. Te da rutinas, cargas sugeridas, metas de calorías y proteína, recetas, retos y una comunidad. Al crear una cuenta aceptas estos términos y la Política de privacidad.",
  ] },
  { id: "salud", t: "Salud y seguridad", p: [
    "Banana Burn no es un dispositivo médico ni un servicio médico: no diagnostica, trata, cura ni previene enfermedades, y no sustituye la consulta con un profesional de salud. La información es general y educativa.",
    ["Consulta a tu médico antes de empezar, sobre todo si tienes una condición del corazón, presión alta, lesiones, estás embarazada o tomas medicamentos.", "Si sientes dolor de pecho, mareo, falta de aire o dolor agudo, detente de inmediato y busca atención médica. En una emergencia llama al número de emergencias de tu país.", "El programa Banana Shield acompaña a personas que usan medicamentos GLP-1 recetados por su médico. No damos indicaciones sobre dosis, cambios ni suspensión del medicamento, y no recomendamos péptidos ni compuestos no aprobados.", "Tú decides las cargas y la intensidad. Entrena con técnica correcta y dentro de tus capacidades."],
  ] },
  { id: "coach", t: "El Coach Banana", p: [
    "Las respuestas del Coach Banana y la lectura de la foto de tu comida se generan con inteligencia artificial y pueden contener errores. Úsalas como guía y no como diagnóstico. Hay un límite de preguntas por día y por mes según tu plan, que se muestra en la pantalla del coach, para mantener el servicio disponible para todos.",
    "Las calorías, la proteína y los gramos son aproximados, también los de la foto: el aceite, el azúcar y lo que queda debajo no se ven. No uses la foto ni las recetas para saber si un alimento tiene algo que te da alergia o que tu médico te prohibió.",
  ] },
  { id: "cuenta", t: "Tu cuenta", p: [
    "Debes ser mayor de 18 años y dar información veraz. Eres responsable del acceso a tu correo y de la actividad de tu cuenta. Podemos suspender cuentas que incumplan estos términos o pongan en riesgo a otras personas.",
    "Puedes borrar tu cuenta cuando quieras desde Perfil, con Borrar mi cuenta, y antes descargar tus datos. Si pagas con tarjeta en la web, al borrarla cancelamos tu suscripción y quitamos tu tarjeta. Si compraste en la App Store o Google Play, cancela primero la suscripción en la tienda. Los pasos y lo que se conserva están en bananaburn.app/eliminar-cuenta.",
  ] },
  { id: "prueba", t: "Prueba gratis", p: [] },
  { id: "planes", t: "Planes, pagos y renovación", p: [
    "Los planes y precios vigentes se muestran en la página de precios, en dólares estadounidenses (USD). Los pagos los procesa Stripe y se cobran a nombre de Atlas Solutions CR LLC. Algunos cobros, como las renovaciones de planes anteriores, los procesan ONVO Pay o Tilopay a nombre de Atlas Resources SRL. Si tu tarjeta es en otra moneda, tu banco hace la conversión y puede cobrar comisiones propias.",
    ["Las suscripciones se renuevan automáticamente al final de cada periodo (mensual o anual) hasta que las canceles.", "Puedes cancelar cuando quieras en 2 toques desde Mi plan: tocas Cancelar mi plan y confirmas. Sigues con acceso hasta el final del periodo ya pagado y no se renueva. Te enviamos la confirmación por correo.", `Si un cobro de renovación no pasa, el acceso se pausa en ese momento, te avisamos y lo intentamos hasta ${RENEWAL_MAX_ATTEMPTS} veces en total, una por día. Puedes cambiar tu tarjeta en Mi plan antes. Si ningún intento pasa, el plan se cancela y no se te cobra más; tus datos quedan guardados y puedes elegir un plan de nuevo cuando quieras.`, "Si cambiamos un precio, te avisaremos con al menos 30 días de anticipación y aplicará desde tu siguiente renovación."],
  ] },
  { id: "compras-apple", t: "Si compras en la app de iPhone", p: [
    "Cuando el plan se compra dentro de la app de iPhone, lo cobra Apple en tu Apple ID y no usamos ninguna tarjeta guardada con nosotros. El precio y la duración se muestran antes de confirmar.",
    ["Se renueva solo al final de cada periodo, salvo que lo canceles al menos 24 horas antes en tu iPhone: Ajustes, tu nombre, Suscripciones.", "Cambiar de plan, cancelar y pedir un reembolso se hace con Apple, según sus reglas. Borrar tu cuenta de Banana Burn no cancela esa suscripción.", "El plan sirve en la app y en la web con la misma cuenta.", "La licencia para usar la app descargada del App Store es el contrato estándar de Apple (apple.com/legal/internet-services/itunes/dev/stdeula). El servicio, el soporte y el contenido son responsabilidad nuestra, no de Apple."],
  ] },
  { id: "compras-google", t: "Si compras en la app de Android", p: [
    "Cuando el plan se compra dentro de la app de Android, lo cobra Google Play con la forma de pago de tu cuenta de Google y no usamos ninguna tarjeta guardada con nosotros. El precio y la duración se muestran antes de confirmar.",
    ["Se renueva solo al final de cada periodo, salvo que lo canceles antes en Google Play: tu foto, Pagos y suscripciones, Suscripciones.", "Cancelar y pedir un reembolso se hace en Google Play, según sus reglas. Borrar la app o tu cuenta de Banana Burn no cancela esa suscripción.", "El plan sirve en la app y en la web con la misma cuenta."],
  ] },
  // #329: lo mismo que dice el texto de consentimiento arriba del botón que guarda la tarjeta (src/lib/billing-consent.ts).
  { id: "cobro-recurrente", t: "Cobro recurrente y cómo cancelar", p: [
    "Antes de guardar tu tarjeta ves, justo arriba del botón, la fecha y el monto del primer cobro y el monto que se cobra después cada mes o cada año. Al tocar el botón autorizas ese cobro recurrente hasta que canceles en Mi plan. El día que guardas la tarjeta durante tu prueba no se cobra nada.",
    [`Plan mensual: el primer cobro llega el día ${TRIAL_DAYS + 1}, al terminar tu prueba, con el ${PROMO_PCT} % de descuento si te toca (por ejemplo, ${money(promoPrice("entreno"))}), y luego se cobra ${money(ENTRENO.price.mes)} cada mes.`, `Plan anual: el primer cobro llega el día ${TRIAL_DAYS + 1} por el precio del año (por ejemplo, ${money(ENTRENO.price.anual)}) y luego se cobra lo mismo cada año.`, "Te avisamos 2 días antes del primer cobro. Cancelas cuando quieras desde Mi plan: antes del primer cobro no se cobra nada; después conservas el acceso hasta el final del periodo pagado y no se te vuelve a cobrar.", "Guardamos la fecha y la hora en que aceptaste, el plan, los montos, la fecha del primer cobro y el país de tu conexión (nunca la dirección IP completa), como prueba de tu autorización."],
  ] },
  { id: "temporadas", t: "Modo deporte (temporadas)", p: [
    "El Modo deporte es un extra mensual de US$2.99 (dólares) que se suma a tu plan pago. Cambia tu rutina por un programa de 8 semanas de Quema, Running, Raquetas o Cross Training. No tiene fechas oficiales: empieza el día que lo activas y, al terminar las 8 semanas, puedes seguir con un nuevo ciclo sin volver a pagar inscripción. La Temporada 1 (running, raquetas y cross training) se compró con un pago único y sigue disponible para quien la compró.",
    ["Antes de activarlo ves, justo arriba del botón, el monto y que se cobra cada mes. Al tocarlo autorizas el cobro de hoy a tu tarjeta guardada y el mismo cobro cada mes hasta que lo canceles.", "Lo cancelas cuando quieras desde la sección Modo deporte: conservas el modo hasta el final del mes pagado y no se te vuelve a cobrar. Si cancelas tu plan, el Modo deporte termina con él.", "Si un cobro mensual no pasa, lo reintentamos hasta 3 veces en los días siguientes; si no pasa, el Modo deporte se cancela y vuelves a tu rutina normal.", "Puedes cambiar de deporte cuando quieras sin costo extra: tu nuevo ciclo de 8 semanas empieza ese día.", "Quienes ya tenían un plan pago antes del 20 de diciembre de 2026 reciben el Modo deporte sin costo mientras su plan siga activo.", "Para usar el Modo deporte necesitas un plan pago activo. El cuestionario del modo solo acomoda tus días y cambia ejercicios: no es una evaluación médica. Si tienes dolor o una lesión, consulta a un profesional."],
  ] },
  { id: "retos-premium", t: "Retos Premium", p: [
    "Los Retos Premium se compran aparte de tu plan, con un pago único en dólares. Antes de pagar ves el precio, con el descuento de tu nivel si te toca. No se renuevan.",
    ["El reto queda guardado en tu cuenta y puedes repetirlo las veces que quieras mientras Banana Burn siga disponible y conserves tu cuenta.", "Para entrenarlo necesitas un plan activo. Si tu plan termina, el reto sigue siendo tuyo y vuelve a abrirse cuando tengas un plan.", "El derecho de retracto también aplica a esta compra (ver «Reembolsos y derecho de retracto»)."],
  ] },
  { id: "condominios", t: "Si entras con el enlace de tu condominio", p: [
    `Los residentes de un condominio afiliado que entran con su enlace tienen su primer mes gratis con todo incluido: ${CONDO_FREE_DAYS} días desde que activan el beneficio, salvo que el enlace muestre otra fecha.`,
    [`Primero pruebas ${CONDO_TRY_DAYS} días. Para completar el mes gratis dejas tu tarjeta: ese día no se cobra nada.`, "El primer cobro llega al terminar el mes gratis, a precio normal. Te avisamos 2 días antes y puedes cancelar antes desde Mi plan sin pagar nada.", "El beneficio es uno por cuenta y en un solo condominio, para quien no tiene un plan pagado. El condominio no ve tus entrenos, tu peso ni tus comidas."],
  ] },
  { id: "correr", t: "Correr con GPS", p: [
    ["Correr mide tus carreras con el GPS del teléfono. La distancia, el tiempo y el ritmo son aproximados y dependen de la señal y de tu teléfono.", "Corre en lugares seguros, atento al tránsito y a tu entorno. No mires la pantalla mientras cruzas calles.", "La app no es un dispositivo médico ni de seguridad y no avisa a nadie si te pasa algo."],
  ] },
  { id: "reembolsos", t: "Reembolsos y derecho de retracto", p: [
    "Si contrataste a distancia puedes ejercer tu derecho de retracto dentro de los 8 días hábiles siguientes a la compra, conforme a la Ley N.º 7472 de Promoción de la Competencia y Defensa Efectiva del Consumidor, escribiendo a hola@bananaburn.app. Fuera de ese plazo no hacemos reembolsos proporcionales de periodos ya iniciados, salvo cuando la ley lo exija o por un error de cobro de nuestra parte.",
    "Cuando el primer cobro se hace al terminar la prueba gratis, los 8 días hábiles se cuentan desde ese cobro, no desde que guardaste la tarjeta.",
    `Quien paga el mismo día que empieza, sin prueba gratis, desde el 1 de diciembre de 2026, tiene además la garantía de ${GUARANTEE_DAYS} días sobre su primer cobro, que se pide en Mi plan.`,
  ] },
  { id: "invita", t: "Invita y gana", p: [
    `Cualquier persona con cuenta puede invitar con su enlace. Por cada ${REF_GROUP_SIZE} personas nuevas que pagan su primer plan ganas ${REF_BASE_MONTHS} mes gratis, o ${REF_ANNUAL_MONTHS} meses si al menos una de ellas paga un plan anual.`,
    [`Cuenta quien crea una cuenta nueva con tu enlace y hace su primer pago dentro de los ${REF_WINDOW_DAYS} días siguientes. La prueba gratis, la tarjeta guardada, los regalos y los retos no cuentan como pago.`, "No cuentan tu propia cuenta ni los pagos con tu misma tarjeta. Si un pago se reembolsa, deja de contar. Podemos revisar los casos dudosos antes de dar el premio.", `El máximo es de ${REF_MAX_REWARDS_YEAR} premios por persona cada 12 meses. Los premios no se cambian por dinero.`],
  ] },
  { id: "afiliados", t: "Programa de referidos (afiliados)", p: [
    "Algunas personas invitadas por Banana Burn tienen un enlace de referido y ganan una comisión cuando alguien crea su cuenta con ese enlace y paga un plan. Solo Banana Burn invita o asigna referidores y puede retirar el rol; lo ya ganado se paga igual.",
    ["Cuenta quien crea una cuenta nueva desde el enlace dentro de los 60 días siguientes a su visita. Si visitó el enlace de otra persona después, cuenta el último. Las cuentas que ya existían no cuentan.", "La comisión va del 10 % al 40 % de lo que paga cada referido, sin impuestos y sin la comisión del procesador de pagos, según cuántos referidos estén pagando hoy (1 a 10: 10 %; 11 a 20: 20 %; 21 a 30: 30 %; 31 o más: 40 %). El porcentaje aplica a todos sus pagos desde que se alcanza el nivel.", "Con 31 o más referidos pagando, el referidor no paga su propio plan mientras se mantenga en ese nivel. Si baja, el acceso gratis dura hasta el final del mes y se le avisa antes.", "No cuentan la propia cuenta, otras cuentas de la misma persona ni pagos con la misma tarjeta. Las pruebas gratis, las cortesías y los regalos no generan comisión. Si un pago se reembolsa o tiene un contracargo, su comisión se anula o se descuenta del siguiente pago.", "Las comisiones esperan 30 días y se pagan una vez al mes por SINPE Móvil o transferencia, desde $20. Cada referidor declara sus ingresos según las leyes de su país.", "Quien comparte un enlace de referido debe decir que gana una comisión, no puede prometer resultados de peso ni descuentos que no existen, y no puede usar la marca en anuncios pagados sin permiso. Si no cumple, se puede retirar el rol y anular lo ganado con fraude."],
  ] },
  { id: "comunidad", t: "Reglas de la comunidad", p: [
    "La comunidad existe para motivarnos. No se permite:",
    ["Acoso, odio, amenazas, discriminación, contenido sexual o violento.", "Promover dietas extremas, purgas, ayunos peligrosos, esteroides o fármacos para bajar de peso.", "Vender productos, publicar enlaces de spam o hacerte pasar por otra persona.", "Publicar datos o fotos de otras personas sin su permiso."],
    "No toleramos contenido ofensivo ni a quien abusa de otras personas. Puedes reportar cualquier publicación, comentario, perfil o respuesta del Coach Banana, y bloquear a quien quieras. Nuestro equipo revisa los reportes y puede ocultar contenido o suspender cuentas.",
  ] },
  { id: "contenido", t: "Tu contenido y el nuestro", p: [
    "Lo que publicas sigue siendo tuyo; nos das permiso para mostrarlo dentro de la app según la privacidad que elijas. La marca Banana Burn, el diseño, las rutinas, recetas, ilustraciones y el software nos pertenecen y no puedes copiarlos ni revenderlos.",
  ] },
  { id: "responsabilidad", t: "Disponibilidad y responsabilidad", p: [
    "Trabajamos para que la app esté siempre disponible, pero puede haber interrupciones por mantenimiento o fallas de proveedores. En la medida que permita la ley, no somos responsables por lesiones derivadas de ejercicios realizados sin seguir estas indicaciones, ni por daños indirectos. Nada en estos términos limita los derechos que te da la ley de protección al consumidor.",
  ] },
  { id: "ley", t: "Ley aplicable y contacto", p: [
    "Estos términos se rigen por las leyes de la República de Costa Rica, sin perjuicio de los derechos que te dé la ley de protección al consumidor de tu país. Si vives en Estados Unidos, también te protegen las leyes de consumo de tu estado, incluidas las de renovación automática: te mostramos el precio, la frecuencia del cobro y cómo cancelar antes de que pagues, y puedes cancelar en línea desde Mi plan en cualquier momento. Cualquier consulta o reclamo: hola@bananaburn.app o por correo postal a Atlas Solutions CR LLC, 9251 SW 13th St, Miami, FL 33174, Estados Unidos. Si hacemos cambios importantes, te avisaremos antes de que entren en vigor.",
  ] },
];

export default function Page() {
  const S = SECTIONS.map((x) => (x.id === "prueba" ? trialSection() : payNowNow() && PAY_NOW_SECTIONS[x.id] ? PAY_NOW_SECTIONS[x.id] : x));
  return <LegalPage title="Términos y condiciones" updated="1 de enero de 2027" intro="Estas condiciones explican cómo funciona Banana Burn, qué puedes esperar de nosotros y qué esperamos de ti. Están escritas para leerse en cinco minutos." sections={S} />;
}
