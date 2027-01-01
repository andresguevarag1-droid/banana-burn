// El español de siempre, sin diccionario (#295): para funciones puras que reciben `t` y que el diccionario en inglés también
// importa (trial.ts, copy.ts). Importar ./t desde ahí haría un ciclo.
import type { T } from "./t";

export const ES: T = (es, vars) => (vars ? es.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : es);
