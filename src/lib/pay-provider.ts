// Todo se cobra con Stripe, en todos los países.
export type PayProvider = "stripe";

/** Nombre del procesador de una fila para el panel. Las filas de antes de Stripe (16 dic 2026) quedan como historial. */
export const processorLabel = (p: string | null | undefined) => (p === "stripe" ? "Stripe" : "Procesador anterior");
