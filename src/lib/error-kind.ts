// Qué tipo de falla vio la persona, para darle el mensaje y la salida correctos. Sin depender del navegador.

export type ErrorKind = "stale" | "offline" | "generic";

/**
 * Señales de que el navegador quedó con una versión vieja después de un deploy: piezas de JavaScript
 * que ya no existen en el servidor o acciones de servidor que cambiaron de id.
 */
const STALE = /ChunkLoadError|Loading chunk [\w-]+ failed|Loading CSS chunk|dynamically imported module|Failed to find Server Action|Server Action .* was not found|This request might be from an older or newer deployment/i;

/**
 * La conexión se cortó mientras cargaba la pantalla. "network error" (así, en minúsculas) es lo que dice Chrome cuando se corta a
 * medio cargar: el 26 dic tumbó la pantalla de pago de una persona y se mostraba como error genérico (27 dic 2026).
 */
const NETWORK = /Failed to fetch|NetworkError|network error|Load failed|network connection was lost|Error in input stream/i;
export const isNetworkCut = (e: { name?: string; message?: string } | null | undefined) => {
  const text = `${e?.name ?? ""} ${e?.message ?? ""}`;
  return !STALE.test(text) && NETWORK.test(text);
};

export function errorKind(e: { name?: string; message?: string } | null | undefined, online = true): ErrorKind {
  const text = `${e?.name ?? ""} ${e?.message ?? ""}`;
  if (STALE.test(text)) return "stale";
  if (!online) return "offline";
  if (NETWORK.test(text)) return "offline";
  return "generic";
}

export const ERROR_COPY: Record<ErrorKind, { title: string; body: string; action: string }> = {
  stale: { title: "Hay una versión nueva de Banana Burn.", body: "Actualizamos la app mientras la usabas. Recarga para seguir con la versión nueva. Tus datos están a salvo.", action: "Actualizar ahora" },
  offline: { title: "Estás sin conexión.", body: "No pudimos cargar esta pantalla porque no hay señal. Tus datos están a salvo. Prueba de nuevo cuando vuelva la conexión.", action: "Intentar de nuevo" },
  generic: { title: "No pudimos cargar esta pantalla.", body: "Puede ser la conexión o un tropiezo de nuestro lado. Tus datos están a salvo. Prueba otra vez en un momento.", action: "Intentar de nuevo" },
};
