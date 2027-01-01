import { describe, expect, it, vi } from "vitest";
import { equipmentAt, parsePlace, placeHref, placeOrder, travelDay } from "@/lib/donde";
import { EX, estimateMinutes, planDay, type Equipment } from "@/lib/engine";
import { keyTemplate } from "@/lib/entreno-en-curso";
import { ALL_PROGRAM_SEED } from "@/lib/program-seed";
import { plannedFromSession } from "@/lib/programs";
import { exInfo } from "@/lib/programs-server";
import { translate } from "@/lib/i18n/t";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => null }));

describe("¿Dónde entrenas hoy?", () => {
  it("solo acepta los tres lugares", () => { expect(parsePlace("nada")).toBe("nada"); for (const x of ["hotel", "", undefined, ["gym"]]) expect(parsePlace(x)).toBeNull(); });
  it("el lugar de siempre va primero y no cambia el plan", () => {
    for (const [eq, p] of [["gym", "gym"], ["mixto", "gym"], ["casa", "casa"], ["ninguno", "nada"]] as [Equipment, "gym" | "casa" | "nada"][]) {
      expect(placeOrder(eq)[0]).toBe(p); expect(placeOrder(eq)).toHaveLength(3); expect(equipmentAt(p, eq)).toBe(eq);
    }
  });
  it("de viaje: sin equipo; y quien entrena en casa puede ir al gym un día", () => { expect(equipmentAt("nada", "gym")).toBe("ninguno"); expect(equipmentAt("gym", "casa")).toBe("gym"); expect(equipmentAt(null, "gym")).toBe("gym"); });
  it("conserva el modo y la sesión, sin repetir el clic del correo", () => expect(placeHref({ modo: "suave", sesion: "2", e: "regreso_r1", donde: "gym" }, "nada")).toBe("/app/entreno?modo=suave&sesion=2&donde=nada"));
  it("el entreno a medias recupera su plantilla", () => expect(keyTemplate("bb.session.v2.2027-01-01.pushA.donde-nada")).toBe("pushA"));
});

describe("sin equipo", () => {
  const needs = new Set(["invrow", "bearcrawl", "bandpull", "pullup", "chinup", "dips", "kneeraise", "legraise", "twistraise"]);
  for (const level of ["principiante", "intermedio", "avanzado"] as const) for (const dow of [1, 2, 3, 4, 5, 6]) for (const week of [0, 1, 2]) {
    it(`${level}, día ${dow}, semana ${week}: 5 ejercicios o más, sin repetir, sin pesas ni barra`, () => {
      const base = planDay(dow, week, undefined, { equipment: "ninguno", level });
      const p = travelDay(base);
      expect(p.tpl).toBe(base.tpl);
      expect(p.exercises.length).toBeGreaterThanOrEqual(5);
      expect(new Set(p.exercises.map((e) => e.id)).size).toBe(p.exercises.length);
      for (const e of p.exercises) {
        expect(EX[e.id].inc).toBe(0); expect(needs.has(e.id)).toBe(false); expect(e.cfg.rest).toBeLessThanOrEqual(75);
        expect(e.cfg.unit).not.toBe("m");
        if (!e.cfg.unit) expect(e.cfg.lo).toBeGreaterThanOrEqual(e.id === "legraisef" ? 8 : 10);
        expect(e.cfg.hi).toBeGreaterThan(e.cfg.lo);
      }
      if (p.cardio) expect(translate("en-US", p.cardio)).not.toBe(p.cardio);
    });
  }
  it("respeta los minutos de la persona", () => { const p = travelDay(planDay(1, 0, undefined, { equipment: "ninguno", minutes: 20 }), 20); expect(p.exercises.length).toBeGreaterThanOrEqual(3); expect(estimateMinutes(p.exercises)).toBeLessThanOrEqual(25); });
  it("los programas que se adaptan tampoco piden pesas, barra ni banda", () => {
    const gear = (id: string) => id.startsWith("ds:") && (exInfo(id)?.eq ?? "body weight") !== "body weight";
    for (const p of ALL_PROGRAM_SEED.filter((x) => x.meta.adapt)) for (const s of p.sessions) {
      const day = travelDay(plannedFromSession(p, "run", s, 1, 1, "ninguno", exInfo), undefined, gear);
      const ids = day.program!.exercises.map((e) => e.id as string);
      expect(ids.length, p.slug).toBeGreaterThanOrEqual(5);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) { expect(gear(id), `${p.slug} ${id}`).toBe(false); expect(needs.has(id), `${p.slug} ${id}`).toBe(false); if (id in EX) expect(EX[id as keyof typeof EX].inc, `${p.slug} ${id}`).toBe(0); }
    }
  });
});
