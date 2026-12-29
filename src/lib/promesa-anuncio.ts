// #374: el primer paso de /empezar repite la promesa del anuncio que trajo a la persona, para que reconozca al instante que
// está en el lugar correcto. Se elige por utm_campaign (cada anuncio lleva la suya en url_tags). Lo que no se reconoce cae en
// una promesa neutra que sirve para cualquier anuncio; sin anuncio, el texto de siempre.
export const AD_PROMISES = ["reto", "condominio", "perdido", "garantia", "enero", "neutra", "h2u", "comida"] as const;
export type AdPromise = (typeof AD_PROMISES)[number];

const AD_SOURCES = new Set(["meta", "facebook", "instagram", "fb", "ig"]);

/** Qué promesa mostrar. null: no viene de un anuncio. El orden importa: el primer tema que calza gana. */
export function adPromise(utmSource?: string | null, utmCampaign?: string | null): AdPromise | null {
  // 0082: el enlace que H2U manda por WhatsApp (/h2u) repite su regalo: 7 días gratis.
  if ((utmSource ?? "").trim().toLowerCase() === "h2u") return "h2u";
  if (!AD_SOURCES.has((utmSource ?? "").trim().toLowerCase())) return null;
  const c = (utmCampaign ?? "").toLowerCase();
  // 29 dic: el anuncio de la foto de la comida. Va antes de "reto" porque ese anuncio es "Reto: ¿cuántas calorías tiene?".
  if (c.includes("comida") || c.includes("caloria")) return "comida";
  if (c.includes("condo")) return "condominio";
  if (c.includes("y_si") || c.includes("perdido")) return "perdido";
  if (c.includes("cuesta") || c.includes("garantia") || c.includes("entrena_desde") || c.includes("cancela")) return "garantia";
  if (c.includes("enero")) return "enero";
  if (c.includes("reto") || c.includes("test_60")) return "reto";
  return "neutra";
}
