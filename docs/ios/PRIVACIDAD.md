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
