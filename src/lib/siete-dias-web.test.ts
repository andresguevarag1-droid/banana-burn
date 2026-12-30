import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { payNowNow, webTrialNow } from "./card-required";
import { SOCIOS, trialBlockFor, trialSocio } from "./socios";
import { entitlementsFrom } from "./entitlements";
import { startTrialEvent } from "./meta-pixel";

const before = new Date("2026-12-29T12:00:00Z"), now = new Date("2026-12-30T12:00:00Z");

describe("7 días gratis para toda cuenta nueva (30 dic 2026)", () => {
  it("se paga hoy solo del 1 al 29 de diciembre; desde el 30 vuelven los días gratis", () => {
    expect(payNowNow(before)).toBe(true);
    expect(webTrialNow(before)).toBe(false);
    expect(payNowNow(now)).toBe(false);
    expect(webTrialNow(now)).toBe(true);
  });
  it("sin enlace de socio toca la prueba de la web; con H2U sigue siendo su regalo", () => {
    expect(trialSocio(undefined, before)).toBeNull();
    expect(trialSocio(undefined, now)?.id).toBe("web");
    expect(trialSocio("h2u", now)?.id).toBe("h2u");
    expect(SOCIOS.web.gift).toBe(false);
    expect(SOCIOS.h2u.gift).toBe(true);
    expect(SOCIOS.web.trialDays).toBe(7);
  });
  it("quien ya tuvo un plan o ya usó una prueba no la repite", () => {
    expect(trialBlockFor({ socio: SOCIOS.web, subs: [], hadSocioTrial: false })).toBeNull();
    expect(trialBlockFor({ socio: SOCIOS.web, subs: [{ status: "canceled" }], hadSocioTrial: false })).toBe("ya_tuvo_plan");
    expect(trialBlockFor({ socio: SOCIOS.web, subs: [], hadSocioTrial: true })).toBe("ya_uso_prueba");
  });
  it("con Entreno, la nutrición se abre durante la prueba y se cierra al empezar a pagar", () => {
    const sub = (status: string) => ({ id: 1, user_id: "u", provider: "stripe", status, plan: "entreno", billing: "mes", current_period_end: "2027-01-06T12:00:00Z", cancel_at_period_end: false, created_at: "2026-12-30T10:00:00Z" });
    const ent = (status: string, cancel = false) => entitlementsFrom({ role: "member", profilePlan: "entreno", subs: [{ ...sub(status), cancel_at_period_end: cancel }], comps: [], createdAt: "2026-12-30T09:00:00Z", now } as never);
    expect(ent("trialing").nutrition).toBe(true);
    expect(ent("trialing", true).nutrition).toBe(true); // canceló: sigue con todo hasta el final de sus días gratis
    expect(ent("active").nutrition).toBe(false);
  });
  it("la tarjeta guardada va a Meta como StartTrial, con un id que no choca con el de trial_charges", () => {
    const e = startTrialEvent({ id: "s12", plan: "completo", billing: "mes", amountMinor: 749 });
    expect(e).toMatchObject({ eventId: "trial-s12", value: 7.49 });
    const route = readFileSync("src/app/api/pagos/stripe/prueba/confirmar/route.ts", "utf8");
    expect(route).toContain("reportStartTrial(req, r.startTrial)");
  });
  it("0087: acepta la prueba web, una por tarjeta, y abre la nutrición en la base", () => {
    const sql = readFileSync("supabase/migrations/0087_siete_dias_web.sql", "utf8");
    expect(sql).toContain("'h2u', 'web'");
    expect(sql).toContain("partner_trials_card_any");
    expect(sql).toMatch(/s\.status = 'trialing' and s\.current_period_end > now\(\)/);
  });
});
