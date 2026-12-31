import "server-only";
import { errCode, logError } from "./log";
import { countStripeIntents, probeSetupIntent } from "./stripe";
import { safeCode } from "./pago-fallo";

// ¿Es la pasarela? (31 dic 2026). El resumen de cada hora le pregunta a Stripe cuántos intentos de guardar tarjeta y de pago llegaron
// en 24 h, cuántos pasaron y por qué fallaron los demás. Cada 6 horas prueba además que podemos crear un intento: lo crea sin
// persona ni tarjeta y lo cancela, así que nunca cobra. Solo totales y códigos de Stripe, sin datos de nadie.
export type Pasarela = {
  responde: boolean; ms: number;
  /** null: esta hora no tocaba probar. */ crea: boolean | null;
  guardar: { intentos: number; pasaron: number }; pagar: { intentos: number; pasaron: number };
  motivos: [string, number][];
};
export const PROBE_EVERY_H = 6;

export async function revisarPasarela(now: Date, deps = { countStripeIntents, probeSetupIntent }): Promise<Pasarela> {
  const t0 = Date.now(), since = Math.floor(now.getTime() / 1000) - 86_400;
  const out: Pasarela = { responde: false, ms: 0, crea: null, guardar: { intentos: 0, pasaron: 0 }, pagar: { intentos: 0, pasaron: 0 }, motivos: [] };
  try {
    const [setup, pay] = await Promise.all([deps.countStripeIntents("setup_intents", since), deps.countStripeIntents("payment_intents", since)]);
    out.responde = true;
    out.guardar = { intentos: setup.total, pasaron: setup.ok };
    out.pagar = { intentos: pay.total, pasaron: pay.ok };
    const why = new Map<string, number>();
    for (const c of [...setup.errors, ...pay.errors]) { const k = safeCode(c) ?? "otro"; why.set(k, (why.get(k) ?? 0) + 1); }
    out.motivos = [...why].sort((a, b) => b[1] - a[1]).slice(0, 6);
  } catch (e) { logError("pasarela", "consulta_failed", { kind: errCode(e) }); }
  out.ms = Date.now() - t0;
  if (now.getUTCHours() % PROBE_EVERY_H === 0) {
    try { out.crea = await deps.probeSetupIntent(); } catch (e) { out.crea = false; logError("pasarela", "crear_failed", { kind: errCode(e) }); }
  }
  return out;
}
