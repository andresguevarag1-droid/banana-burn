// Tamaño de letra del iPhone (Ajustes, Pantalla y brillo, Tamaño del texto), en la app y en Safari. Android lo aplica solo.
// Agranda solo el texto (text-size-adjust), no los íconos ni los espacios. Rige dentro de la app y al entrar, no en la portada.

const NORMAL = 17; // tamaño de "body" en iOS con el ajuste de fábrica
const MAX = 1.3; // más grande, los botones y el menú de abajo dejan de caber en un iPhone pequeño

/** Porcentaje de letra para el tamaño que dice el sistema: nunca más chica que la de siempre. */
export const letterPct = (systemPx: number) => (systemPx > NORMAL ? Math.round(Math.min(MAX, systemPx / NORMAL) * 100) : 100);

export const letterPath = (path: string) => /^\/(app|entrar|bienvenida)(\/|$)/.test(path);

/** Lee el tamaño del sistema y lo aplica a <html>. */
export function applyLetterSize(path: string) {
  const html = document.documentElement;
  let pct = 100;
  if (letterPath(path) && navigator.maxTouchPoints > 0 && CSS.supports("font", "-apple-system-body")) {
    const probe = document.createElement("span");
    probe.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden;-webkit-text-size-adjust:none";
    html.appendChild(probe);
    pct = letterPct(parseFloat(getComputedStyle(probe).fontSize));
    probe.remove();
  }
  html.style.setProperty("-webkit-text-size-adjust", pct > 100 ? `${pct}%` : "100%");
  html.toggleAttribute("data-letra", pct > 100);
}
