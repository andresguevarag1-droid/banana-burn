// 30 dic 2026: el log lleva `vis` (parte del id al azar de la visita), `cuenta` y `equipo`, para que el dashboard cuente personas.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ uid: null as string | null, role: "free" }));
vi.mock("@/lib/env", async (orig) => ({ ...(await orig<typeof import("@/lib/env")>()), isSupabaseConfigured: true }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ getAll: () => [], get: () => undefined, set: () => {} }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: async (fn: () => unknown) => { await fn(); } }));
vi.mock("@/lib/supabase/server", () => ({
  STAFF: ["coach", "support", "admin", "superadmin"],
  createClient: async () => ({ auth: { getClaims: async () => ({ data: st.uid ? { claims: { sub: st.uid } } : null }) } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => ({ rpc: async () => ({ data: true, error: null }), from: () => { const q = { select: () => q, eq: () => q, limit: async () => ({ data: [{ role: st.role }], error: null }), insert: async () => ({ error: null }) }; return q; } }),
}));
vi.mock("@/lib/meta-capi", () => ({ sendCapi: async () => {} }));

const VID = "navegador0001", SID = "visitaalazar99";
const logged = async (n: number) => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const { POST } = await import("./route");
  const r = await POST(new Request("http://localhost/api/track", { method: "POST", headers: { "x-real-ip": `10.197.0.${n}`, origin: "http://localhost", "sec-fetch-site": "same-origin" }, body: JSON.stringify({ v: VID, s: SID, name: "screen_view", props: { path: "/app" } }) }));
  expect(r.status).toBe(204);
  return String(info.mock.calls.find((c) => String(c[0]).includes('"kind":"funnel"'))?.[0]);
};
beforeEach(() => { st.uid = null; st.role = "free"; });
afterEach(() => { vi.restoreAllMocks(); });

describe("/api/track: la visita en el log", () => {
  it("sin cuenta: solo parte del id de la visita, nunca el del navegador", async () => {
    const e = JSON.parse(await logged(1));
    expect(e).toMatchObject({ kind: "funnel", event: "screen_view", path: "/app", vis: SID.slice(0, 10) });
    expect(e.cuenta).toBeUndefined(); expect(e.equipo).toBeUndefined(); expect(JSON.stringify(e)).not.toContain(VID);
  });
  it("con cuenta dice que la tiene, sin el id de la persona", async () => {
    st.uid = "persona-1";
    const line = await logged(2);
    expect(JSON.parse(line).cuenta).toBe(true); expect(JSON.parse(line).equipo).toBeUndefined(); expect(line).not.toContain("persona-1");
  });
  it("marca al equipo", async () => { st.uid = "jefe-1"; st.role = "superadmin"; expect(JSON.parse(await logged(3)).equipo).toBe(true); });
});
