# Compras de Google Play: cómo funcionan y cómo se encienden

Estado: construidas y apagadas. Probadas con RevenueCat y Google Play **simulados**. Sin probar con una compra real.

Es el mismo camino de las compras de Apple (`docs/ios/COMPRAS.md`): misma pantalla, misma ruta (`/api/pagos/tienda`), mismo
aviso de RevenueCat y misma tabla. Un plan comprado en Android abre también en la web y en el iPhone.

## Qué cambia frente a Apple

- **El primer mes al 50 % va dentro de la oferta**, sin códigos. La persona ve el monto exacto en su moneda.
- **La app elige la oferta.** Google Play puede devolver el 50 % a alguien que ya lo usó en la web; a esa persona se le muestra y
  se le cobra la oferta sin 50 %.
- **Pausa.** Google Play deja pausar un plan. En pausa no hay acceso y no se vende otro, porque al reanudar serían dos cobros.
- **Cambiar de plan** (por ejemplo, sumar Nutrición) todavía no se hace con un toque: se cancela y, al terminar el periodo, se
  compra el otro.

## Para encenderlas (en este orden)

**Supabase:** correr `0092_planes_de_google.sql`. Sin ella, una compra de Google Play no se puede guardar.

**Google Play Console**
1. Perfil de pagos con la cuenta bancaria de la empresa.
2. Subir una versión firmada a una prueba interna. Sin eso no deja probar compras.
3. Monetizar, Suscripciones: cuatro suscripciones, cada una con **un solo** plan básico que se renueva solo.

   | Suscripción | Plan básico | Precio en EE. UU. |
   | --- | --- | --- |
   | `app.bananaburn.entreno.mes` | `mes`, mensual | $9.99 |
   | `app.bananaburn.entreno.anual` | `anual`, anual | $59.99 |
   | `app.bananaburn.completo.mes` | `mes`, mensual | $14.99 |
   | `app.bananaburn.completo.anual` | `anual`, anual | $89.99 |
4. En las cuatro: oferta `prueba`, para clientes nuevos que **nunca tuvieron ninguna suscripción de la app**, con una sola fase:
   prueba gratis de 7 días.
5. En las dos mensuales, además: oferta `prueba-y-mitad`, para el mismo público, con dos fases: prueba gratis de 7 días y
   después 1 mes a $4.99 o $7.49.
6. Países de D4. Ajustes de suscripciones: **quitar la opción de pausar**.

**RevenueCat**
1. En el mismo proyecto, agregar la app de Android `app.bananaburn` con su cuenta de servicio de Google.
2. Los cuatro productos dentro de la oferta actual, en los mismos paquetes que los de Apple.
3. Avisos en tiempo real de Google conectados. El webhook es el mismo del iPhone.

**Vercel:** `REVENUECAT_ANDROID_PUBLIC_KEY` (empieza con `goog_`), `REVENUECAT_SECRET_KEY` y `REVENUECAT_WEBHOOK_AUTH`. Si falta
una, Android no vende nada.

## Por comprobar con compras de prueba reales

- [ ] Cómo llega el identificador en `GET /v1/subscribers/{id}`: se acepta con y sin el plan básico (`suscripcion:plan`).
- [ ] El campo `auto_resume_date` de un plan en pausa.
- [ ] La secuencia 7 días gratis, primer mes al 50 % y precio normal.
- [ ] Alguien que ya pagó en la web no ve el 50 %.
- [ ] Compra, renovación, cancelación, vencimiento, reembolso, pago pendiente y pago rechazado.
- [ ] Restaurar en otro teléfono, y dos cuentas con la misma cuenta de Google.
