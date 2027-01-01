// Nombres del catálogo de alimentos en inglés (#295). El catálogo y lo guardado en la base quedan en español; aquí solo se
// traduce lo que se muestra. El diccionario (./en/food-names.ts) lo manda el servidor con `foodDict`, solo a quien usa inglés.
// Seguro para cliente y servidor: funciones puras.
import type { Food } from "@/lib/foods";
import type { RecipeIng } from "@/lib/user-recipes";
import type { T } from "./t";

export type FoodDict = Readonly<{ names: Readonly<Record<string, string>>; portions: Readonly<Record<string, string>> }>;

/** Nombre de una comida guardada: "Pechuga de pollo, 150 g" o "Papas medianas (McDonald's)". Lo que escribió la persona sale tal cual. */
export function foodLabel(name: string, dict: FoodDict | undefined, t?: T): string {
  if (!dict) return name;
  const [, base, grams = ""] = /^(.*?)(, [\d.,]+ g)?$/.exec(name) ?? [name, name];
  const own = dict.names[base];
  if (own) return own + grams;
  const c = /^(.*) (\([^()]+\))$/.exec(base);
  if (c && dict.names[c[1]]) return `${dict.names[c[1]]} ${c[2]}${grams}`;
  return (t ? t(base) : base) + grams;
}

export const portionLabel = (p: string, dict: FoodDict | undefined) => dict?.portions[p] ?? p;

/** El alimento en inglés. Su nombre en español queda como otro nombre: "pollo" y "chicken" lo encuentran. */
export function localFood<F extends Food>(f: F, dict: FoodDict | undefined): F {
  if (!dict) return f;
  return { ...f, n: dict.names[f.n] ?? f.n, p: portionLabel(f.p, dict), al: f.al ? `${f.n} ${f.al}` : f.n };
}

/** Ingrediente de un plato o receta, como se muestra. */
export const localIng = (i: RecipeIng, dict: FoodDict | undefined): RecipeIng => (dict ? { ...i, name: foodLabel(i.name, dict), portion: portionLabel(i.portion, dict) } : i);
