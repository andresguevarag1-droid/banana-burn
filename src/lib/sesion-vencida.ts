/**
 * ¿Es una acción de servidor de la app que llegó sin sesión? El middleware la deja pasar para que responda "Tu sesión
 * expiró. Vuelve a entrar". El panel queda fuera: ahí se redirige siempre.
 */
export const isExpiredAction = (method: string, path: string, action: boolean) => method === "POST" && action && /^\/(app|bienvenida)(\/|$)/.test(path);
