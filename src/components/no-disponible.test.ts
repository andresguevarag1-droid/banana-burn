import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";

// Un notFound() dentro de /app deja la pantalla en "Application error" al primer toque (error 310 de React).
it("ninguna página de la app llama a notFound()", () => {
  const dir = "src/app/(app)";
  const bad = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".tsx") && /\bnotFound\(\)/.test(readFileSync(`${dir}/${f}`, "utf8")));
  expect(bad).toEqual([]);
});
