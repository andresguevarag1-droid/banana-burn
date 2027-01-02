# Ficha de Google Play (borrador)

Sin aprobar por Andrés y sin publicar. Sale de la ficha aprobada del App Store (`docs/ios/FICHA.md`), sin nombrar iPhone ni
Apple. No se envía hasta encender y probar las compras (`COMPRAS.md`).

**Nombre** (máx. 30)
```
Banana Burn: Gym y Nutrición
```

**Descripción corta** (máx. 80)
```
Rutinas para gimnasio o casa, con un coach que te explica cada ejercicio.
```

**Descripción completa** (máx. 4000): la de `docs/ios/FICHA.md` con estos cambios.
- "HECHA PARA TU IPHONE" pasa a "HECHA PARA TU TELÉFONO" y "la app Salud" a "Health Connect".
- El párrafo del pago pasa a: "Los planes se compran en la app y los cobra Google Play. Se renuevan solos hasta que los canceles
  en Google Play, en Pagos y suscripciones."
- Se agrega al final:
```
Banana Burn no es un dispositivo médico y no diagnostica, trata, cura ni previene ninguna enfermedad.
```

## Seguridad de los datos

Tiene que decir lo mismo que `/privacidad` y `docs/ios/PRIVACIDAD.md`.

| Pregunta | Respuesta |
| --- | --- |
| ¿Recopila datos? | Sí |
| ¿Cifrados al enviarlos? | Sí, HTTPS |
| ¿Se pueden borrar? | Sí: https://www.bananaburn.app/eliminar-cuenta |
| ¿Se comparten con terceros? | No, salvo proveedores que procesan por cuenta nuestra (Supabase, Vercel, Anthropic, RevenueCat, Sentry). Confirmar en el formulario que Google los excluye de "compartir" |
| ¿Publicidad o identificador de publicidad? | No |

Datos que se marcan: nombre, correo, identificador de usuario, salud, actividad física, ubicación precisa, fotos, mensajes
al Coach, contenido de la comunidad, historial de compras, uso de la app, fallos e identificador del dispositivo.

## Declaraciones

**Health Connect** (pasos, peso y energía activa, solo lectura)
```
Banana Burn reads steps, weight and active calories to fill the user's daily log, count steps toward challenges and show progress. Weight also adjusts the workout and nutrition plan. Access is optional and read-only. Nothing is written to Health Connect and the data is never used for advertising or sold.
```

**Servicio en primer plano, tipo ubicación**
```
Used only while the user records a run that they started. It keeps measuring distance, time and pace when the screen is off. A persistent notification is visible and the service stops when the run ends.
```
Video de unos 30 segundos: empezar una carrera, apagar la pantalla, encenderla, ver el aviso fijo y terminar.

**Contenido generado con IA:** sí. Coach, comentario del entreno y estimado de la foto. Se reporta con "Reportar respuesta".

**Público:** mayores de 18 años. **Anuncios:** no. **Acceso a la app:** cuenta de revisión con plan completo; la contraseña
la escribe Andrés en Play Console.
