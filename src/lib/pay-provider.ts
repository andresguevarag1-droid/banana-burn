// Procesador de cada fila guardada (suscripciones, tarjetas, llaves de cobro). Puro: lo usan servidor y pruebas.
// Desde el 16 dic 2026 TODO pago y toda tarjeta nueva van por Stripe, en todos los países. "onvo" y "tilopay" quedan solo para
// leer filas viejas y cerrar lo que ya existía con ellos (renovar, cancelar o devolver); nada nuevo empieza ahí.
export type PayProvider = "onvo" | "tilopay" | "stripe";

/** Procesador de una fila. Sin dato: "onvo", el valor por defecto de la base. */
export const providerOfRow = (r: { provider?: string | null } | null | undefined): PayProvider =>
  r?.provider === "stripe" ? "stripe" : r?.provider === "tilopay" ? "tilopay" : "onvo";
