import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ fails: false }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => ({}) }));
vi.mock("@/lib/panel-resumen-server", () => ({ loadPanelResumen: async () => { if (st.fails) throw new Error("caída"); return { clientes: 2, mrr: 19.98 }; } }));
vi.mock("@/lib/pasarela", () => ({ revisarPasarela: async () => ({ responde: true, crea: null }) }));
import { GET } from "./route";
const req = (key = "secreto-del-cron-123") => new Request("https://www.bananaburn.app/api/cron/panel", { headers: { authorization: `Bearer ${key}` } });
beforeEach(() => { vi.stubEnv("CRON_SECRET", "secreto-del-cron-123"); st.fails = false; });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("cron del resumen para el dashboard", () => {
  it("sin la llave no responde", async () => expect((await GET(req("otra-llave-cualquiera"))).status).toBe(401));
  it("deja una línea con los totales y no los devuelve por la web", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const r = await GET(req());
    expect(await r.json()).toEqual({ ok: true });
    expect(JSON.parse(String(info.mock.calls[0][0]))).toMatchObject({ kind: "panel", clientes: 2, mrr: 19.98, pasarela: { responde: true } });
  });
  it("si una lectura falla no publica un total incompleto", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {});
    st.fails = true;
    expect((await GET(req())).status).toBe(500);
    expect(info.mock.calls.some((c) => String(c[0]).includes('"kind":"panel"'))).toBe(false);
  });
});
