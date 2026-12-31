// Pagos web fuera de la app nativa (App Store 3.1.1; Google Play pide lo mismo). Puro y probado: lo usan el middleware, las
// rutas que inician un cobro y las páginas de /app.
//
// El user agent se puede falsear: esto solo ESCONDE los pagos web dentro de la app. Nunca da acceso ni cambia un cobro.
import { nativeAgentFrom } from "./platform-ua";
import type { Entitlements } from "./entitlements";

/** Páginas de venta, de pago web, de instalación o del panel: dentro de la app llevan a Hoy (que muestra Mi plan si no hay acceso). */
const WEB_ONLY = /^\/(?:$|(?:precios|h2u|condominios|c|en|pago|glp1|running|temporadas|anuncio|referidor|admin|app\/instalar|app\/afiliados)(?:\/|$))/;

/** A dónde va una página que no existe dentro de la app; null si se puede abrir. */
export function nativeRedirect(path: string): string | null {
  if (path === "/empezar" || path.startsWith("/empezar/")) return "/entrar?modo=registro";
  return WEB_ONLY.test(path) ? "/app" : null;
}

/**
 * Rutas que SIEMPRE inician un cobro o guardan una tarjeta en la web. Las que además cancelan o quitan la tarjeta
 * (/api/pagos/prueba, /api/modo-deporte) deciden adentro, según la acción: cancelar siempre se puede.
 */
const WEB_PAY_API = /^\/api\/(?:pagos\/stripe(?:\/(?:prueba|tarjeta|compra))?|retos\/comprar|temporadas\/(?:comprar|anual))\/?$/;
export const isWebPayApi = (path: string) => WEB_PAY_API.test(path);

export const NATIVE_PAY_ERROR = "Esta compra no está disponible dentro de la app.";

/** 403 si la petición viene de la app; null en la web. Va dentro de cada ruta que inicia un cobro, además del middleware. */
export function webPayBlocked(req: Request): Response | null {
  if (!nativeAgentFrom(req.headers.get("user-agent"))) return null;
  return Response.json({ ok: false, code: "app_nativa", error: NATIVE_PAY_ERROR }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
}

/**
 * El acceso tal como se muestra dentro de la app: los mismos permisos, sin nada que ofrezca una tarjeta o un cobro web (avisos,
 * banners y ofertas salen de estos campos). Solo para pintar pantallas: los cobros usan el original.
 */
export const forNativeView = (ent: Entitlements): Entitlements => ({ ...ent, charge: null, card: null, cardStep: "none", annualUpsell: false });

/** Textos que hablan de precios, tarjetas o cobros de la web: novedades y anuncios que no salen dentro de la app. */
const PAY_TEXT = /\$\s?\d|prueba con tarjeta|tarjeta (?:lista|guardada)|(?:guardas?|guardaste|deja|sin|con|tu) (?:tu )?tarjeta (?!de )|\bcobr(?:o|os|a|an|amos)\b|50 ?%|\bprecios?\b|\bdescuento|pago único|LinkApp|instala|navegador|\bbeta\b|temporada|modo deporte/i;
export const mentionsWebPay = (...texts: (string | null | undefined)[]) => texts.some((t) => !!t && PAY_TEXT.test(t));
