import { beforeEach, expect, it, vi } from "vitest";

const f = vi.fn();
vi.stubGlobal("fetch", f);
URL.createObjectURL = () => "blob:copia";
beforeEach(() => { vi.resetModules(); f.mockReset(); });
const ok = { ok: true, blob: async () => new Blob(["x"]) };
const A = "/a.png", B = "/b.png", C = "/c.png";

it("guarda cada dibujo una sola vez", async () => {
  const { keepSheets, keptSheet } = await import("./keep-sheets");
  f.mockResolvedValue(ok);
  await keepSheets([A, A, B]); await keepSheets([A, B]);
  expect(f).toHaveBeenCalledTimes(2);
  expect([keptSheet(A), keptSheet(B), keptSheet(C)]).toEqual(["blob:copia", "blob:copia", undefined]);
});
it("sin señal se detiene y al volver sigue con los que faltan", async () => {
  const { keepSheets, keptSheet } = await import("./keep-sheets");
  f.mockResolvedValueOnce(ok).mockRejectedValueOnce(new TypeError("red"));
  await keepSheets([A, B, C]);
  expect(f).toHaveBeenCalledTimes(2); expect(keptSheet(B)).toBeUndefined();
  f.mockResolvedValue(ok);
  await keepSheets([A, B, C]);
  expect(f).toHaveBeenCalledTimes(4); expect(keptSheet(C)).toBe("blob:copia");
});
it("un dibujo que no existe no frena a los demás, y al salir del entreno se detiene", async () => {
  const { keepSheets, keptSheet } = await import("./keep-sheets");
  f.mockResolvedValueOnce({ ok: false }).mockResolvedValue(ok);
  await keepSheets([A, B]);
  expect([keptSheet(A), keptSheet(B)]).toEqual([undefined, "blob:copia"]);
  await keepSheets([C], () => false);
  expect(keptSheet(C)).toBeUndefined();
});
