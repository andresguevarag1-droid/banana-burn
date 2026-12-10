// Registro sin contraseña (auditoría del 10 dic 2026). Del 7 al 9 de diciembre, 10 personas terminaron el cuestionario
// y tocaron "Guardar mi plan"; ninguna llegó al paso de la tarjeta. En medio solo está la pantalla que pide inventarse
// una contraseña de 8 caracteres, sin salida: Google está apagado y el navegador de Instagram lo bloquea igual.
//
// Con REGISTRO_SIN_CLAVE=1, quien llega con su plan listo deja SOLO el correo. La cuenta se crea confirmada y con una
// contraseña aleatoria que nadie ve, y la sesión se abre ahí mismo. La contraseña se pide después de pagar, con la
// sesión ya abierta: así nadie depende de que llegue un correo para volver a entrar.
//
// Apagado (sin la variable) todo sigue como antes: correo y contraseña.

/** Marca en user_metadata de quien todavía no eligió su contraseña. */
export const SIN_CLAVE = "sin_clave";

/** ¿Se pide solo el correo al guardar el plan? */
export const registroSinClave = (env: NodeJS.ProcessEnv = process.env) => /^(1|true|si|sí|yes)$/i.test((env.REGISTRO_SIN_CLAVE ?? "").trim());

/** ¿A esta persona hay que pedirle que elija su contraseña? */
export const necesitaClave = (meta: Record<string, unknown> | null | undefined) => meta?.[SIN_CLAVE] === true;
