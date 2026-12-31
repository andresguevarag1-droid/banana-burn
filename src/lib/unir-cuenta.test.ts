import type { SupabaseClient, User } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MONEY_TABLES, appleOnlySub, isAppleRelay, safeToRemove, signJoin, verifyJoin } from "./unir-cuenta";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const user = (...ids: [string, string][]) => ({ identities: ids.map(([provider, sub]) => ({ provider, identity_data: { sub } })) }) as unknown as User;

const s = vi.hoisted(() => ({ viewer: "", users: {} as Record<string, unknown>, rows: {} as Record<string, unknown[]>, broken: "", profile: {} as Record<string, unknown>, jar: new Map<string, string>(), deleted: [] as unknown[] }));
const admin = {
  from: (t: string) => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: s.profile, error: null }), limit: async () => (s.broken === t ? { data: null, error: { code: "x" } } : { data: s.rows[t] ?? [], error: null }) }; return q; },
  auth: { admin: { getUserById: async (id: string) => ({ data: { user: s.users[id] ?? null } }) } },
} as unknown as SupabaseClient;
vi.mock("@/lib/supabase/server", () => ({ getViewer: async () => (s.viewer ? { id: s.viewer, demo: false } : null), createClient: async () => ({ auth: { getUser: async () => ({ data: { user: s.users[s.viewer] } }) } }) }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => admin }));
vi.mock("@/lib/security/limits", () => ({ hitLimit: async () => ({ ok: true }) }));
vi.mock("@/lib/admin-account", () => ({ deleteAccountData: async (_a: unknown, ...args: unknown[]) => { s.deleted.push(args); return { ok: true }; } }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (s.jar.has(k) ? { value: s.jar.get(k) } : undefined), set: (k: string, v: string) => { if (v) s.jar.set(k, v); else s.jar.delete(k); } }) }));
const { POST } = await import("@/app/api/cuenta/unir/route");
const call = async (body: unknown) => { const r = await POST(new Request("https://x.test/api/cuenta/unir", { method: "POST", body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) } as { status: number; ok: boolean; apple?: boolean }; };

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "secreto-de-prueba");
  Object.assign(s, { viewer: A, users: { [A]: user(["apple", "ap-1"]), [B]: user(["email", "b"]) }, rows: {}, broken: "", profile: { role: "free", plan: "free", blocked_at: null }, jar: new Map(), deleted: [] });
});

describe("unir la cuenta de Apple", () => {
  it("la firma vence, no se puede alterar y no sirve con otro secreto", () => {
    const now = 1_800_000_000_000, tok = signJoin(A, "k", now);
    expect(verifyJoin(tok, "k", now + 60_000)).toBe(A);
    expect(verifyJoin(tok, "k", now + 31 * 60_000)).toBeNull();
    expect(verifyJoin(tok, "otro", now)).toBeNull();
    expect(verifyJoin(tok.replace(A, B), "k", now)).toBeNull();
    for (const bad of [null, "", "a.b", `${tok}.x`]) expect(verifyJoin(bad, "k", now)).toBeNull();
  });
  it("solo cuentas que entran únicamente con Apple", () => {
    expect(appleOnlySub(user(["apple", "1"]))).toBe("1");
    expect(appleOnlySub(user(["apple", "1"], ["email", "2"]))).toBeNull();
    expect(appleOnlySub(user())).toBeNull();
    expect(isAppleRelay("abc@privaterelay.appleid.com")).toBe(true);
    expect(isAppleRelay("privaterelay.appleid.com@gmail.com")).toBe(false);
  });
  it("una sola fila de dinero, un error de la base, un plan o el equipo impiden borrar", async () => {
    expect(await safeToRemove(admin, A)).toBe(true);
    for (const t of MONEY_TABLES) { s.rows = { [t]: [{}] }; expect(await safeToRemove(admin, A), t).toBe(false); s.rows = {}; s.broken = t; expect(await safeToRemove(admin, A), t).toBe(false); s.broken = ""; }
    for (const p of [{ role: "admin", plan: "free" }, { role: "free", plan: "entreno" }, { role: "free", plan: "free", blocked_at: "2026-01-01" }]) { s.profile = p; expect(await safeToRemove(admin, A)).toBe(false); }
  });
  it("camino completo: prepara con la nueva, termina con la de siempre y borra solo la nueva", async () => {
    expect(await call({ paso: "preparar" })).toMatchObject({ ok: true, apple: true });
    s.viewer = B;
    expect(await call({ paso: "terminar", sub: "ap-1" })).toMatchObject({ status: 200, ok: true });
    expect(s.deleted).toEqual([[A, "unir", { keepApple: true }]]);
    expect(await call({ paso: "terminar", sub: "ap-1" })).toMatchObject({ status: 409 }); // un solo uso
  });
  it("no borra: sin preparar, con otro Apple, si la nueva ya pagó o sin cambiar de cuenta", async () => {
    s.viewer = B; expect((await call({ paso: "terminar", sub: "ap-1" })).status).toBe(409);
    s.viewer = A; await call({ paso: "preparar" });
    expect((await call({ paso: "terminar", sub: "ap-1" })).status).toBe(409);
    s.viewer = B; expect((await call({ paso: "terminar", sub: "ap-2" })).status).toBe(409);
    s.rows = { subscriptions: [{}] }; expect((await call({ paso: "terminar", sub: "ap-1" })).status).toBe(409);
    expect(s.deleted).toEqual([]);
  });
  it("con correo y contraseña, o si ya pagó, cambia de cuenta sin preparar ningún borrado", async () => {
    s.viewer = B; expect(await call({ paso: "preparar" })).toMatchObject({ ok: true, apple: false });
    s.viewer = A; s.rows = { payment_events: [{}] }; expect(await call({ paso: "preparar" })).toMatchObject({ ok: true, apple: false });
    expect(s.jar.size).toBe(0);
  });
});
