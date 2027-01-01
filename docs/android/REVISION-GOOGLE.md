# Reglas de Google Play, punto por punto

Revisadas el 1 de enero de 2027. Las páginas de developer.android.com se leyeron completas. Las de support.google.com no
abren desde el entorno de trabajo: se leyeron por extractos del buscador y hay que releerlas antes de enviar.
"Cumple" quiere decir visto en el código o en el APK compilado, no probado en un Android real.

`scripts/android-revision.py` revisa el APK en cada cambio nativo (workflow "App nativa") y falla si aparece un permiso
nuevo, si baja la API objetivo o Play Billing, o si una librería no sirve con páginas de 16 KB.

## Lo que revisa el APK

| Regla | Qué pide | Cómo estamos |
| --- | --- | --- |
| [API objetivo](https://developer.android.com/google/play/requirements/target-sdk) | 36 desde el 31 de agosto de 2026 | Cumple: 36 |
| [Páginas de 16 KB](https://developer.android.com/guide/practices/page-sizes) | Librerías de 64 bits alineadas | Cumple: dos librerías, alineadas |
| [Play Billing](https://developer.android.com/google/play/billing/deprecation-faq) | Versión 8 o más nueva | Cumple: 9.2.1. Está dentro, pero la app de Android todavía no vende nada |
| Permisos | Solo los que se usan | Cumple: sin ubicación en segundo plano, sin fotos o archivos, sin identificador de publicidad |
| Formato AAB | Firmado | El AAB se compila sin firmar. Falta la cuenta y la llave |

## Lo que revisa una persona de Google

| Regla | Qué pide | Cómo estamos |
| --- | --- | --- |
| [Contenido de usuarios](https://support.google.com/googleplay/android-developer/answer/9876937) | Aceptar reglas, reportar, bloquear y moderar | Cumple: Términos, filtro de texto, reporte, bloqueo y cola de moderación en el panel |
| [Contenido generado con IA](https://support.google.com/googleplay/android-developer/answer/14094294) | Reportar una respuesta sin salir de la app | Cumple: "Reportar respuesta" en el Coach, en el comentario del entreno y en la foto de comida. Llega como caso de soporte |
| [Borrar la cuenta](https://support.google.com/googleplay/android-developer/answer/13327111) | En la app y en una página web | Cumple: Perfil y https://www.bananaburn.app/eliminar-cuenta |
| [Apps de salud](https://support.google.com/googleplay/android-developer/answer/16679511) | Formulario, aviso de que no es un dispositivo médico y cuenta de organización | Aviso en Términos y en `FICHA.md`. Falta la cuenta y el formulario |
| [Health Connect](https://developer.android.com/health-and-fitness/health-connect/publish) | Permisos mínimos y declarados | Cumple: leer pasos, peso y energía activa. La pantalla de motivos abre `/privacidad#salud-conectada`. Falta la declaración |
| [Servicio en primer plano](https://support.google.com/googleplay/android-developer/answer/13392821) | Declaración y video | Solo ubicación, mientras hay una carrera, con aviso fijo. Falta el video |
| Pagos | Lo digital se vende con Google Play | **No cumple para vender.** Android no muestra pagos web ni vende nada. Falta construir la compra con Google Play |
| Seguridad de los datos | Formulario igual a la política | Respuestas en `FICHA.md`. Falta llenarlo |

## Lo que bloquea publicar en Google Play

1. **La compra dentro de Android.** Las compras de hoy son solo para iPhone. Una persona nueva que baje la app de Android no
   podría activar un plan. Falta el código, los productos y la llave de RevenueCat para Android.
2. **La cuenta de Google Play** de organización, con D-U-N-S (`docs/pendientes-andres.md`, punto 11).
3. **Firebase**, para los avisos (punto 15).
4. **Firma y AAB** de producción.
5. **Prueba en un Android real:** registro, carrera con pantalla apagada, Health Connect, cámara y avisos.
6. **Ficha:** capturas de Android e imagen de 1024 x 500. Las del iPhone no sirven tal cual.
