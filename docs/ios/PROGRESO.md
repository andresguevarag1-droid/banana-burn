# App de iPhone: progreso

Una cuenta, un código y un backend. La web cobra con Stripe; la app de iPhone, con las compras de Apple; la de Android, con Google Play.
Este archivo se actualiza en cada vuelta. Estados: **sin empezar**, **en curso**, **listo sin probar** o **verificado**
(con evidencia). Última vuelta: 1 de enero de 2027.

## Bloqueos (B1 a B14)

| | Qué | Estado | Evidencia o qué falta |
| --- | --- | --- | --- |
| B1 | Compras de Apple | listo sin probar | Construidas y apagadas; casos probados con Apple y RevenueCat simulados. Pasos y lo que falta comprobar: `COMPRAS.md` |
| B2 | Pagos web visibles en la app | verificado en demo, unido | De 255 rastros a 0 en 103 pantallas (`scripts/app-sin-pagos.mjs`, también en CI): [436](https://github.com/andresguevarag1-droid/banana-burn/pull/436) |
| B3 | `/api/pagos/*` no mira si viene de la app | verificado en demo, unido | 403 con la app y respuesta normal con Safari: [436](https://github.com/andresguevarag1-droid/banana-burn/pull/436) |
| B4 | Textos de permiso de cámara y fotos | listo sin probar | `src/lib/native/ios-project.test.ts`; falta verlo en un iPhone |
| B5 | `PrivacyInfo.xcprivacy` | listo sin probar | Va dentro del `.app` compilado; Apple lo valida al subir |
| B6 | Permiso antes de mandar datos a la IA (5.1.2(i)) | verificado en demo, unido | [438](https://github.com/andresguevarag1-droid/banana-burn/pull/438). 0088 corrida, según Andrés. Falta verlo en un iPhone |
| B7 | "beta" en la interfaz | verificado en demo | 0 rastros en 104 pantallas. Quedan solo el panel y los correos, que no se tocan |
| B8 | Bloquear personas en la comunidad | verificado en demo y en la base de pruebas | Perfil, publicación y comentario; lista en `/app/perfil/bloqueados`. 0089 corrida, según Andrés. Falta verlo con dos cuentas reales |
| B9 | Revocar Apple al borrar la cuenta | listo sin probar | `src/lib/apple-revoke.ts` y migración 0090. Falta la llave `.p8` y probarlo con un Apple real |
| B10 | Universal Links (AASA 404) | listo sin probar | Programado. Falta `APPLE_TEAM_ID` en Vercel; sale de la cuenta de Apple |
| B11 | La base limita `provider` | listo, unido | **Hecho** en 0091 (corrida, según Andrés): `subscriptions` acepta `apple` y ningún cobro propio lo toca (`src/lib/store-plan.ts`). Falta sumar las ventas de Apple a los números del embudo en el panel. |
| B12 | `armv7` y orientación | listo sin probar | `arm64`. El horizontal se queda: el reproductor de entreno lo usa |
| B13 | Los avisos push nunca se activaban en iPhone | listo sin probar | Hallazgo nuevo: `AppDelegate.swift` no pasaba el token a Capacitor. Falta la llave de APNs y un iPhone |
| B14 | La app de iPhone se cerraba sola al abrir | verificado en simulador | Hallazgo nuevo, ya estaba en `main`: Capacitor exige que `appStartPath` (`/app`) exista en `native/www`. Abre y sigue abierta 40 s: [52924640410](https://github.com/andresguevarag1-droid/banana-burn/actions/runs/52924640410) |

## Lista final

**Web y app juntas**
- [ ] La web pasa todas sus pruebas y su embudo no cambió. *En curso, se repite en cada PR.*
- [ ] Plan comprado en la web, visible en la app. *Sin empezar.*
- [ ] Plan comprado en la app, visible en la web. *Sin empezar (B1).*
- [ ] Un entreno hecho en una aparece en la otra. *Sin probar.*
- [ ] Imposible quedar con dos cobros por el mismo plan. *Probado con datos simulados; falta sandbox.*

**Compras**
- [ ] Casos de la fase 3 probados en sandbox. *Sin empezar.*
- [ ] Cero rastros de Stripe, precios o enlaces de pago, con prueba automática. *En curso.*
- [ ] El motor de cobros web ignora las suscripciones de Apple. *Probado con datos simulados ([445](https://github.com/andresguevarag1-droid/banana-burn/pull/445)).*

**Cumplimiento**
- [ ] B1 a B14 resueltos y verificados. *En curso.*
- [ ] Permisos, privacidad, borrado y consentimiento probados en un iPhone real. *Sin empezar.*
- [ ] Reglas de Apple punto por punto en `REVISION-APPLE.md`. *Releídas el 1 de enero de 2027. Faltan los puntos que piden la cuenta de Apple, sandbox o un iPhone real.*

**Calidad**
- [ ] Flujos principales sin errores en 3 tamaños de iPhone y en uno real. *En curso: 320 y 390 px, letra grande ([450](https://github.com/andresguevarag1-droid/banana-burn/pull/450)) y todos los ejercicios ([451](https://github.com/andresguevarag1-droid/banana-burn/pull/451)), en navegador. Falta un iPhone real.*
- [ ] Sin internet, reconexión y sesión vencida. *Probado en navegador ([442](https://github.com/andresguevarag1-droid/banana-burn/pull/442), [448](https://github.com/andresguevarag1-droid/banana-burn/pull/448)). Falta un iPhone real.*
- [ ] TestFlight interno sin fallos graves. *Sin empezar (cuenta de Apple).*

**Envío**
- [ ] Compilación firmada subida, apuntando a producción y con el SDK exigido. *Sin empezar (cuenta de Apple).*
- [ ] Ficha, capturas, etiquetas, edad, cuenta de revisión y notas. *Textos y capturas en español aprobados por Andrés (`FICHA.md`). Falta la app en inglés con sus capturas. La cuenta de revisión, sin empezar.*
- [ ] Android sigue compilando. *Verificado en la corrida
  [52920532264](https://github.com/andresguevarag1-droid/banana-burn/actions/runs/52920532264); se repite en cada cambio nativo.*
- [ ] Andrés probó la app, vio la lista y dio el sí.

## Decisiones

Aprobadas por Andrés el 31 de diciembre de 2026. No incluyen unir PRs, publicar ni enviar a revisión: eso se pide aparte.

| | Decisión |
| --- | --- |
| D1 | Igual que la web (cambio de Andrés del 31 de diciembre): 7 días gratis, primer mes al 50 % y luego el precio normal. Ver abajo |
| D2 | Mismos precios que la web (`src/lib/plans.ts`) |
| D3 | Sin Modo deporte ni retos de pago en la primera versión |
| D4 | CR, MX, CO, GT, PA, RD y EE. UU. |
| D5 | Nutrición y foto incluidas en los 7 días, con cualquier plan |
| D6 | Publica Atlas Solutions CR LLC, igual que en el D-U-N-S |
| D7 | La app no se usa sin cuenta |

### D1: la oferta de la web dentro de la app

| | 7 días | Primer mes | Después |
| --- | --- | --- | --- |
| Entreno mensual | gratis | $4.99 | $9.99 al mes |
| Entreno + Nutrición mensual | gratis | $7.49 | $14.99 al mes |
| Anuales | gratis | sin 50 %, igual que en la web | $59.99 y $89.99 al año |

Los montos salen de `promoPrice` (`src/lib/trial.ts`) y `src/lib/plans.ts`; la app muestra siempre los que devuelve Apple.

Apple da una sola oferta de introducción por persona y grupo, así que se usan dos piezas:
1. Oferta de introducción: prueba gratis de 1 semana en los cuatro productos.
2. Código de oferta para suscriptores nuevos: 1 mes al 50 %, solo en los mensuales, con la opción de sumarse a la oferta de
   introducción en **Sí**. Según la ayuda de App Store Connect ("Set up subscription offer codes"), así se usa primero la
   introducción y después la del código. Con **No** se perderían los 7 días.

En la pantalla de planes, el botón del mensual abre el canje de Apple con el código ya puesto; nadie tiene que escribirlo.
Una compra mensual sin código daría 7 días y luego el precio completo: no debe existir ese camino para quien tiene derecho
al 50 % (nunca pagó un plan). El servidor decide a quién se le muestra.

Sin comprobar hasta tener la cuenta de Apple: que existan los precios $4.99 y $7.49, el límite de usos y el vencimiento del
código, y la secuencia completa en sandbox. No se envía a revisión sin ver los tres cobros en sandbox.

Diferencia conocida: Apple no sabe quién ya usó la prueba en la web y podría darle otra vez los 7 días.

### Cuentas dobles por "Ocultar mi correo"

Quien ya tenía cuenta y entra con Apple con otro correo queda con dos. No se mueve ningún plan ni cobro: en `/entrar/unir`
entra a su cuenta de siempre con un código y conecta Apple a esa. Para liberar ese Apple se borra la cuenta nueva, solo si
la persona lo confirma, solo entra con Apple y no tiene una sola fila de dinero (`MONEY_TABLES`, `src/lib/unir-cuenta.ts`).
Al guardar compras de Apple en una tabla nueva hay que sumarla a esa lista.
Necesita "Allow manual linking" en Supabase; apagado, igual entra a su cuenta, pero Apple no queda conectado y no se borra
nada. Sin probar con un Apple real.

### Las dos tiendas a la vez (Andrés, 1 de enero de 2027)

Se sale en App Store y Google Play a la vez. Las compras de Android usan el mismo camino que las de iPhone
(`docs/android/COMPRAS.md`). Mismas decisiones D1 a D7.

Tomadas al trabajar:
- Sin pagos web también en Android: Google Play tiene una regla parecida y es el mismo código.
- El píxel y la API de Meta ya estaban apagados dentro de la app. No hay rastreo, así que no se pide el permiso ATT.

## Cuentas

- Apple Developer: la empresa (Atlas Solutions CR LLC) se envió a revisión el 31 de diciembre de 2026. Apple dice hasta
  5 días hábiles y avisa por correo. Después siguen el contrato de apps de pago, el banco, los impuestos y el App ID.

## Intentos fallidos

- La página de Apple con las razones de API obligatorias no carga su texto desde aquí. `CA92.1` (UserDefaults) y
  `C617.1` (fechas de archivos) quedan **sin confirmar en la página**; la validación al subir lo dirá.

## Próximo paso

Probar las compras en sandbox (`COMPRAS.md`) cuando exista la cuenta. Mientras tanto: la app en inglés y el resto de la fase 5
(VoiceOver, contraste, teclado y tiempo de arranque).
