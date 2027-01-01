import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { hasTranslation } from "@/lib/i18n/t";

it("todo el menú tiene inglés", () => {
  const src = readFileSync("src/components/app-nav.tsx", "utf8").replaceAll("${(1300).toLocaleString(\"es-419\")}", "1,300");
  const texts = [...src.matchAll(/(?:\blabel|hint|title): ["`]([^"`]+)["`]/g), ...src.matchAll(/\bt\("([^"]+)"/g), ...src.matchAll(/NUTRI_HINT = "([^"]+)"/g)].map((m) => m[1]);
  expect(texts.length).toBeGreaterThan(45);
  expect(texts.filter((s) => !hasTranslation("en-US", s))).toEqual([]);
});
