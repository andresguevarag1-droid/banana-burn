// Dibujos del entreno de hoy guardados en memoria al empezar: si se va la señal en el gimnasio, el ejercicio que sigue muestra
// su movimiento y no el mono de respaldo. Solo se usan cuando la imagen normal falla (exercise-motion.tsx).
import { getImageProps } from "next/image";

const kept = new Map<string, string>();
/** Copia en memoria de la hoja, o undefined si no se alcanzó a guardar. */
export const keptSheet = (url: string) => kept.get(url);

const small = (src: string) => getImageProps({ src, alt: "", width: 384, height: 384 }).props.src;

/** De una en una y en orden, para no competir con lo que se ve. Se detiene en la primera falla de red: se llama otra vez al volver la señal. */
export async function keepSheets(urls: string[], alive: () => boolean = () => true): Promise<void> {
  for (const url of new Set(urls)) {
    if (!alive()) return;
    if (kept.has(url)) continue;
    try {
      const r = await fetch(small(url));
      if (r.ok) kept.set(url, URL.createObjectURL(await r.blob()));
    } catch { return; }
  }
}
