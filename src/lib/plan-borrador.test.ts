// #358: plan antes del correo. El borrador vive solo en el navegador, vence, y la portada lleva a /empezar.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DRAFT_NEXT, DRAFT_TTL_MS, parseDraft } from "./plan-borrador";
import { cleanEvent } from "@/app/api/track/event";
import { safeNext } from "@/lib/security/redirect";

const NOW = Date.parse("2026-12-02T15:00:00Z");
const ok = { v: 1, at: NOW - 60_000, o: { name: "Andrea", sex: "f", weight: 74, goalWeight: 66, heightCm: 163, level: "principiante", goal: "grasa", days: 4 }, dob: { d: 14, m: 6, y: 1992 }, units: "metric", parq: [false, false, false, false], medOk: false };
const read = (p: string) => readFileSync(p, "utf8");

describe("borrador del plan", () => {
  it("toma un borrador válido y reciente", () => {
    expect(parseDraft(JSON.stringify(ok), NOW)).toMatchObject({ o: { name: "Andrea", weight: 74 }, dob: { y: 1992 }, units: "metric" });
  });
  it("descarta el vencido, el roto, el incompleto y el del futuro", () => {
    expect(parseDraft(JSON.stringify({ ...ok, at: NOW - DRAFT_TTL_MS - 1 }), NOW)).toBeNull();
    expect(parseDraft("{no es json", NOW)).toBeNull();
    expect(parseDraft(JSON.stringify({ ...ok, o: { ...ok.o, weight: null } }), NOW)).toBeNull();
    expect(parseDraft(JSON.stringify({ ...ok, dob: { d: 1, m: null, y: 1990 } }), NOW)).toBeNull();
    expect(parseDraft(JSON.stringify({ ...ok, at: NOW + 3_600_000 }), NOW)).toBeNull();
    expect(parseDraft(null, NOW)).toBeNull();
  });
  it("el registro vuelve a la bienvenida con el borrador (ruta interna válida)", () => {
    expect(safeNext(DRAFT_NEXT)).toBe("/bienvenida?borrador=1");
  });
});

describe("embudo /empezar", () => {
  it("quiz_step acepta 0 a 6 y plan_ready_view no lleva datos personales", () => {
    expect(cleanEvent({ name: "quiz_step", props: { step: 3 } })?.props).toEqual({ step: 3 });
    expect(cleanEvent({ name: "quiz_step", props: { step: 7 } })).toBeNull();
    expect(cleanEvent({ name: "plan_ready_view", props: { goal: "grasa", correo: "a@b.co" } })?.props).toEqual({ goal: "grasa" });
  });
  it("la portada, precios y la versión en inglés llevan primero al plan", () => {
    expect(read("src/app/(marketing)/content.tsx")).toContain('export const SIGNUP = "/empezar";');
    expect(read("src/app/en/content.ts")).toContain('export const SIGNUP_EN = "/empezar?idioma=en";');
    expect(read("src/components/pricing.tsx")).toContain("/empezar?plan=${plan}&pago=${billing}");
    expect(read("src/middleware.ts")).toContain('"/empezar"');
  });
  it("las respuestas nunca van en la URL: solo en localStorage, y se borran al guardar el perfil", () => {
    const w = read("src/app/bienvenida/wizard.tsx");
    expect(w).toContain("saveDraft({ o: { ...o, consent: true }, dob, units, parq, medOk });");
    expect(w.match(/clearDraft\(\)/g)?.length).toBe(3);
    const ready = read("src/app/bienvenida/plan-listo.tsx");
    expect(ready).not.toMatch(/[?&](peso|weight|dob|nombre|name)=/);
  });
  it("el registro que viene del plan no dice 'gratis'", () => {
    const f = read("src/app/(auth)/entrar/login-form.tsx");
    expect(f).toContain('fromPlan ? t("Guarda tu plan")');
  });
});
