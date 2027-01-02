import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { errorFor } from "@/app/(app)/app/coach/errors";
import { AI_BUSY_MSG } from "@/lib/ai-budget";
import type { Athlete } from "@/lib/athlete";
import { coachSystem, coachSystemBlocks, demoReply, safetyCheck, todayLine } from "@/lib/coach";
import { COACH_PROMPTS, coachPromptMessage } from "@/lib/coach-prompt";
import { quotaLine, resetLabel, resetsToday } from "@/lib/coach-quota";
import { HELP } from "@/lib/emergency";
import { ruleFeedback } from "@/lib/feedback";
import { APP_LOCKED_MSG } from "@/lib/plan-access";
import { hasTranslation, tr } from "./t";

const EN = "en-US" as const, ES = "es-419" as const, t = tr(EN);
const SPANISH = /[áéíóúñ¿¡]|\b(el|la|los|las|tu|tus|que|para|con|sin|de|del|se|una?|llama|al)\b/i;
const OFFICIAL = /Línea (de la Vida|Aquí Estoy|113|024)/g;

describe("urgencias en inglés", () => {
  const HIT: [RegExp, string[]][] = [
    [/You're not alone/, ["I want to kill myself", "im thinking of killing myself", "I’ve been having suicidal thoughts", "I don't want to live anymore", "i dont want to be here anymore", "I want to die", "wish I was dead", "I feel like hurting myself", "thoughts of harming myself", "I keep thinking about ending my life", "self-harm", "I want to cut myself"]],
    [/Stop training now/, ["I have chest pain", "there's a pain in my chest", "my chest feels really tight", "I can't breathe", "I can’t catch my breath", "I passed out after squats", "I almost fainted", "shortness of breath", "my left arm is numb", "pain down my left arm", "heart palpitations"]],
    [/medical care today/, ["severe stomach pain since my shot", "I can't stop throwing up", "can't keep water down", "my eyes look yellow", "yellow skin"]],
  ];
  it("las reconoce aunque la app esté en español, y responde en inglés", () => {
    for (const [re, list] of HIT) for (const q of list) for (const l of [EN, ES]) expect(safetyCheck(q, "US", l), q).toMatch(re);
  });
  it("las frases comunes de entrenamiento no cuentan como urgencia", () => {
    for (const q of ["I don't want to hurt myself doing deadlifts", "how do I squat without hurting myself", "I've been killing myself in the gym and see no results", "should I change chest press for push ups?", "my chest is sore from yesterday", "I want to cut myself some slack today", "this workout almost killed me", "my left arm is weaker than my right", "I hurt my knee", "black out my calendar on Mondays?".replace("black out", "block out"), "how do I breathe during squats"]) expect(safetyCheck(q, "US", EN), q).toBeNull();
  });
  it("quien escribe en español recibe español, también con la app en inglés", () => {
    expect(safetyCheck("no quiero vivir", "CR", EN)).toBe("Gracias por contármelo. No estás solo/a. Si estás en peligro ahora, llama al **911**. También puedes llamar a la **Línea Aquí Estoy (1322)** para hablar con alguien ya. Si quieres, también te escucho aquí.");
    expect(safetyCheck("tengo dolor de pecho", null, EN)).toContain("llama al número de emergencias de tu país");
    expect(safetyCheck("suicide", "US", ES)).toContain("988");
  });
  it("cada país da sus mismos números en los dos idiomas", () => {
    const nums = (s: string) => s.match(/\d[\d ]*\d/g);
    for (const c of [...Object.keys(HELP), null]) for (const [en, es] of [["I want to die", "no quiero vivir"], ["chest pain", "dolor de pecho"], ["yellow eyes", "ojos amarillos"]]) {
      const a = safetyCheck(en, c, EN)!;
      expect(a.replace(OFFICIAL, "")).not.toMatch(SPANISH);
      expect(a).not.toMatch(/\{\w+\}/);
      expect(nums(a)).toEqual(nums(safetyCheck(es, c, ES)!));
    }
  });
});

describe("instrucciones del coach", () => {
  const a = { name: "Ana", dob: "1995-01-01", heightCm: 165, startWeight: 80, currentWeight: 78, goalWeight: 68, goalDate: "2027-03-01", startDate: "2026-10-01", mode: "acelerada", complete: true, trainDays: 4, sex: "f", equipment: "gym", level: "intermedio", minutes: null, glp1: { on: false } } as unknown as Athlete;
  const sys = (l: typeof EN | typeof ES, units: "metric" | "imperial", nutrition = true) => coachSystem(a, [], [], { nutrition }, { locale: l, units });
  it("en inglés responde en inglés, con los nombres de la pantalla y en libras", () => {
    const s = sys(EN, "imperial", false);
    expect(s).toContain("Responde en inglés de Estados Unidos");
    expect(s).not.toContain("Español latino neutro");
    expect(s).toContain('"Mi plan" es "My plan"');
    expect(s).toContain('"peso_actual":172');
    const d = JSON.parse(s.slice(s.lastIndexOf("<datos_atleta>") + 14, s.lastIndexOf("</datos_atleta>")).replace(/\\u003c/g, "<"));
    for (const x of [d.rutina_hoy.nombre, d.ayer, d.manana, ...d.rutina_hoy.ejercicios]) expect(x).not.toMatch(SPANISH);
  });
  it("las reglas de seguridad son las mismas en los dos idiomas", () => {
    const from = (s: string) => s.slice(s.indexOf("Seguridad:"), s.indexOf("<datos_atleta>"));
    for (const n of [true, false]) expect(from(sys(EN, "imperial", n))).toBe(from(sys(ES, "metric", n)));
  });
  it("en español y kg no cambia nada, y las reglas siguen en caché", () => {
    expect(coachSystem(a, [], [], { nutrition: true })).toBe(sys(ES, "metric"));
    expect(sys(ES, "metric")).not.toMatch(/en_libras|inglés/);
    expect(coachSystemBlocks(a, [], [], { nutrition: true }, { locale: EN, units: "imperial" })[0].cache_control).toEqual({ type: "ephemeral" });
  });
});

describe("pantalla del coach en inglés", () => {
  it("saludo, respuestas de ejemplo, comentario del entreno y burbuja", () => {
    const today = { name: "Full body B", exercises: 6, training: true }, y = { name: "Legs", training: true };
    const out = [todayLine({ today, yesterday: y, trainedToday: false }, t), todayLine({ today, yesterday: { ...y, training: false }, trainedToday: false }, t), todayLine({ today, yesterday: y, trainedToday: true }, t), todayLine({ today: { ...today, training: false }, yesterday: y, trainedToday: false }, t),
      ...["swap an exercise", "what should I eat", "my knee hurts", "I'm stuck", "hello"].map((q) => demoReply(q, "Ana", "US", EN)),
      ...[{ prs: ["Bench press", "Squat"], streak: 4, easy: 3, fun: 1 }, { done: 9, total: 12 }, { done: 12, total: 12 }].map((b) => ruleFeedback(b, "Coach Banana", t)),
      ...Object.keys(COACH_PROMPTS).map((k) => coachPromptMessage(k, t)!)];
    expect(new Set(out).size).toBe(out.length);
    for (const s of out) { expect(s).not.toMatch(SPANISH); expect(s).not.toMatch(/\{\w+\}/); }
    expect(coachPromptMessage("bien")).toBe(COACH_PROMPTS.bien.message);
  });
  it("cupo y hora en que se renueva", () => {
    expect(quotaLine({ left: 1, reason: null }, t)?.text).toBe("You have 1 question left today");
    expect(quotaLine({ left: 0, reason: "month" }, t)?.text).toBe("You've used all your questions for this month");
    const now = new Date("2026-10-23T18:00:00Z"), at = "2026-10-24T06:00:00.000Z";
    const en = (z: string, r: "day" | "month" = "day", x = at) => resetLabel(x, r, now, z, EN).replace(/\u202f/g, " ");
    expect(en("America/Costa_Rica")).toBe("at midnight");
    expect(en("America/New_York")).toBe("tomorrow at 2:00 AM");
    expect(en("America/Los_Angeles")).toBe("today at 11:00 PM");
    expect(en("America/Costa_Rica", "month", "2026-11-01T06:00:00.000Z")).toBe("on November 1");
    expect([resetsToday(at, now, "America/Los_Angeles"), resetsToday(at, now, "America/Costa_Rica")]).toEqual([true, false]);
  });
  it("cada error que puede llegar tiene traducción", () => {
    const route = readFileSync("src/app/api/coach/route.ts", "utf8");
    const server = [...route.matchAll(/new Response\("([^"]+)", \{ status: 503/g)].map((m) => m[1]);
    expect(server.length).toBeGreaterThan(2);
    const limit = readFileSync("src/lib/security/limits.ts", "utf8").match(/"coach:chat".*msg: "([^"]+)"/)![1];
    for (const s of [...server, limit, AI_BUSY_MSG, APP_LOCKED_MSG, ...[null, 401, 403, 402, 413, 400, 429, 503, 500].map((x) => errorFor(x).text)]) expect(hasTranslation(EN, s), s).toBe(true);
  });
  it.each(["page", "chat"])("%s: cada frase tiene traducción", (f) => {
    const src = readFileSync(`src/app/(app)/app/coach/${f}.tsx`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, "");
    const all = [...src.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).filter((s) => /[áéíóúñ¿¡]|^[A-ZÁÉÍÓÚ][\wáéíóúñ:]* [a-záéíóúñ]|\{\w+\}/.test(s));
    expect(all.length).toBeGreaterThan(10);
    expect(all.filter((s) => !hasTranslation(EN, s))).toEqual([]);
    expect([...src.matchAll(/>([^<>{}=;()&|]*[a-záéíóúñ]{2,}[^<>{}=;()&|]*)</g)].map((m) => m[1].trim()).filter((s) => SPANISH.test(s))).toEqual([]);
  });
});
