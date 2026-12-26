// Primera pantalla de /empezar (26 dic): rango de edad con un toque.
import { describe, expect, it } from "vitest";
import { birthYears, parseBand } from "./edad";
import { cleanEvent } from "@/app/api/track/event";

describe("rango de edad", () => {
  it("solo acepta los rangos que existen", () => {
    expect(parseBand("30")).toBe(30);
    for (const v of ["17", "31", "", undefined, "__EDAD__"]) expect(parseBand(v)).toBeNull();
  });
  it("pone primero los años del rango y no quita ninguno", () => {
    const all = birthYears(null, 2026), y = birthYears(30, 2026);
    expect(y[0]).toBe(1996);
    expect(y.slice(0, 11)).toContain(1986); // 39 años y aún no cumple
    expect([...y].sort()).toEqual([...all].sort());
  });
  it("cuenta la pantalla de la edad y la llegada a la meta, sin guardar la edad", () => {
    expect(cleanEvent({ name: "quiz_micro", props: { id: "meta", edad: 30 } })?.props).toEqual({ id: "meta" });
    expect(cleanEvent({ name: "quiz_micro", props: { id: "edad" } })).not.toBeNull();
  });
});
