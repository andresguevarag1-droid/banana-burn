# App de iPhone: progreso

Una cuenta, un código y un backend. La web cobra con Stripe; la app de iPhone, con las compras de Apple.
Este archivo se actualiza en cada vuelta. Estados: **sin empezar**, **en curso**, **listo sin probar** o **verificado**
(con evidencia). Última vuelta: 31 de diciembre de 2026.

## Bloqueos (B1 a B14)

| | Qué | Estado | Evidencia o qué falta |
| --- | --- | --- | --- |
| B1 | Compras de Apple | sin empezar | Necesita RevenueCat y los productos en App Store Connect |
| B2 | Pagos web visibles en la app | verificado en demo, unido | De 255 rastros a 0 en 103 pantallas (`scripts/app-sin-pagos.mjs`, también en CI): [436](https://github.com/andresguevarag1-droid/banana-burn/pull/436) |
| B3 | `/api/pagos/*` no mira si viene de la app | verificado en demo, unido | 403 con la app y respuesta normal con Safari: [436](https://github.com/andresguevarag1-droid/banana-burn/pull/436) |
| B4 | Textos de permiso de cámara y fotos | listo sin probar | `src/lib/native/ios-project.test.ts`; falta verlo en un iPhone |
| B5 | `PrivacyInfo.xcprivacy` | listo sin probar | Va dentro del `.app` compilado; Apple lo valida al subir |
| B6 | Permiso antes de mandar datos a la IA (5.1.2(i)) | verificado en demo, unido | [438](https://github.com/andresguevarag1-droid/banana-burn/pull/438). 0088 corrida, según Andrés. Falta verlo en un iPhone |
| B7 | "beta" en la interfaz | verificado en demo | 0 rastros en 104 pantallas. Quedan solo el panel y los correos, que no se tocan |
| B8 | Bloquear personas en la comunidad | verificado en demo y en la base de pruebas | Perfil, publicación y comentario; lista en `/app/perfil/bloqueados`. 0089 corrida, según Andrés. Falta verlo con dos cuentas reales |
| B9 | Revocar Apple al borrar la cuenta | listo sin probar | `src/lib/apple-revoke.ts` y migración 0090. Falta la llave `.p8` y probarlo con un Apple real |
| B10 | Universal Links (AASA 404) | sin empezar | Falta `APPLE_TEAM_ID` en Vercel; sale de la cuenta de Apple |
| B11 | La base limita `provider` | sin empezar | **Hecho** en 0091 (falta correr el SQL): `subscriptions` acepta `apple` y ningún cobro propio lo toca (`src/lib/store-plan.ts`). Falta sumar las ventas de Apple a los números del embudo en el panel. |
| B12 | `armv7` y orientación | listo sin probar | `arm64`. El horizontal se queda: el reproductor de entreno lo usa |
| B13 | Los avisos push nunca se activaban en iPhone | listo sin probar | Hallazgo nuevo: `AppDelegate.swift` no pasaba el token a Capacitor. Falta la llave de APNs y un iPhone |
| B14 | La app de iPhone se cerraba sola al abrir | verificado en simulador | Hallazgo nuevo, ya estaba en `main`: Capacitor exige que `appStartPath` (`/app`) exista en `native/www`. Abre y sigue abierta 40 s: [52924640410](https://github.com/andresguevarag1-droid/banana-burn/actions/runs/52924640410) |

## Lista final

**Web y app juntas**
- [ ] La web pasa todas sus pruebas y su embudo no cambió. *En curso, se repite en cada PR.*
- [ ] Plan comprado en la web, visible en la app. *Sin empezar.*
- [ ] Plan comprado en la app, visible en la web. *Sin empezar (B1).*
- [ ] Un entreno hecho en una aparece en la otra. *Sin probar.*
- [ ] Imposible quedar con dos cobros por el mismo plan. *Sin empezar (B1).*

**Compras**
- [ ] Casos de la fase 3 probados en sandbox. *Sin empezar.*
- [ ] Cero rastros de Stripe, precios o enlaces de pago, con prueba automática. *En curso.*
- [ ] El motor de cobros web ignora las suscripciones de Apple. *Sin empezar.* Riesgo visto: `providerOfRow` trata una
  fila sin proveedor conocido como ONVO. Hay que cerrarlo antes de guardar la primera fila de Apple.

**Cumplimiento**
- [ ] B1 a B14 resueltos y verificados. *En curso.*
- [ ] Permisos, privacidad, borrado y consentimiento probados en un iPhone real. *Sin empezar.*
- [ ] Reglas de Apple punto por punto en `REVISION-APPLE.md`. *En curso.*

**Calidad**
- [ ] Flujos principales sin errores en 3 tamaños de iPhone y en uno real. *Sin empezar.*
- [ ] Sin internet, reconexión y sesión vencida. *Sin empezar.*
- [ ] TestFlight interno sin fallos graves. *Sin empezar (cuenta de Apple).*

**Envío**
- [ ] Compilación firmada subida, apuntando a producción y con el SDK exigido. *Sin empezar (cuenta de Apple).*
- [ ] Ficha, capturas, etiquetas, edad, cuenta de revisión y notas. *Sin empezar.*
- [ ] Android sigue compilando. *Verificado en la corrida
  [52920532264](https://github.com/andresguevarag1-droid/banana-burn/actions/runs/52920532264); se repite en cada cambio nativo.*
- [ ] Andrés probó la app, vio la lista y dio el sí.

## Decisiones

Aprobadas por Andrés el 31 de diciembre de 2026. No incluyen unir PRs, publicar ni enviar a revisión: eso se pide aparte.

| | Decisión |
| --- | --- |
| D1 | 7 días gratis y luego el precio normal |
| D2 | Mismos precios que la web (`src/lib/plans.ts`) |
| D3 | Sin Modo deporte ni retos de pago en la primera versión |
| D4 | CR, MX, CO, GT, PA, RD y EE. UU. |
| D5 | Nutrición y foto incluidas en los 7 días, con cualquier plan |
| D6 | Publica Atlas Solutions CR LLC, igual que en el D-U-N-S |
| D7 | La app no se usa sin cuenta |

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

Sin conexión y sesión vencida. Después la cuenta (B9, B10) y las compras (B1, B11).
