// Coaches de Banana Burn: Coach Banana (por defecto) y Coach Platanita, la coach de los programas de chicas.
// Un programa elige su coach en experience.coach; mientras está activo, ella da la bienvenida, los consejos, responde
// en el chat y aparece haciendo cada ejercicio (ilustraciones de Higgsfield). Seguro para el cliente.
import type { CoachId, ProgramExperience } from "./programs";

const CDN = "https://d8j0ntlcm91z4.cloudfront.net/user_3KlOTMXim7g88SAyF4A03SG6JZ6/";
const art = (id: string) => `${CDN}${id}_min.webp`;

export type Coach = {
  id: CoachId;
  name: string;
  /** Retrato (cuadrado). */
  avatar: string;
  /** De cuerpo completo saludando (bienvenida). */
  hello: string;
  /** "la" o "el": para frases como "tu coach". */
  she: boolean;
  /** Ella haciendo cada ejercicio (id del motor o "ds:XXXX"). Sin imagen, se usa la animación de técnica. */
  exercise: Record<string, string>;
};

// Ilustraciones de Coach Platanita (gpt_image_2_5 en Higgsfield, con la portada de Banana Girl como referencia).
const PLATANITA_EXERCISE: Record<string, string> = Object.fromEntries(
  ([
    ["ds:3147", "hf_20261023_211803_b59a4eba-7afb-4143-b73e-91a02feebf46"],
    ["ds:1422", "hf_20261023_212000_900dec33-3dde-4e61-8b93-6e773ed5b0ca"],
    ["ds:3561", "hf_20261023_212000_ddf0bf68-f4ea-4261-9c0f-defc3601545f"],
    ["ds:3645", "hf_20261023_212000_2da90456-971b-4140-b17c-38a9dbb8f5cb"],
    ["ds:0276", "hf_20261023_211959_f8101ece-7fce-488d-a201-7e06fe8d144c"],
    ["glutebridge", "hf_20261023_212053_1644aca6-6eac-4148-9ad4-5ab567202600"],
    ["ds:0872", "hf_20261023_212054_ca4f80fa-0a44-4e0e-9473-1edaa768fc60"],
    ["bicycle", "hf_20261023_212054_a7e5e44c-f9f6-4fad-a2f4-a45a325cbe30"],
    ["ds:0459", "hf_20261023_212053_a36c5a75-8f67-4f98-8490-f4ec62def6de"],
    ["ds:1363", "hf_20261023_212329_fb47ae60-1f9f-4f0c-b96b-b084d1cd5f94"],
    ["ds:2329", "hf_20261023_212330_44d39ded-db4c-4c69-80cb-e812d705af0e"],
    ["ds:0710", "hf_20261023_212330_1d68d420-3423-4b2a-b287-65ea28024fca"],
    ["ds:3667", "hf_20261023_212330_65c5cc28-e525-47b7-b16b-8d3312cb0194"],
    ["ds:3433", "hf_20261023_212412_db6aea23-4978-4d8b-9a84-6cb254d5fa23"],
    ["ytw", "hf_20261023_212412_00cb7de3-7b71-4e9a-b8e3-3b6eb3e2e67d"],
    ["plank", "hf_20261023_212412_b6d98259-bb61-4c2f-b894-1daca44ad98c"],
    ["ds:0705", "hf_20261023_212412_f5c55fa0-451e-48c6-b67c-4cbe9dc67851"],
    ["ds:3006", "hf_20261023_212545_a24c506b-4ede-43d9-a4e1-37181a1a8c10"],
    ["ds:1014", "hf_20261023_212544_9bc79d49-91a4-481b-9a75-7083714ef93f"],
    ["ds:1358", "hf_20261023_212544_c5637b30-db0c-459f-9086-d64d9c7c4142"],
    // 24/10: las dos que faltaban de pilates (plancha invertida con pierna y plancha con toque de hombro) y las de
    // Banana Girl que no tenían ilustración. Con camiseta y pantalón deportivo: el filtro de Higgsfield rechazaba el top.
    ["ds:3663", "hf_20261024_075611_b64d826c-1ead-4735-b8fe-e16e6ef48992"],
    ["planktap", "hf_20261024_075611_b2884d79-3bc5-417d-a2b1-785800e8db30"],
    ["ds:0333", "hf_20261024_075124_8ddc3281-f6fa-4c93-9833-6fa29087d6d0"],
    ["ds:0381", "hf_20261024_075707_9aac824d-2d20-4086-874b-419d17716c5e"],
    ["ds:0431", "hf_20261024_075706_1dc565b4-1058-4654-a5a8-477dd54277b5"],
    ["ds:0228", "hf_20261024_075707_019377d4-a028-4362-928c-11e4630ba1cd"],
    ["ds:0628", "hf_20261024_075707_e1b7e486-e30a-4826-bd64-bcdfa5824f4a"],
    ["ds:0597", "hf_20261024_075829_c3cb0957-3b8c-4356-ae3f-7b654ee1276a"],
    ["ds:0979", "hf_20261024_080306_a0bdd403-9f4e-4bf7-8507-50d6c43f36c7"],
  ] as [string, string][]).map(([k, v]) => [k, art(v)]),
);

// Ropa de temporada (Higgsfield, con la mascota oficial y la ilustración de Platanita como referencia). Revisadas a mano:
// mismo personaje, cinco dedos, sin logos ni texto. Los ejercicios siguen con las ilustraciones de siempre.
const OUTFIT: Record<"banana" | "platanita", Record<"running" | "raquetas" | "cross", string>> = {
  banana: {
    running: "hf_20261024_165124_cd9498db-f538-48fc-af74-ced4cfb8877f",
    raquetas: "hf_20261024_165230_40ff47dc-d852-44a8-a92e-949174e0e3f1",
    cross: "hf_20261024_165231_81406a62-fbcb-4958-aa5a-7b106e557f40",
  },
  platanita: {
    running: "hf_20261024_165123_18813667-d76b-4dd9-a041-5bf8f6688d11",
    raquetas: "hf_20261024_165123_48dde489-a1ee-4cb1-b4d2-b0bdf042fa4e",
    cross: "hf_20261024_165124_8807ea61-5157-4b37-8c62-9b217b5d1fe6",
  },
};

const BASE: Record<"banana" | "platanita", Coach> = {
  banana: { id: "banana", name: "Coach Banana", avatar: "/brand/mascota-sola.webp", hello: "/brand/mascota-sola.webp", she: false, exercise: {} },
  platanita: {
    id: "platanita", name: "Coach Platanita", she: true,
    avatar: art("hf_20261023_211802_45b7fb8e-c7f8-4f36-9aee-7cf5d126986a"),
    hello: art("hf_20261023_211802_7c4004d7-5208-4ee6-82c7-666fb4e7878a"),
    exercise: PLATANITA_EXERCISE,
  },
};
const withOutfit = (who: "banana" | "platanita", sport: "running" | "raquetas" | "cross"): Coach => ({
  ...BASE[who], id: `${who}-${sport}`, avatar: art(OUTFIT[who][sport]), hello: art(OUTFIT[who][sport]),
});
export const COACHES = {
  ...BASE,
  "banana-running": withOutfit("banana", "running"), "banana-raquetas": withOutfit("banana", "raquetas"), "banana-cross": withOutfit("banana", "cross"),
  "platanita-running": withOutfit("platanita", "running"), "platanita-raquetas": withOutfit("platanita", "raquetas"), "platanita-cross": withOutfit("platanita", "cross"),
} satisfies Record<CoachId, Coach>;

/** Coach de una temporada: Platanita para quien eligió "mujer" en su perfil; si no, Coach Banana. Con la ropa del deporte (Quema: la de siempre). */
export const seasonCoachId = (sport: "running" | "raquetas" | "cross" | "quema", sex: string | null | undefined): CoachId => {
  const who = sex === "f" ? "platanita" : "banana";
  return sport === "quema" ? who : `${who}-${sport}`;
};

/** Coach de un programa (o Coach Banana sin programa / sin elección). */
export const coachOf = (x: Pick<ProgramExperience, "coach"> | null | undefined): Coach => COACHES[x?.coach ?? "banana"] ?? COACHES.banana;

/** Ilustración del coach haciendo el ejercicio, si existe. */
export const coachArt = (c: Coach, id: string) => c.exercise[id] ?? null;
