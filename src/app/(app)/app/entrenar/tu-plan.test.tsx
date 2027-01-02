import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ES } from "@/lib/i18n/es";
import { hasTranslation } from "@/lib/i18n/t";
import { TuPlan, planReasons, type PlanFacts } from "./tu-plan";

const base: PlanFacts = { mode: "recomp", days: 3, minutes: 30, level: "intermedio", equipment: "gym", age: 27, bmi: 27, now: "90 kg", goal: "85 kg", pace: "0.4 kg", toGo: 5, goalPassed: false, goalDate: "2027-04-01", eta: "2027-03-30" };
const day = (iso: string) => iso;
const text = (f: Partial<PlanFacts>) => planReasons({ ...base, ...f }, ES, day).map((r) => `${r.title} ${r.body}`).join(" ");

describe("por qué tu plan es así", () => {
  it("dice su meta, sus días, su tiempo y su lugar, y deja cambiarlos", () => {
    const t = text({});
    for (const x of ["De 90 kg a 85 kg, a unos 0.4 kg por semana", "3 días por semana", "todo el cuerpo", "30 min", "en el gym", "intermedio"]) expect(t).toContain(x);
    const h = renderToStaticMarkup(<TuPlan facts={base} t={ES} day={day} />);
    expect(h).toContain("/app/perfil#mi-entreno"); expect(h).toContain("/app/progreso?editar=meta#meta");
  });
  it("una fecha imposible o vencida se dice, con una fecha posible", () => {
    expect(text({ eta: "2027-07-10" })).toContain("a un ritmo sano llegarías cerca del 2027-07-10");
    expect(text({ goalPassed: true })).toContain("Tu fecha meta ya pasó");
    expect(text({ toGo: 0 })).toContain("Ya estás en tu meta");
  });
  it("explica el cuidado por edad, y por peso sin nombrarlo", () => {
    expect(text({ age: 67 })).toContain("mancuernas y máquinas"); expect(text({ age: 52 })).toContain("8 repeticiones o más");
    expect(text({ bmi: 34 })).toContain("Movimientos estables"); expect(text({ bmi: 34 })).not.toMatch(/sobrepeso|obes|IMC|tu peso/i);
    expect(text({})).not.toContain("articulaciones");
  });
  it("todo está en inglés", () => {
    const src = readFileSync("src/app/(app)/app/entrenar/tu-plan.tsx", "utf8");
    for (const [, s] of src.matchAll(/\bt\("([^"]+)"/g)) expect(hasTranslation("en-US", s), s).toBe(true);
    for (const s of ["en el gym", "en el gym y en casa", "en casa", "sin equipo", "10 min de caminata a ritmo de conversación", "Vas más lento que tu plan: {rate}/sem"]) expect(hasTranslation("en-US", s), s).toBe(true);
  });
});
