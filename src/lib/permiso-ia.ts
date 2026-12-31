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
    title: "Antes de hablar con tu coach",
    what: "Tus mensajes y un resumen de tu plan: nombre, país, sexo, estatura, peso, meta y entrenos. Si los registraste, también tu tratamiento GLP-1 y tus molestias.",
    not: "Tu correo ni tus datos de pago.",
    why: "Para responderte según tu plan y comentar tus entrenos al terminar.",
    no: "Si no aceptas, el resto de la app funciona igual.",
    label: "Coach",
  },
  foto: {
    title: "Antes de tu primera foto",
    what: "La foto de tu comida.",
    not: "Tu nombre ni tu correo. No guardamos la foto.",
    why: "Para estimar sus calorías, proteína, carbos y grasa.",
    no: "Si no aceptas, puedes buscar tu comida y registrarla igual.",
    label: "Foto de comida",
  },
};
export const AI_WHO = "Anthropic, un proveedor externo de inteligencia artificial en Estados Unidos.";
