// "Arma tu plato" en /empezar (30 dic 2026): la persona toca lo que comió y ve sus calorías antes de crear su cuenta. Se suma en
// el teléfono con esta lista fija, así que no gasta nada por uso. Los valores son los de la base de alimentos (foods.ts):
// arma-plato.test.ts revisa que sigan iguales. Va aparte para no cargar la base completa en el registro.
export type PlatoItem = { id: string; n: string; p: string; k: number; pr: number; c: number; f: number };
export const PLATO_ITEMS: PlatoItem[] = [
  { id: "pinto", n: "Gallo pinto", p: "1 taza", k: 300, pr: 11, c: 48, f: 7 },
  { id: "huevos", n: "Huevos", p: "2 unid.", k: 144, pr: 12, c: 1, f: 10 },
  { id: "casado", n: "Casado con pollo", p: "1 plato", k: 700, pr: 58, c: 75, f: 16 },
  { id: "arroz", n: "Arroz", p: "1 taza", k: 205, pr: 4, c: 45, f: 0 },
  { id: "frijoles", n: "Frijoles negros", p: "1 taza", k: 227, pr: 15, c: 41, f: 1 },
  { id: "pollo", n: "Pechuga de pollo", p: "150 g", k: 248, pr: 46, c: 0, f: 5 },
  { id: "res", n: "Bistec de res", p: "150 g", k: 270, pr: 38, c: 0, f: 12 },
  { id: "platano", n: "Plátano maduro horneado", p: "½ unid.", k: 120, pr: 1, c: 30, f: 0 },
  { id: "tortilla", n: "Tortillas de maíz", p: "2 unid.", k: 120, pr: 3, c: 24, f: 1 },
  { id: "ensalada", n: "Ensalada o vegetales", p: "1 plato", k: 50, pr: 2, c: 10, f: 0 },
  { id: "empanada", n: "Empanada de carne", p: "1 unid.", k: 290, pr: 10, c: 30, f: 14 },
  { id: "papas", n: "Papas fritas", p: "Mediana", k: 360, pr: 4, c: 45, f: 18 },
  { id: "cafe", n: "Café con leche y azúcar", p: "1 taza", k: 120, pr: 4, c: 18, f: 4 },
  { id: "gaseosa", n: "Gaseosa", p: "1 lata", k: 140, pr: 0, c: 39, f: 0 },
];

export function platoTotal(ids: readonly string[]) {
  return PLATO_ITEMS.filter((x) => ids.includes(x.id)).reduce((a, x) => ({ kcal: a.kcal + x.k, protein: a.protein + x.pr, carbs: a.carbs + x.c, fat: a.fat + x.f }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
}

// Queda solo en este teléfono, un día, para mencionarlo en el paso de la tarjeta.
const KEY = "bb_plato", DAY_MS = 864e5;
export function guardarPlato(ids: string[], now = Date.now()) { try { localStorage.setItem(KEY, JSON.stringify({ ids, at: now })); } catch { /* sin almacenamiento */ } }
export function leerPlato(now = Date.now()): string[] {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? "null") as { ids?: unknown; at?: unknown } | null;
    if (!j || typeof j.at !== "number" || now - j.at > DAY_MS || !Array.isArray(j.ids)) return [];
    const ids = j.ids; return PLATO_ITEMS.filter((x) => ids.includes(x.id)).map((x) => x.id);
  } catch { return []; }
}
