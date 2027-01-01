import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const src = (f: string) => readFileSync(f, "utf8");
const player = src("src/app/(app)/app/entreno/player.tsx"), guided = src("src/components/workout/guided.tsx"), interval = src("src/components/workout/interval-screen.tsx");

// 1 ene 2027: en un iPhone el dibujo medía 100 px y el home lo mostraba a 231: nada le vuelve a quitar espacio.
describe("el ejercicio se ve completo y grande", () => {
  it("el dibujo llena el recuadro, sin franja para un botón", () => {
    for (const s of [player, guided]) { expect(s).toContain('label={false} className="absolute inset-1.5"'); expect(s).not.toContain("bottom-14"); expect(s).not.toContain("object-contain pb-12"); }
    expect(player).not.toContain("26dvh");
  });
  it("la explicación sigue a un toque, escrita con palabras", () => {
    expect(player).toContain('{t("Cómo se hace")}'); expect(guided).toContain('underline-offset-4">{t("Ver cómo se hace")}');
  });
  it("en los circuitos el movimiento es lo más grande mientras trabaja", () => { expect(interval).toContain("h-[clamp(190px,42dvh,440px)]"); });
});
