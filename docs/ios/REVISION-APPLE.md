# Reglas de Apple, punto por punto

Leídas completas el 1 de enero de 2027 en developer.apple.com (App Review Guidelines, edición del 16 de octubre de 2026,
Upcoming Requirements y borrado de cuenta). Se vuelven a leer antes de enviar. `scripts/ios-revision.py` revisa la app
compilada en cada corrida de iOS y falla si falta un motivo de permiso, la privacidad o el SDK exigido. "Listo" no quiere decir "probado en iPhone": eso está en `PROGRESO.md`.

| Regla | Qué pide | Cómo estamos |
| --- | --- | --- |
| Requisitos | Compilar con Xcode 26 y el SDK de iOS 26 o más nuevo | La compilación usa `macos-26`. Apple no ha publicado fecha para el SDK de iOS 27 |
| Requisitos | Cuestionario de edad nuevo | Respuestas en `FICHA.md`; falta llenarlo en App Store Connect |
| 1.2 | Contenido de usuarios: filtro, reporte, bloqueo y contacto | Reportar, bloquear y contacto de soporte: listos (migración 0089). Filtro automático de texto ofensivo: listo |
| 1.4.1 | Apps de salud: no dar datos inexactos ni diagnósticos, y recordar consultar al médico | Aviso en el Coach, Banana Shield, Términos y ficha. La foto dice que es un estimado |
| 1.4.2 | Calculadoras de dosis solo de fabricantes o instituciones | No hay. El Coach no da dosis |
| 1.5 | Contacto fácil de encontrar | Soporte en la app y https://www.bananaburn.app/ayuda |
| 2.1 | App completa y cuenta de prueba | Falta la cuenta de revisión y probar en un iPhone real |
| 2.2 | Nada de versiones beta | Sin "beta" en la app; `scripts/app-sin-pagos.mjs` lo vigila |
| 2.3.10 | No nombrar otras plataformas en la app o la ficha | 0 en 104 pantallas; `scripts/app-sin-pagos.mjs` lo vigila |
| 2.5.4 | Segundo plano solo para lo declarado | Ubicación al correr, explicada en las notas de `FICHA.md` |
| 3.1.1 | Lo digital se vende con compras de Apple | Construido y apagado; falta sandbox (`COMPRAS.md`) |
| 3.1.1(a) | Enlaces a pagos externos: solo en la tienda de EE. UU. | No se usan |
| 3.1.1 | Regalos y premios: no se desbloquea nada con códigos propios | No hay dónde escribir un código. Los regalos los da el equipo. "Invita y gana" da meses gratis si un amigo paga: explicarlo si Apple pregunta |
| 3.1.2 | Suscripción clara: precio, duración, qué incluye, términos, restaurar | En la pantalla de compra; falta verla con precios reales |
| 3.1.3(b) | Se puede usar lo pagado en la web si también se vende en la app | Los mismos dos planes en los dos lados |
| 4.2 | Más que una web empaquetada | Hay Salud, GPS, avisos locales y vibración. Es el mayor riesgo de rechazo |
| 4.8 | Si hay Google, también Apple | Hecho en código; falta la cuenta |
| 5.1.1(v) | Borrar la cuenta en la app y revocar Apple | Se borra; revoca Apple (B9, sin probar con Apple real) y avisa que Apple sigue cobrando |
| 5.1.2(i) | Decir qué datos van a una IA de terceros y pedir permiso | Hoja de permiso y control en el servidor en [438](https://github.com/andresguevarag1-droid/banana-burn/pull/438); la política nombra a Anthropic |
| 4.5.4 | Avisos de promoción solo con permiso aparte | Apagados hasta que la persona los acepta |
| 5.1.1(i) | Política de privacidad en la app | Perfil y antes de crear la cuenta |
| 5.1.3 | Datos de Salud: nunca para anuncios | Meta está apagado dentro de la app |
| 5.6.1 | No pedir estrellas con una ventana propia | La opinión de 1 a 5 estrellas del tercer entreno no sale en la app; en la web sigue |

Capturas (leído el 1 de enero de 2027): un juego de 1320 x 2868; Apple lo reduce para las pantallas más chicas. De 1 a 10, sin transparencia.
