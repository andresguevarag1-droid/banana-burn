// Permiso antes de enviar datos de la persona al proveedor externo de inteligencia artificial (App Store 5.1.2(i)).
// Es la única pantalla, junto con la política de privacidad, que lo nombra. Sin dependencias: servidor y navegador.

export type AiKind = "coach" | "foto";
export const AI_KINDS: AiKind[] = ["coach", "foto"];
export const isAiKind = (x: unknown): x is AiKind => x === "coach" || x === "foto";

/** "sin": nunca respondió. */
export type AiState = "si" | "no" | "sin";
export type AiStates = Record<AiKind, AiState>;

/** En la app hay que aceptar antes del primer envío. En la web sigue como estaba, salvo que la persona lo haya retirado. */
export const needsAiConsent = (s: AiState, native: boolean) => (native ? s !== "si" : s === "no");

export function stateOfRow(r: { granted_at: string | null; revoked_at: string | null } | undefined): AiState {
  if (!r) return "sin";
  return r.revoked_at || !r.granted_at ? "no" : "si";
}

export const AI_CONSENT_CODE = "permiso";
export const AI_CONSENT_ERROR: Record<AiKind, string> = {
  coach: "Para hablar con tu coach necesitamos tu permiso. Puedes darlo en Perfil, Permisos de datos.",
  foto: "Para leer tu foto necesitamos tu permiso. Puedes darlo en Perfil, Permisos de datos.",
};

export const AI_COPY: Record<AiKind, { title: string; what: string; not: string; why: string; no: string; label: string }> = {
  coach: {
    title: "Un coach que conoce tu plan",
    why: "Para darte respuestas personalizadas y comentar tus entrenos, tu coach usa los datos de tu plan. Antes de empezar, revisa cómo se manejan y danos tu autorización.",
    what: "Tus mensajes y los datos de tu plan: nombre, país, sexo, estatura, peso, meta y entrenos. Si los registraste, también tu tratamiento GLP-1 y tus molestias.",
    not: "Tu correo electrónico y tus datos de pago.",
    no: "Autorizarlo es opcional y el resto de la app funciona igual sin el coach.",
    label: "Coach",
  },
  foto: {
    title: "Tu plato, analizado en una foto",
    why: "Para estimar las calorías, la proteína, los carbohidratos y la grasa de tu comida, analizamos tu foto. Antes de empezar, revisa cómo se maneja y danos tu autorización.",
    what: "La foto de tu comida.",
    not: "Tu nombre y tu correo electrónico. No guardamos la foto.",
    no: "Autorizarlo es opcional. También puedes buscar tu comida y registrarla.",
    label: "Foto de comida",
  },
};
export const AI_WHO = "Anthropic, proveedor externo de inteligencia artificial en Estados Unidos.";
