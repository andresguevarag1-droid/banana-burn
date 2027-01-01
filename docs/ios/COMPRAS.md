# Compras de Apple: cómo funcionan y cómo se encienden

Estado: construidas y apagadas. Probadas con RevenueCat y Apple **simulados**. Sin probar con una compra real.

## Cómo funciona

1. La app pregunta al servidor si a esa persona se le puede vender (`/api/pagos/tienda`, `opciones`). Otra vez justo antes de comprar.
2. Apple cobra. Los precios de la pantalla son los que da Apple para su país.
3. La app avisa al servidor (`confirmar`). El servidor le pregunta a RevenueCat y guarda el plan en `subscriptions`.
4. RevenueCat manda un aviso en cada cambio (`/api/pagos/tienda/webhook`). Del aviso solo se usa a quién se refiere.
5. El cron diario de cobros repasa los planes de Apple ya vencidos, por si se perdió un aviso.

Código: `src/lib/revenuecat.ts`, `src/lib/store-products.ts`, `src/lib/native/purchases.ts` y `native-offer.tsx`.

## Para encenderlas (en este orden)

**App Store Connect**
1. Contrato de apps de pago, banco e impuestos activos.
2. Un grupo de suscripciones, "Banana Burn", con Entreno + Nutrición en el nivel 1 y Entreno en el nivel 2. Los identificadores
   no se pueden cambiar ni reutilizar:

   | Identificador | Duración | Precio en EE. UU. |
   | --- | --- | --- |
   | `app.bananaburn.entreno.mes` | 1 mes | $9.99 |
   | `app.bananaburn.entreno.anual` | 1 año | $59.99 |
   | `app.bananaburn.completo.mes` | 1 mes | $14.99 |
   | `app.bananaburn.completo.anual` | 1 año | $89.99 |
3. En los cuatro: oferta de introducción, prueba gratis de 1 semana, en los países de D4.
4. En los dos mensuales: código de oferta personalizado, suscriptores nuevos, 1 mes a $4.99 y $7.49, con la opción de sumarse a la
   oferta de introducción en **Sí**.
5. Periodo de gracia de facturación encendido.

**RevenueCat**
1. Proyecto con la app `app.bananaburn` y la llave de compras de Apple.
2. Los cuatro productos dentro de la oferta actual ("current offering").
3. Restauración: que la compra **se quede con la cuenta original**. Así un mismo Apple ID no abre dos cuentas.
4. Webhook a `https://www.bananaburn.app/api/pagos/tienda/webhook`, con un valor largo e inventado en Authorization.

**Vercel** (si falta una, no se vende nada)

| Variable | Qué es |
| --- | --- |
| `REVENUECAT_IOS_PUBLIC_KEY` | Llave pública de la app (empieza con `appl_`) |
| `REVENUECAT_SECRET_KEY` | Llave secreta |
| `REVENUECAT_WEBHOOK_AUTH` | El mismo valor del webhook |
| `APPLE_APP_ID` | Número de la app en App Store Connect |
| `APPLE_OFFER_CODE_ENTRENO`, `APPLE_OFFER_CODE_COMPLETO` | Los dos códigos, solo letras y números |

Una llave `test_` (tienda de prueba de RevenueCat) funciona en un preview y nunca en producción.

## Por comprobar con compras de prueba reales

La documentación de RevenueCat no abre desde este entorno. Los nombres de los campos salen de su paquete oficial y de ejemplos
públicos, así que hay que confirmarlos con una respuesta real:
- [ ] Los campos de `GET /v1/subscribers/{id}`, incluidas las compras de sandbox.
- [ ] El encabezado Authorization del aviso llega tal como se escribió.
- [ ] La secuencia 7 días gratis, primer mes al 50 % y precio normal, en ese orden.
- [ ] El canje vuelve a la app y el plan se activa solo.
- [ ] Compra, renovación, cancelación, vencimiento, reembolso, pago fallido con y sin gracia, y cambio de plan.
- [ ] Restaurar en otro teléfono, y dos cuentas con el mismo Apple ID.
- [ ] Cerrar la app a mitad de compra y quedarse sin internet al confirmar.
