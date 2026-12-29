// La foto tomada desde Hoy espera aquí mientras se abre Comida. Vive solo en la memoria de la pestaña: no se guarda.
let pending: File | null = null;
export const dejarFoto = (f: File) => { pending = f; };
export const recogerFoto = (): File | null => { const f = pending; pending = null; return f; };
/** Abre Comida lista para la foto. */
export const FOTO_HREF = "/app/nutricion?foto=1";
