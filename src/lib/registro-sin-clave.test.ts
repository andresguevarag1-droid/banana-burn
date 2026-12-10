import { describe, expect, it } from "vitest";
import { SIN_CLAVE, necesitaClave, registroSinClave } from "./registro-sin-clave";

describe("registro sin contraseña (auditoría 10 dic 2026)", () => {
  it("apagado sin la variable: todo sigue con correo y contraseña", () => {
    for (const env of [{}, { REGISTRO_SIN_CLAVE: "" }, { REGISTRO_SIN_CLAVE: "0" }, { REGISTRO_SIN_CLAVE: "no" }])
      expect(registroSinClave(env as NodeJS.ProcessEnv)).toBe(false);
  });
  it("se enciende con 1, true, si, sí o yes, sin importar mayúsculas ni espacios", () => {
    for (const v of ["1", "true", "TRUE", "si", "sí", "yes", " 1 "])
      expect(registroSinClave({ REGISTRO_SIN_CLAVE: v } as unknown as NodeJS.ProcessEnv)).toBe(true);
  });
  it("solo pide contraseña a quien quedó marcado, y nunca por un valor parecido", () => {
    expect(necesitaClave({ [SIN_CLAVE]: true })).toBe(true);
    expect(necesitaClave({ [SIN_CLAVE]: false })).toBe(false);
    // Ya la eligió, o la cuenta es de antes: no se le pide nada.
    expect(necesitaClave({})).toBe(false);
    expect(necesitaClave(null)).toBe(false);
    expect(necesitaClave(undefined)).toBe(false);
    // Un valor que no sea exactamente true no cuenta (metadata la puede tocar la persona).
    for (const v of ["true", 1, "1", {}]) expect(necesitaClave({ [SIN_CLAVE]: v })).toBe(false);
  });
});
