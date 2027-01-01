# Etiquetas de privacidad de App Store Connect

Tiene que decir lo mismo que `ios/App/App/PrivacyInfo.xcprivacy` y que `/privacidad`. Si cambia uno, cambian los tres.

**Rastreo: no.** Dentro de la app no se carga el píxel de Meta (`components/meta-pixel.tsx`) ni se manda nada a su API de
Conversiones (`api/track/route.ts`).

| Dato | Ligado a la persona | Para qué |
| --- | --- | --- |
| Nombre, correo e identificador de usuario | Sí | Funciones de la app |
| Identificador del dispositivo (token de avisos) | Sí | Funciones de la app |
| Salud (peso, medidas, GLP-1) y actividad física | Sí | Funciones de la app |
| Ubicación precisa (solo al registrar una carrera) | Sí | Funciones de la app |
| Fotos (plato, progreso y verificación de identidad) | Sí | Funciones de la app |
| Publicaciones, comentarios y mensajes al Coach | Sí | Funciones de la app |
| Reportes de soporte | Sí | Funciones de la app |
| Compras | Sí | Funciones de la app |
| Otros (documento de la verificación) | Sí | Funciones de la app |
| Uso de la app | Sí | Analítica propia |
| Fallos y rendimiento | No | Funciones de la app |

La foto del plato y los mensajes al Coach van a Anthropic para responder. La foto del plato no se guarda.

## SDK por SDK

| Pieza | Qué recibe | Dónde se declara |
| --- | --- | --- |
| Supabase | Cuenta, progreso, comidas, fotos, comunidad y soporte | Todos los datos ligados a la persona |
| RevenueCat | Identificador de la cuenta y la compra | Identificador de usuario y Compras |
| Sentry | Errores con la pantalla y datos técnicos, sin nombre, correo ni lo escrito (`src/lib/monitor/sentry.ts`) | Fallos y rendimiento, no ligados |
| Anthropic | Mensajes al Coach, resumen del plan y la foto del plato, con permiso previo | Salud, actividad física, fotos y contenido de la persona |
| Apple (avisos) | Token del teléfono y el texto del aviso | Identificador del dispositivo |
| Inicio de sesión con Google y Apple | Nombre y correo que la persona acepta compartir | Nombre y correo |
| Salud de Apple | Nada sale hacia Apple: solo se leen pasos, energía activa y peso | Salud y actividad física |
| Plugins de Capacitor (cámara, GPS, archivos, vibración, compartir) | No mandan datos a terceros | No aplica |

Facebook y Twitter vienen apagados en el plugin de inicio de sesión (`capacitor.config.ts`).
