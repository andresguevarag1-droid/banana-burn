// #363: prueba social honesta (puro, probado en prueba-social.test.ts). Solo números reales del sistema y solo cuando ya
// dicen algo: con pocos entrenos, mejor no mostrar nada. Se redondea hacia abajo ("más de 120"), nunca hacia arriba.
export const PROOF_MIN_WORKOUTS = 50;

/** El número que se muestra ("Más de {n} entrenos..."), o null si todavía no conviene mostrarlo. */
export function proofCount(workouts: number | null | undefined): number | null {
  if (typeof workouts !== "number" || !Number.isFinite(workouts) || workouts < PROOF_MIN_WORKOUTS) return null;
  const step = workouts >= 1000 ? 100 : 10;
  return Math.floor(workouts / step) * step;
}

export const PROOF_TEXT = "Más de {n} entrenos completados esta semana en Banana Burn";
