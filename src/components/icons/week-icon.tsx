// Ícono de un día de la semana del plan (la plantilla del motor guarda un nombre: "barbell", "gorilla", "palm"…). Versión
// liviana de BrandIcon solo con estos 8 íconos: BrandIcon trae ~45 íconos y los niveles, y en el cuestionario de /empezar eso
// eran ~45 KB de más. Si el motor agrega un ícono nuevo, sale la banana hasta agregarlo aquí.
import type { SVGProps } from "react";
import { Barbell, Lightning, Plant, Target, TreePalm } from "@phosphor-icons/react/dist/ssr";
import { Banana, BananaBunch, BananaFlame, Gorilla } from "./brand";

const BRAND = { gorilla: Gorilla, bunch: BananaBunch, streak: BananaFlame } as const;
const UTIL = { barbell: Barbell, target: Target, bolt: Lightning, palm: TreePalm, plant: Plant } as const;

export function WeekIcon({ name, ...rest }: Omit<SVGProps<SVGSVGElement>, "children" | "ref"> & { name: string }) {
  if (name in UTIL) { const C = UTIL[name as keyof typeof UTIL]; return <C weight="duotone" {...(rest as object)} />; }
  const B = BRAND[name as keyof typeof BRAND] ?? Banana;
  return <B weight="duotone" {...rest} />;
}
