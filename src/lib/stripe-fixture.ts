// Pruebas: lo que responde chargeSavedCard (stripe.ts) al cobrar la tarjeta guardada.
import type { ChargeOutcome } from "./stripe";

/** Aprobado por el monto que pidió el servidor. */
export const approved = async (i: { amountMinor: number; order: string }): Promise<ChargeOutcome> => ({ state: "approved", amountMinor: i.amountMinor, currency: "USD", paymentIntentId: `pi_${i.order}`, card: null });
export const DECLINED: ChargeOutcome = { state: "declined", code: "insufficient_funds", description: "Fondos insuficientes", paymentIntentId: "pi_no" };
/** Se cortó la respuesta: no se sabe si cobró. */
export const NO_ANSWER: ChargeOutcome = { state: "unknown", error: "red" };
/** El mismo cobro visto al consultarlo en Stripe (findIntentByOrder). */
export const paidIntent = (amount: number, order = "bbf-x") => ({ id: "pi_1", status: "succeeded", amount, amount_received: amount, currency: "usd", customer: "cus_1", metadata: { order }, payment_method: null }) as never;
