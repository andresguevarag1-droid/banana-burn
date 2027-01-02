// Colores de cada nivel de perfil. Aparte de flair.tsx y power.tsx (cliente) porque las páginas del servidor también los leen.
/** Fondo y tinta de cada nivel de perfil (contraste AA del ícono sobre el fondo). */
export const TIER_SKIN: Record<number, { chip: string; ring: string; text: string }> = {
  1: { chip: "bg-cream text-peel border border-line", ring: "ring-line", text: "text-peel" },
  2: { chip: "bg-[linear-gradient(135deg,#FFE45C,#FFD60A)] text-ink", ring: "ring-banana", text: "text-banana-ink" },
  3: { chip: "bg-[linear-gradient(135deg,#FFE066,#F2A100)] text-ink", ring: "ring-ember", text: "text-ember-ink" },
  4: { chip: "bg-[linear-gradient(135deg,#4A7A14,#2C4D09)] text-white", ring: "ring-peel", text: "text-peel" },
  5: { chip: "bg-[linear-gradient(135deg,#3A3120,#1B1505)] text-banana ring-1 ring-banana/70", ring: "ring-banana", text: "text-ink" },
};

/** Marco de la tarjeta del perfil según el nivel de perfil: más nivel, más presencia. */
export const TIER_CARD: Record<number, string> = {
  1: "",
  2: "ring-1 ring-banana/60",
  3: "ring-2 ring-ember/50",
  4: "ring-2 ring-peel/45 shadow-[0_18px_40px_-24px_rgb(63_107_14/.55)]",
  5: "ring-2 ring-banana shadow-[0_22px_48px_-24px_rgb(138_98_0/.7)]",
};
