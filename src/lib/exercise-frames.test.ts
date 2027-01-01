import { describe, expect, it } from "vitest";
import { ANIM_KEYS, sheetFor } from "./exercise-frames";

describe("recortes propios de las hojas", () => {
  it("cada hoja con recortes trae uno por cuadro, dentro de la hoja", () => {
    for (const a of ANIM_KEYS) {
      const s = sheetFor(a)!;
      if (!s.windows) continue;
      expect(s.windows).toHaveLength(s.grid * s.grid);
      for (const [x, y, side] of s.windows) { expect(Math.min(x, y)).toBeGreaterThanOrEqual(0); expect(Math.max(x, y) + side).toBeLessThanOrEqual(1); }
    }
  });
  it("la sentadilla con salto no muestra su línea divisoria (filas 483 a 488 de 1024)", () => {
    for (const [, y, side] of sheetFor("jump_bw")!.windows!) expect(y + side < 483 / 1024 || y > 488 / 1024).toBe(true);
  });
});
