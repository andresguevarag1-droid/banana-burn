import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isExpiredAction } from "./sesion-vencida";

const SRC = join(__dirname, "..");
const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => /^app\/(actions|\(app\)|bienvenida)\/.*\.ts$/.test(f) && !f.endsWith(".test.ts"));

describe("sesión vencida con la pantalla abierta", () => {
  it("solo deja pasar acciones de la app", () => {
    expect(isExpiredAction("POST", "/app/comunidad", true)).toBe(true);
    expect(isExpiredAction("POST", "/bienvenida", true)).toBe(true);
    for (const [m, p, a] of [["GET", "/app", false], ["GET", "/app", true], ["POST", "/app", false], ["POST", "/admin", true], ["POST", "/apple", true]] as const) expect(isExpiredAction(m, p, a)).toBe(false);
  });
  // El middleware ya no es la barrera de estas acciones: si alguien agrega una sin validar la sesión, esto falla.
  it("cada acción de la app valida su sesión", () => {
    const checks = /getViewer\(|canWrite\(|startProgram\(/;
    let n = 0;
    const missing: string[] = [];
    for (const f of files) {
      const s = readFileSync(join(SRC, f), "utf8");
      if (!/^\s*"use server"/m.test(s)) continue;
      const helpers = [...s.matchAll(/^async function (\w+)\([\s\S]*?^}$/gm)].filter((m) => checks.test(m[0])).map((m) => m[1]);
      for (const m of s.matchAll(/^export async function (\w+)\([\s\S]*?^}$/gm)) {
        n++;
        if (!checks.test(m[0]) && !helpers.some((h) => m[0].includes(`${h}(`))) missing.push(`${f}: ${m[1]}`);
      }
    }
    expect(n).toBeGreaterThan(60);
    expect(missing).toEqual([]);
  });
});
