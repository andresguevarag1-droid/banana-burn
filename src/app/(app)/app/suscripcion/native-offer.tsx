"use client";
// Compra del plan dentro de la app nativa. Aquí van las compras de la tienda (RevenueCat); mientras no estén conectadas, se dice
// tal cual. Nunca un precio ni un enlace de la web.
export function NativeOffer() {
  return (
    <section className="card p-5 text-center sm:p-6" aria-labelledby="oferta-app">
      <h2 id="oferta-app" className="text-lg font-extrabold text-ink">Las compras en la app todavía no están disponibles</h2>
      <p className="mt-1 text-sm text-muted text-pretty">Si ya tienes un plan, entra con el mismo correo y aquí lo verás activo. ¿Necesitas ayuda? Escríbenos a <a href="mailto:hola@bananaburn.app" className="font-semibold text-ink underline underline-offset-2">hola@bananaburn.app</a>.</p>
    </section>
  );
}
