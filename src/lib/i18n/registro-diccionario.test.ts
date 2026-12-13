// El diccionario de inglés no va al navegador (next.config.ts): ahí ./en es client-stub y el LocaleProvider lo registra.
import { describe, expect, it } from "vitest";
import { EN as STUB } from "./en/client-stub";
import { EN } from "./en";
import { DICTIONARIES, registerDictionary, translate } from "./t";

describe("diccionario de inglés fuera del navegador", () => {
  it("el archivo del navegador está vacío y el del servidor completo", () => {
    expect(Object.keys(STUB)).toHaveLength(0);
    expect(Object.keys(EN).length).toBeGreaterThan(500);
  });

  it("registrar no pisa un diccionario que ya existe ni toca el español", () => {
    const before = DICTIONARIES["en-US"];
    registerDictionary("en-US", { Hola: "Nope" });
    expect(DICTIONARIES["en-US"]).toBe(before);
    registerDictionary("es-419", { Hola: "Nope" });
    expect(translate("es-419", "Hola")).toBe("Hola");
  });

  it("sin diccionario registrado, el navegador en inglés recibe el del servidor y traduce", () => {
    const saved = DICTIONARIES["en-US"];
    try {
      DICTIONARIES["en-US"] = {};
      expect(translate("en-US", "Hoy $0")).toBe("Hoy $0");
      registerDictionary("en-US", EN);
      expect(translate("en-US", "Hoy $0")).toBe("$0 today");
    } finally { DICTIONARIES["en-US"] = saved; }
  });
});
