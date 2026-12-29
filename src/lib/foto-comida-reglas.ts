// Números y mensajes de "Foto de tu comida". Aparte del catálogo de alimentos para que security/limits.ts no lo cargue.
/** Fotos por persona al día (regla "comida:foto" de security/limits.ts). */
export const FOTO_PER_DAY = 5;
export const FOTO_MAX_ITEMS = 12;
/** Preguntas sobre lo que la foto no muestra (además de cuánto se comió). Más de 3 cansa. */
export const FOTO_MAX_QUESTIONS = 3;
/** La foto llega ya reducida desde el teléfono (lado mayor de FOTO_SIDE px): esto solo frena archivos raros. */
export const FOTO_MAX_BYTES = 3_000_000;
export const FOTO_SIDE = 1280;

export const FOTO_NO_FOOD = "No vimos comida en esa foto. Prueba con más luz y con el plato completo desde arriba.";
export const FOTO_FAILED = "No pudimos leer tu foto. Intenta de nuevo o busca tu comida.";
export const FOTO_LIMIT = `Ya usaste tus ${FOTO_PER_DAY} fotos del día. Puedes seguir registrando con el buscador.`;
