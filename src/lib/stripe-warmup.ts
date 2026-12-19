// Calienta Stripe antes de que haga falta (19 dic 2026). El formulario de la tarjeta tardaba 6 a 10 s en aparecer
// porque todo empezaba recién al llegar a la pantalla de pago: abrir conexión con Stripe, bajar stripe.js (~100 KB) y
// después montar el formulario. Con esto el navegador abre las conexiones y baja stripe.js mientras la persona crea su
// cuenta, y loadStripe() encuentra el script ya cargado (lo busca por su src y no lo baja dos veces).
import { preconnect, preinit } from "react-dom";

/** El mismo archivo que pide @stripe/stripe-js 10.x (tren "endive"). Si se actualiza la librería, el test avisa. */
export const STRIPE_JS_SRC = "https://js.stripe.com/endive/stripe.js";

/** Se llama al renderizar (servidor o cliente): React pone los <link rel="preconnect"> y el <script async> en el <head>. */
export function warmStripe() {
  preconnect("https://js.stripe.com", { crossOrigin: "anonymous" });
  preconnect("https://api.stripe.com", { crossOrigin: "anonymous" });
  preinit(STRIPE_JS_SRC, { as: "script" });
}
