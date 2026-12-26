/** 26 dic 2026: la primera pantalla de /empezar es un solo toque. El rango pone sus años primero en la fecha de nacimiento. */
export const AGE_BANDS = [[18, 29], [30, 39], [40, 49], [50, 90]] as const;
export const parseBand = (v: unknown): number | null => AGE_BANDS.find(([lo]) => String(lo) === v)?.[0] ?? null;
/** Años para elegir: primero los de su rango y después el resto, por si tocó otro sin querer. */
export function birthYears(band: number | null, thisYear: number): number[] {
  const all = Array.from({ length: 73 }, (_, i) => thisYear - 18 - i);
  const b = AGE_BANDS.find(([lo]) => lo === band);
  if (!b) return all;
  const mine = (y: number) => y <= thisYear - b[0] && y >= thisYear - b[1] - 1;
  return [...all.filter(mine), ...all.filter((y) => !mine(y))];
}
