import { expect, it } from "vitest";
import { letterPath, letterPct } from "./letter-size";

it("sigue el tamaño del iPhone, con tope y sin achicar", () => {
  expect([14, 17, 19, 21, 23, 53].map(letterPct)).toEqual([100, 100, 112, 124, 130, 130]);
  expect(letterPct(NaN)).toBe(100);
});
it("rige en la app y al entrar, no en la portada ni en los precios", () => {
  expect(["/app", "/app/entreno", "/entrar", "/bienvenida"].every(letterPath)).toBe(true);
  expect(["/", "/precios", "/aplicar", "/en"].some(letterPath)).toBe(false);
});
