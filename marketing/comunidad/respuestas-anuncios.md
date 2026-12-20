# Respuestas a anuncios

Borradores para Facebook e Instagram, comentarios y mensajes privados. Anuncios activos en Costa Rica y Estados Unidos en español; República Dominicana y Colombia en pausa. Nada se responde, publica, envía, gasta ni cambia en campañas sin aprobación de Andrés. Cada texto de la tabla tiene menos de 40 palabras, incluido el enlace. Revisado contra el código el 20 de diciembre de 2026. Para otras dudas, usar el [banco de 20 respuestas](respuestas.md).

Si se adapta a una pieza visual: paper #FFF8E3, banana #FFD60A, ink #1B1505 y Plus Jakarta Sans. Español de tú, sin modismos, emojis ni promesas de resultados.

## Banco listo para revisión

| Caso | Respuesta |
| --- | --- |
| ¿Cuánto cuesta? | Entreno: primer mes $4.99, luego $9.99 al mes, o $59.99 el año. Entreno + Nutrición: $7.49, luego $14.99, o $89.99 el año. Precios en USD y garantía de 7 días: https://bananaburn.app/empezar |
| ¿Es gratis? | No, pero tienes garantía de 7 días: pagas tu primer mes ($4.99 USD), entrenas hoy y, si no es para ti, te devolvemos el 100 %: https://bananaburn.app/empezar |
| ¿Y si cancelo? | Cancelas en 2 toques desde Mi plan, no se te vuelve a cobrar y conservas el periodo pagado. En los 7 días siguientes a tu primer cobro puedes pedir el 100 %: https://bananaburn.app/app/suscripcion |
| ¿Sirve si nunca he ido al gym? | Sí. La app ajusta ejercicios, series y descansos a tu nivel. Tu primer entreno dura 12 min, también en casa, y tienes garantía de 7 días: https://bananaburn.app/empezar |
| ¿Funciona en mi país? | Sí. Pagas en dólares (USD) con tarjeta de crédito o débito, Visa o Mastercard, y tienes garantía de 7 días. Si tu banco rechaza el cobro, no se activa el plan: https://bananaburn.app/empezar |
| ¿Es una app o un entrenador real? | Es una app que organiza tu rutina según tu nivel, tiempo y equipo, con animaciones de técnica. No es una sesión con un entrenador en vivo. Garantía de 7 días: https://bananaburn.app/empezar |
| Comentario negativo: «Eso no sirve» | Entendemos la duda. No prometemos resultados iguales para todos. Por eso tienes garantía de 7 días: si no es para ti, te devolvemos el 100 %: https://bananaburn.app/empezar |
| ¿Sirve para correr, tenis o pádel? | Sí. A tu plan le puedes sumar el Modo deporte por $2.99 (USD) al mes. Empiezas el día que quieras y lo cancelas cuando quieras: https://bananaburn.app/temporadas |
| Spam | Sin respuesta. |

La fila de spam es una decisión de moderación, no un mensaje para copiar. Preparar para Andrés la revisión de enlaces sospechosos, suplantación o mensajes repetidos; no abrir enlaces, discutir ni ejecutar acciones de moderación en esta tarea. Una crítica legítima no es spam. Ante un reclamo concreto o un problema de pago, no usar el CTA comercial: avisar a Andrés y preparar revisión de soporte con hola@bananaburn.app, sin prometer reembolsos ni plazos.

Nunca pedir datos de tarjeta, salud ni documentos por comentario o DM. No pedir capturas que puedan contenerlos. La tarjeta se gestiona únicamente en el flujo de pago de la app. Si llegan datos sensibles espontáneamente, no copiarlos al registro de comunidad; preparar el caso para revisión de Andrés sin reproducirlos.

## Reglas verificadas y límites

- `src/lib/plans.ts`: precios en USD. En los anuncios de Costa Rica se puede decir «USD, IVA incluido»; en los demás países y en orgánico, solo «USD». El anual es un solo pago y no se divide entre 12.
- `src/lib/trial.ts` (`promoPrice`): el primer mes rebajado es solo del plan mensual, una vez por cuenta, si nunca pagó un plan. No aplica al anual ni se presenta como precio mensual permanente.
- `src/lib/garantia.ts`: la garantía cubre el primer cobro, mensual o anual, durante 7 días y una vez por cuenta. Se pide en Mi plan. No hay prueba gratis para ninguna cuenta.
- `src/lib/modo-deporte.ts`: $2.99 (USD) al mes además del plan, sin fechas. No viene incluido.
- `src/lib/billing.ts` (`cancelAtPeriodEndFor`): cancelar detiene la próxima renovación y mantiene el periodo pagado. No equivale a devolver cobros anteriores. Si hay un cobro en curso, preparar revisión de soporte.
- `src/app/bienvenida/wizard.tsx`: nivel Principiante para quien nunca o casi nunca entrenó con pesas. No prometer supervisión humana ni resultados físicos específicos.
- No nombrar el procesador de pagos, no convertir precios a otra moneda y no prometer que todo banco acepte el cobro.

## Paso del embudo y medición

Estas respuestas buscan mover consulta del anuncio > /empezar > tarjeta > primer pago, aclarando precio y garantía antes de que la persona abandone. No se atribuyen ventas a una respuesta sin evidencia.

Tras la aprobación, registrar por semana y país: caso del banco, cantidad de consultas y respuestas aprobadas usadas, clics si la plataforma los ofrece y primeros pagos verificables. Usar agregados, sin contenido sensible de los mensajes. Si no existe vínculo verificable entre respuesta y pago, marcar atribución pendiente. Un anual es ingreso de un cobro, no ingreso mensual recurrente.
