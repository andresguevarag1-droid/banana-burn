import { describe, expect, it } from "vitest";
import { offensiveText, offensiveUsername } from "./texto-comunidad";
import { validateUsername } from "./username";

describe("filtro de texto de la comunidad (App Store 1.2)", () => {
  it.each(["Eres un maricón", "HIJO DE PUTA", "hijo de la gran puta", "m4ric0n", "puuuuta", "p u t a", "p.u.t.a", "gordo de mierda", "te voy a matar", "ojalá te mueras", "suicídate", "mira mi OnlyFans", "kill yourself", "retrasado mental", "pu\u200bta"])("frena: %s", (t) => expect(offensiveText(t)).toBe(true));
  it.each(["", "Qué mierda de día, pero entrené", "Hoy casi me mato en pierna", "Me quiero matar haciendo burpees", "Glúteos y culo al fallo", "100 kg x 5, 3x12", "Computadora y disputa", "Entreno retrasado por la lluvia", "Mi perra me acompañó a correr", "Pechuga con papa y pera", "Diputados", "A B C D son mis rutinas", "Peso muerto 140kg", "Voy a matar la rutina", "No me siento bien, a veces no quiero seguir", "Reputación", "Motor de 200 HP", "Los voy a matar, abdominales", "Bajé de 94 a 85 kg"])("deja pasar: %s", (t) => expect(offensiveText(t)).toBe(false));
  it("revisa el usuario aunque no tenga espacios", () => {
    for (const u of ["soymaricon99", "puta.fit", "la_puta1", "hijueputa"]) { expect(offensiveUsername(u)).toBe(true); expect(validateUsername(u).ok).toBe(false); }
    for (const u of ["carla.fit", "diego.sol", "dani.run", "computo_1", "jp.vargas", "disputa22", "hp_runner"]) expect(validateUsername(u).ok).toBe(true);
  });
});
