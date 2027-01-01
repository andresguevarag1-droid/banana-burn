# Reglas de Apple, punto por punto

Leídas el 31 de diciembre de 2026 en developer.apple.com (App Review Guidelines y Upcoming Requirements). Se vuelven a
leer antes de enviar. "Listo" no quiere decir "probado en iPhone": eso está en `PROGRESO.md`.

| Regla | Qué pide | Cómo estamos |
| --- | --- | --- |
| Requisitos | Compilar con Xcode 26 y el SDK de iOS 26 o más nuevo | La compilación usa `macos-26`. Apple no ha publicado fecha para el SDK de iOS 27 |
| Requisitos | Cuestionario de edad nuevo | Respuestas en `FICHA.md`; falta llenarlo en App Store Connect |
| 1.2 | Contenido de usuarios: filtro, reporte, bloqueo y contacto | Reportar, bloquear y contacto de soporte: listos (migración 0089). Filtro automático de texto ofensivo: listo |
| 2.2 | Nada de versiones beta | Sin "beta" en la app; `scripts/app-sin-pagos.mjs` lo vigila |
| 2.3.10 | No nombrar otras plataformas en la app o la ficha | En curso (B2) |
| 2.5.4 | Segundo plano solo para lo declarado | Ubicación al correr, explicada en las notas de `FICHA.md` |
| 3.1.1 | Lo digital se vende con compras de Apple | Construido y apagado; falta sandbox (`COMPRAS.md`) |
| 3.1.1(a) | Enlaces a pagos externos: solo en la tienda de EE. UU. | No se usan |
| 3.1.2 | Suscripción clara: precio, duración, qué incluye, términos, restaurar | En la pantalla de compra; falta verla con precios reales |
| 3.1.3(b) | Se puede usar lo pagado en la web si también se vende en la app | Los mismos dos planes en los dos lados |
| 4.2 | Más que una web empaquetada | Hay Salud, GPS, avisos locales y vibración. Es el mayor riesgo de rechazo |
| 4.8 | Si hay Google, también Apple | Hecho en código; falta la cuenta |
| 5.1.1(v) | Borrar la cuenta en la app y revocar Apple | Se borra; revoca Apple (B9, sin probar con Apple real) y avisa que Apple sigue cobrando |
| 5.1.2(i) | Decir qué datos van a una IA de terceros y pedir permiso | Hoja de permiso y control en el servidor en [438](https://github.com/andresguevarag1-droid/banana-burn/pull/438); la política nombra a Anthropic |
| 5.1.3 | Datos de Salud: nunca para anuncios | Meta está apagado dentro de la app |

Capturas (leído el 1 de enero de 2027): un juego de 1320 x 2868; Apple lo reduce para las pantallas más chicas. De 1 a 10, sin transparencia.
