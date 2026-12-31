// Permiso antes de enviar datos al proveedor externo (App Store 5.1.2(i)): quién lo necesita y que el servidor lo exija.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ native: true, rows: [] as unknown[], error: null as null | { code: string }, rpcError: null as null | { code: string }, jar: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (m.jar.has(k) ? { value: m.jar.get(k) } : undefined), set: (k: string, v: string) => m.jar.set(k, v) }) }));
vi.mock("@/lib/platform-server", () => ({ isNativeRequest: async () => m.native }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: () => ({ select: () => ({ eq: async () => ({ data: m.rows, error: m.error }) }) }), rpc: async () => ({ error: m.rpcError }) }) }));
import { AI_COPY, AI_WHO, needsAiConsent, stateOfRow } from "./permiso-ia";
import { aiConsentMissing, missingAiConsents, setAiConsent } from "./permiso-ia-server";

const v = { id: "u", demo: false };
const T = "2026-12-31T00:00:00Z";
beforeEach(() => { Object.assign(m, { native: true, rows: [], error: null, rpcError: null }); m.jar.clear(); vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("permiso de datos", () => {
  it("en la app hay que aceptar; en la web solo se bloquea si lo retiró", () => {
    expect([needsAiConsent("sin", true), needsAiConsent("no", true), needsAiConsent("si", true)]).toEqual([true, true, false]);
    expect([needsAiConsent("sin", false), needsAiConsent("no", false), needsAiConsent("si", false)]).toEqual([false, true, false]);
  });
  it("retirado gana aunque antes haya aceptado", () => {
    expect(stateOfRow({ granted_at: T, revoked_at: T })).toBe("no");
    expect(stateOfRow({ granted_at: T, revoked_at: null })).toBe("si");
    expect(stateOfRow(undefined)).toBe("sin");
  });
  it("cada permiso va por separado", async () => {
    m.rows = [{ kind: "coach", granted_at: T, revoked_at: null }];
    expect(await missingAiConsents(v)).toEqual(["foto"]);
  });
  it("si la base falla, en la app se bloquea el envío", async () => {
    m.error = { code: "57014" };
    expect(await aiConsentMissing(v, "coach")).toBe(true);
  });
  it("antes de la migración funciona con la cookie del dispositivo", async () => {
    m.error = { code: "PGRST205" }; m.rpcError = { code: "PGRST202" };
    expect(await aiConsentMissing(v, "foto")).toBe(true);
    expect(await setAiConsent(v, "foto", true)).toBe(true);
    expect(await missingAiConsents(v)).toEqual(["coach"]);
    await setAiConsent(v, "foto", false);
    expect(await aiConsentMissing(v, "foto")).toBe(true);
  });
  it("si no se pudo guardar, no se da por dado", async () => {
    m.rpcError = { code: "57014" };
    expect(await setAiConsent(v, "coach", true)).toBe(false);
    expect(m.jar.size).toBe(0);
  });
  it("la hoja nombra al proveedor y dice que es inteligencia artificial", () => {
    expect(AI_WHO).toMatch(/Anthropic.*inteligencia artificial/);
    for (const c of Object.values(AI_COPY)) expect(c.what && c.not && c.why && c.no).toBeTruthy();
  });
  it.each(["src/app/api/coach/route.ts", "src/app/api/coach/feedback/route.ts", "src/app/api/comida/foto/route.ts"])("%s lo comprueba antes de llamar al proveedor", (f) => {
    const s = readFileSync(f, "utf8");
    expect(s.indexOf("await aiConsentMissing(v,")).toBeGreaterThan(0);
    expect(s.indexOf("await aiConsentMissing(v,")).toBeLessThan(s.indexOf("new Anthropic("));
  });
});
