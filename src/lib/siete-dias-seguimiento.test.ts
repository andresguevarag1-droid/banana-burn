import { describe, expect, it } from "vitest";
import { cardTrialFocus, cardTrialStep } from "./trial-sequence";
import { firstSteps } from "./primeros-pasos";
import { SIETE_DIAS, sieteDias } from "./email/templates";
import { cardTrialFor } from "./notify-run";
import { tr } from "@/lib/i18n/t";

const start = "2026-12-30T15:00:00.000Z", end = "2027-01-06T15:00:00.000Z";
const trial = { trial_started_at: start, trial_ends_at: end, reminder_sent_at: null, first_charged_at: null };
const at = (h: number) => new Date(Date.parse(start) + h * 36e5);
const step = (h: number, x: object = {}) => cardTrialStep({ trial, live: true, staff: false, tester: false, now: at(h), ...x });

describe("seguimiento de los 7 días gratis con tarjeta", () => {
  it("día 2 y día 4; el día 6 va solo el aviso del cobro", () => {
    expect([step(2), step(25), step(50), step(73), step(121), step(145), step(169)]).toEqual([null, "prueba_d2", null, "prueba_d4", null, null, null]);
  });
  it("nada a quien canceló, ya pagó, es staff o tester", () => {
    expect(step(25, { live: false })).toBeNull();
    expect(step(25, { staff: true })).toBeNull();
    expect(step(25, { tester: true })).toBeNull();
    expect(step(25, { trial: { ...trial, first_charged_at: start } })).toBeNull();
  });
  it("pide una sola cosa: entrenar, la foto o seguir", () => {
    expect(cardTrialFocus({ workouts: 0, meals: 3 })).toBe("entreno");
    expect(cardTrialFocus({ workouts: 1, meals: 0 })).toBe("foto");
    expect(cardTrialFocus({ workouts: 1, meals: 1 })).toBe("seguir");
  });
  it("los correos cumplen el libro de marca, llevan baja y tienen inglés", () => {
    for (const day of [2, 4] as const) for (const focus of ["entreno", "foto", "seguir"] as const) {
      const c = SIETE_DIAS[day][focus], all = [c.subject, c.preheader, c.cta, ...c.paragraphs];
      for (const x of all) { expect(x).not.toMatch(/\bIA\b|inteligencia artificial|banano|garantía|última oportunidad|últimos cupos|·|—|\p{Extended_Pictographic}/iu); expect(tr("en-US")(x)).not.toBe(x); }
      const m = sieteDias({ day, focus, unsubscribe: "https://www.bananaburn.app/baja/x" });
      expect(m.html).toContain("https://www.bananaburn.app/baja/x");
      expect(m.text).toContain(c.paragraphs[0]);
    }
  });
  it("el cron elige solo a quien sigue en prueba, y si falla la lectura no escribe a nadie", async () => {
    const db = (tables: Record<string, unknown[]>, fail?: string) => ({ from: (t: string) => { const q: Record<string, unknown> = {}; for (const m of ["select", "in", "gt"]) q[m] = () => q; q.then = (ok: (v: unknown) => unknown) => Promise.resolve(t === fail ? { data: null, error: { code: "x" } } : { data: tables[t] ?? [], error: null }).then(ok); return q; } }) as never;
    const tables = {
      partner_trials: ["a", "b"].map((user_id) => ({ user_id, ...trial })),
      subscriptions: [{ user_id: "a", status: "trialing", cancel_at_period_end: false }, { user_id: "b", status: "trialing", cancel_at_period_end: true }],
      profiles: [{ id: "a", role: "member" }, { id: "b", role: "member" }], tester_grants: [],
    };
    const users = [{ id: "a" }, { id: "b" }, { id: "c" }], prefs = new Map(users.map((u) => [u.id, { email_reminders: true }])) as never;
    expect([...(await cardTrialFor(db(tables), users, prefs, at(25)))]).toEqual([["a", "prueba_d2"]]);
    expect((await cardTrialFor(db(tables, "subscriptions"), users, prefs, at(25))).size).toBe(0);
    expect((await cardTrialFor(db(tables, "partner_trials"), users, prefs, at(25))).size).toBe(0);
  });
  it("la foto entra en los primeros pasos solo si su plan la trae", () => {
    const s = { keys: [], workouts: 1, weights: 1, coachMessages: 0, push: false, pushSupported: false };
    expect(firstSteps(s).some((x) => x.id === "comida")).toBe(false);
    expect(firstSteps({ ...s, meals: 0 })[1]).toMatchObject({ id: "comida", done: false });
    expect(firstSteps({ ...s, meals: 2 })[1].done).toBe(true);
  });
});
