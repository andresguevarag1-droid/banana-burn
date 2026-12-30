// Tarjeta obligatoria en el registro (#269, decisión del dueño del 6 nov 2026). Desde CARD_REQUIRED_FROM, la medianoche del
// 23 de noviembre de 2026 en Costa Rica (antes 1 de enero de 2027 y luego 23 de noviembre de 2026; el dueño la adelantó el 10 y el 16 nov 2026), cada cuenta nueva deja su tarjeta para empezar: 7 días gratis con todo incluido y el día 8
// se cobra el plan elegido, con el primer mes al 50 %. Los condominios también la piden (el cobro llega al fin de su mes gratis).
// Las cuentas creadas antes conservan sus reglas: beta, prueba sin tarjeta y condominios ya vinculados.
//   - cardRequiredFor(createdAt): reglas de una cuenta (acceso, bienvenida, condominios). La base repite la regla en
//     public._trial_live() (0067).
//   - cardRequiredNow(now): textos de las pantallas públicas. Nunca guardes estos textos en constantes de módulo: se calculan
//     en cada render, y las páginas públicas se regeneran cada hora (revalidate = 3600).
// Solo demo: ?tarjeta=obligatoria lo activa para revisarlo (cardRequiredDemo).

import { HERO_VARIANT_KEYS, variantPath } from "./landing-variants";

/** Medianoche de Costa Rica (UTC-6) del lunes 23 de noviembre de 2026 (antes 1 dic; adelantada el 16 nov 2026). Misma fecha que public._card_required_from() (0073). */
export const CARD_REQUIRED_FROM = "2026-11-23T06:00:00.000Z";

const at = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

/** ¿La cuenta se creó desde CARD_REQUIRED_FROM? Sin fecha de alta: no (reglas de antes). */
export const cardRequiredFor = (createdAt: string | null | undefined, from = CARD_REQUIRED_FROM) => at(createdAt) >= Date.parse(from);

/** ¿Una cuenta que se crea ahora necesita tarjeta? Para los textos públicos ("sin tarjeta" o no). */
export const cardRequiredNow = (now = new Date(), from = CARD_REQUIRED_FROM) => now.getTime() >= Date.parse(from);

/**
 * Páginas públicas en caché (ISR, 1 h) con textos que cambian ese día. El cron de cobros de las 00:20 de Costa Rica las
 * regenera el día del cambio (cardSwitchDay), para que nadie vea "sin tarjeta" una hora más.
 */
export const CARD_COPY_PATHS = ["/", ...HERO_VARIANT_KEYS.map(variantPath), "/precios", "/glp1", "/running", "/temporadas", "/terminos", "/llms.txt", "/en", "/en/pricing"] as const;

/** ¿Es el primer día de la tarjeta obligatoria? (las 24 h desde CARD_REQUIRED_FROM). */
export const cardSwitchDay = (now = new Date(), from = CARD_REQUIRED_FROM) => now.getTime() >= Date.parse(from) && now.getTime() < Date.parse(from) + 864e5;

/** Solo demo: ?tarjeta=obligatoria muestra las pantallas como desde CARD_REQUIRED_FROM. */
export const cardRequiredDemo = (demo: boolean, param: string | string[] | null | undefined) => demo && param === "obligatoria";

// ───────────── Pago desde el primer día (decisión del dueño del 29 nov 2026) ─────────────
// Desde PAY_NOW_FROM, la medianoche del 1 de diciembre de 2026 en Costa Rica, una cuenta nueva ya no tiene 7 días gratis: al
// dejar su tarjeta se cobra en ese momento su primer mes con 50 % (o el anual), con garantía de 7 días (refund-guarantee.ts).
// Las cuentas creadas antes conservan su prueba. La base no cambia: el cobro inmediato (kind "inmediato") no da prueba
// (_trial_live, 0076) y el acceso llega con la suscripción pagada.

/** Medianoche de Costa Rica (UTC-6) del martes 1 de diciembre de 2026. */
export const PAY_NOW_FROM = "2026-12-01T06:00:00.000Z";

/** ¿La cuenta se creó desde PAY_NOW_FROM? (sin prueba gratis: paga al empezar, con garantía de 7 días). */
/**
 * ¿Esta cuenta paga desde el día 1 (sin prueba)? Las cuentas creadas desde PAY_NOW_FROM y, desde ese mismo momento, TODAS
 * (#357, 30 nov 2026): ninguna cuenta tiene una prueba en curso (nunca se guardó una tarjeta de prueba y las pruebas sin
 * tarjeta terminaron antes), así que desde el 1 dic nadie ve ni recibe "7 días gratis".
 */
export const payNowFor = (createdAt: string | null | undefined, from = PAY_NOW_FROM, now = new Date()) => now.getTime() >= Date.parse(from) || at(createdAt) >= Date.parse(from);

/**
 * 30 dic 2026 (decisión del dueño): vuelven los 7 días gratis con la tarjeta guardada en Stripe. De 51 personas que llegaron a
 * pagar hoy, 4 tocaron la tarjeta. Las cuentas que nunca tuvieron un plan empiezan con $0 (socio "web" en socios.ts) y el
 * primer cobro llega el día 8. Quien ya usó su prueba o ya tuvo un plan sigue pagando al empezar (payNowFor no cambia).
 */
export const WEB_TRIAL_FROM = "2026-12-30T06:00:00.000Z";
export const webTrialNow = (now = new Date(), from = WEB_TRIAL_FROM) => now.getTime() >= Date.parse(from);

/** ¿Una cuenta que se crea ahora paga desde el primer día? Para los textos públicos. Solo del 1 al 29 dic 2026. */
export const payNowNow = (now = new Date(), from = PAY_NOW_FROM, until = WEB_TRIAL_FROM) => now.getTime() >= Date.parse(from) && now.getTime() < Date.parse(until);

/** Solo demo: ?tarjeta=pago muestra las pantallas como desde PAY_NOW_FROM. */
export const payNowDemo = (demo: boolean, param: string | string[] | null | undefined) => demo && param === "pago";
