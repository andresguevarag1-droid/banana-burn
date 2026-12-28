// Recarga la pantalla sola cuando vuelve la conexión, después de un corte a medio cargar (27 dic 2026). Antes de recargar pregunta
// por /api/version: recargar sin señal deja a la persona en la página de error del navegador, que es peor.
const KEY = "bb.recarga-conexion";
/** Una recarga automática cada 2 minutos como máximo: si se corta otra vez, queda el botón y no un ciclo. */
export const MIN_GAP_MS = 120_000;
const EVERY_MS = 3000, MAX_TRIES = 20;

type Deps = { ping?: () => Promise<boolean>; reload?: () => void; store?: Pick<Storage, "getItem" | "setItem">; now?: () => number };
const ping = () => fetch("/api/version", { cache: "no-store" }).then((r) => r.ok, () => false);

/** Empieza a revisar la conexión. Devuelve cómo detenerlo. */
export function reloadWhenBack(d: Deps = {}): () => void {
  const now = d.now ?? Date.now;
  let store = d.store;
  try { store ??= window.sessionStorage; if (now() - Number(store.getItem(KEY) ?? 0) < MIN_GAP_MS) return () => {}; } catch { return () => {}; }
  const s = store;
  let on = true, tries = 0, id: ReturnType<typeof setTimeout> | undefined;
  const check = async () => {
    const ok = await (d.ping ?? ping)();
    if (!on) return;
    if (ok) {
      // Sin poder anotarlo no se recarga: podría repetirse sin fin.
      try { s.setItem(KEY, String(now())); } catch { return; }
      (d.reload ?? (() => window.location.reload()))();
      return;
    }
    if (++tries < MAX_TRIES) id = setTimeout(check, EVERY_MS);
  };
  id = setTimeout(check, 1000);
  return () => { on = false; clearTimeout(id); };
}
