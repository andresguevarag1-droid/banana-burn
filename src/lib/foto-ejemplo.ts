// Ejemplo de "Foto de tu comida" para la portada, el registro y la invitación a Entreno + Nutrición (29 dic 2026).
// No son números inventados: es lo que devolvió la app en producción con esta misma foto (public/landing/foto-comida-pinto.webp).

export const EJEMPLO_FOTO = "/landing/foto-comida-pinto.webp";

export type EjemploFila = { n: string; g: number; kcal: number; protein: number; carbs: number; fat: number };
export const EJEMPLO_FILAS: EjemploFila[] = [
  { n: "Gallo pinto", g: 180, kcal: 260, protein: 8, carbs: 43, fat: 6 },
  { n: "Plátano maduro frito", g: 100, kcal: 236, protein: 1.6, carbs: 38, fat: 9 },
  { n: "Huevo frito", g: 50, kcal: 98, protein: 6.8, carbs: 0.4, fat: 7.4 },
  { n: "Natilla", g: 40, kcal: 80, protein: 1.3, carbs: 2.7, fat: 6.7 },
  { n: "Ensalada", g: 80, kcal: 13, protein: 0.7, carbs: 2.6, fat: 0.2 },
];

/** Respuestas a "¿Cuánto aceite se usó?": suman aceite extra, igual que en la app. */
export const EJEMPLO_ACEITE = [
  { t: "1 cucharadita", kcal: 0, fat: 0 },
  { t: "1 cucharada", kcal: 70, fat: 8 },
  { t: "2 cucharadas", kcal: 140, fat: 16 },
] as const;

export function ejemploTotal(aceite: number) {
  const base = EJEMPLO_FILAS.reduce((a, f) => ({ kcal: a.kcal + f.kcal, protein: a.protein + f.protein, carbs: a.carbs + f.carbs, fat: a.fat + f.fat }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
  const o = EJEMPLO_ACEITE[aceite] ?? EJEMPLO_ACEITE[0];
  return { kcal: Math.round(base.kcal + o.kcal), protein: Math.round(base.protein), carbs: Math.round(base.carbs), fat: Math.round(base.fat + o.fat) };
}
