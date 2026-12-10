// Qué procesador cobra a cada persona. Pura y testeada (sin "server-only": la usan servidor y pruebas).
//   - Con Stripe encendido (0081, STRIPE_ENABLED) cobra Stripe a todos los países, Costa Rica incluida.
//   - Sin Stripe: Costa Rica y país desconocido, ONVO Pay (como siempre); otro país, Tilopay (TILOPAY_ENABLED=1) o, si no, ONVO.
//   - Override: en la pantalla de Stripe ya no se ofrece cambiar de procesador. El override sigue valiendo para las
//     renovaciones y los cobros que ya existen con ONVO o Tilopay, y para temporadas (notStripe).
// El país sale de la IP (cabecera x-vercel-ip-country) y, si no llega, del país elegido en la bienvenida.

export type PayProvider = "onvo" | "tilopay" | "stripe";

export const isPayProvider = (x: unknown): x is PayProvider => x === "onvo" || x === "tilopay" || x === "stripe";

/** País ISO de 2 letras en mayúsculas, o null. Ignora valores raros (cabeceras falsas, "XX", "T1" de Tor). */
export function normCountry(x: unknown): string | null {
  if (typeof x !== "string") return null;
  const c = x.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== "XX" ? c : null;
}

export function providerFor(i: { country?: string | null; profileCountry?: string | null; override?: unknown; tilopayReady: boolean; stripeReady?: boolean }): PayProvider {
  if (!i.tilopayReady && !i.stripeReady) return "onvo";
  if (isPayProvider(i.override) && (i.override !== "stripe" || i.stripeReady) && (i.override !== "tilopay" || i.tilopayReady)) return i.override;
  // Stripe predeterminado para todos los países (cuando está encendido para esta persona).
  if (i.stripeReady) return "stripe";
  const c = normCountry(i.country) ?? normCountry(i.profileCountry);
  // Sin país conocido: ONVO, que es lo que funciona hoy.
  if (!c || c === "CR") return "onvo";
  return i.tilopayReady ? "tilopay" : "onvo";
}

/** Temporadas y compras sueltas todavía no van por Stripe: Stripe cae en Tilopay (o ONVO). */
export const notStripe = (p: PayProvider): "onvo" | "tilopay" => (p === "stripe" ? "tilopay" : p);
