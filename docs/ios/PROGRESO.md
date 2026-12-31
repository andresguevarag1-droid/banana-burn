# App de iPhone: progreso

Una cuenta, un código y un backend. La web cobra con Stripe; la app de iPhone, con las compras de Apple.
Este archivo se actualiza en cada vuelta. Estados: **sin empezar**, **en curso**, **listo sin probar** o **verificado**
(con evidencia). Última vuelta: 31 de diciembre de 2026.

## Bloqueos (B1 a B13)

| | Qué | Estado | Evidencia o qué falta |
| --- | --- | --- | --- |
| B1 | Compras de Apple | sin empezar | Necesita RevenueCat y los productos en App Store Connect |
| B2 | Pagos web visibles en la app | en curso | Medido el 31 dic: 255 rastros en 111 pantallas (`scripts/app-sin-pagos.mjs`, PR aparte) |
| B3 | `/api/pagos/*` no mira si viene de la app | en curso | PR aparte |
| B4 | Textos de permiso de cámara y fotos | listo sin probar | `src/lib/native/ios-project.test.ts`; falta verlo en un iPhone |
| B5 | `PrivacyInfo.xcprivacy` | listo sin probar | Va dentro del `.app` compilado; Apple lo valida al subir |
| B6 | Permiso antes de mandar datos a la IA (5.1.2(i)) | sin empezar | |
| B7 | "beta" en la interfaz | sin empezar | |
| B8 | Bloquear personas en la comunidad | sin empezar | |
| B9 | Revocar Apple al borrar la cuenta | sin empezar | La llave `.p8` la pone Andrés |
| B10 | Universal Links (AASA 404) | sin empezar | Falta `APPLE_TEAM_ID` en Vercel; sale de la cuenta de Apple |
| B11 | La base limita `provider` | sin empezar | Migración nueva, aditiva |
| B12 | `armv7` y orientación | listo sin probar | `arm64`. El horizontal se queda: el reproductor de entreno lo usa |
| B13 | Los avisos push nunca se activaban en iPhone | listo sin probar | Hallazgo nuevo: `AppDelegate.swift` no pasaba el token a Capacitor. Falta la llave de APNs y un iPhone |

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
- [ ] B1 a B13 resueltos y verificados. *En curso.*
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

Pendientes de Andrés; mientras tanto se trabaja con el valor propuesto, sin publicar nada que dependa de él.

| | Propuesta |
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

## Intentos fallidos

- La página de Apple con las razones de API obligatorias no carga su texto desde aquí. `CA92.1` (UserDefaults) y
  `C617.1` (fechas de archivos) quedan **sin confirmar en la página**; la validación al subir lo dirá.

## Próximo paso

Quitar los pagos web de la app (B2 y B3), con la prueba automática. Después B7, B6 y B8.
