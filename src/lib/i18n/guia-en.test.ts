import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { afterTrialLines, guideSteps, type GuideInput } from "@/lib/guide";
import { LIB_COUNT } from "@/lib/library";
import { hasTranslation, tr } from "./t";

// La guía en inglés: cada frase de cada variante, el diálogo, los dibujos y sus capturas.
const SPANISH = /[áéíóúñ¿¡]|\b(el|la|los|las|tu|tus|mi|que|para|con|sin|de|del|se|una?)\b/i;
const BRAND = /Andrés|gallo pinto/g;
const D = { lastFree: "October 31", firstPaid: "November 1", day: () => "November 20" };
const base: GuideInput = { name: "Andrés", plan: "entreno", nutrition: false, trial: null, charge: null, cardStep: "none", program: null };
const program = { slug: "gluteos-30", title: "Glúteos de acero", mode: "Modo glúteo", welcome: null, habits: ["Camina 8,000 pasos", "Activación de glúteo"], hasTips: true, week: 2, weeks: 6, cover: "ember", icon: "bolt" };
const trial = { beta: false, endsAt: "2026-11-20T12:00:00.000Z", daysLeft: 5 };
const full: GuideInput = { ...base, plan: "completo", nutrition: true };
const free: GuideInput = { ...full, plan: "free", trial };
const charge = { kind: "prueba" as const, phase: "programado" as const, plan: "completo" as const, amount: 7.49, chargeAt: trial.endsAt };
const CASES: GuideInput[] = [base, full, free, { ...base, native: true }, { ...free, native: true }, { ...full, program }, { ...full, program: { ...program, coach: "Coach Platanita", day: 3, days: 30 } }, { ...base, program: { ...program, habits: [], hasTips: false } }, { ...full, trained: true }];

describe("Guía en inglés", () => {
  it("nada queda en español en ninguna variante, larga o corta", () => {
    for (const i of CASES) for (const short of [true, false]) for (const s of guideSteps(i, D, { short, t: tr("en-US") })) {
      const texts = [s.chapter, s.title, s.body, ...s.bullets, s.note ?? "", s.cta?.label ?? "", s.visual.kind === "captura" ? s.visual.alt : ""];
      for (const x of texts) { expect(x.replace(BRAND, "")).not.toMatch(SPANISH); expect(x).not.toMatch(/\{\w+\}/); }
      if (s.visual.kind === "captura") expect(existsSync(`public${s.visual.src.replace("/landing/", "/landing/en/").replace(".png", ".webp")}`)).toBe(true);
    }
  });

  it("los avisos de cobro dicen el mismo monto y la misma fecha que en español", () => {
    const nums = (s: string) => (s.match(/\$?\d+(?:\.\d+)?/g) ?? []).sort();
    for (const beta of [true, false]) for (const c of [null, { ...charge, kind: beta ? "beta" as const : "prueba" as const }, { ...charge, kind: beta ? "beta" as const : "prueba" as const, phase: "cancelado" as const }]) {
      const x = { trial: { ...trial, beta }, charge: c, cardStep: "none" as const };
      const es = afterTrialLines(x, D), en = afterTrialLines(x, D, tr("en-US"));
      expect(en.bullets.length).toBe(es.bullets.length);
      [en.body, ...en.bullets].forEach((l, n) => { expect(nums(l)).toEqual(nums([es.body, ...es.bullets][n])); expect(l).not.toMatch(SPANISH); });
    }
  });

  it.each(["guide-dialog", "guide-provider", "guide-visuals", "open-guide"])("%s: cada frase tiene traducción", (f) => {
    const src = readFileSync(`src/components/guide/${f}.tsx`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, "");
    const all = [...src.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`) as string).filter((s) => /[áéíóúñ¿¡]|^[A-ZÁÉÍÓÚ][\wáéíóúñ:]* [a-záéíóúñ]|^\d+ [a-záéíóúñ]{3}/.test(s) && !/kcal, \d+ g$/.test(s));
    expect(all.filter((s) => !hasTranslation("en-US", s))).toEqual([]);
    expect([...src.matchAll(/(?<![=-])>([^<>{}=;]*[a-záéíóúñ]{2,}[^<>{}=;]*)</g)].map((m) => m[1].trim()).filter((s) => SPANISH.test(s) && !/[()&|]/.test(s))).toEqual([]);
  });

  it("no promete más ejercicios de los que hay", () => expect(LIB_COUNT).toBeGreaterThan(1200));
});
