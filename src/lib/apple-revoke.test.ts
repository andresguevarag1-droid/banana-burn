import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteAccountData } from "./admin-account";
import { appleClientSecret, appleSignInConfigFrom, revokeApple, saveAppleToken } from "./apple-revoke";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const ENV = { APPLE_TEAM_ID: "TEAM123456", APPLE_SIGNIN_KEY_ID: "KEY1234567", APPLE_SIGNIN_PRIVATE_KEY: pem.replace(/\n/g, "\\n") };
const cfg = appleSignInConfigFrom(ENV)!;
const idToken = (sub: string) => `h.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.f`;

function fakeAdmin(token: string | null) {
  const calls: string[] = [], saved: unknown[] = [];
  const q = (t: string) => { const o = { select: () => o, eq: () => o, in: async () => ({ data: [] }), maybeSingle: async () => ({ data: t === "apple_tokens" && token ? { refresh_token: token } : null }), upsert: async (r: unknown) => { saved.push(r); return { error: null }; } }; return o; };
  const admin = { from: q, storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) }, rpc: async () => ({ error: null }), auth: { admin: { deleteUser: async () => { calls.push("deleteUser"); return { error: null }; } } } };
  return { admin: admin as unknown as SupabaseClient, calls, saved };
}
function mockFetch(calls: string[], res: () => Response) {
  const bodies: URLSearchParams[] = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: URLSearchParams }) => { calls.push(url); bodies.push(init.body); return res(); });
  return bodies;
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("revocar Continuar con Apple", () => {
  it("sin llaves completas no hace nada", async () => {
    expect(appleSignInConfigFrom({ ...ENV, APPLE_SIGNIN_KEY_ID: "" })).toBeNull();
    const calls: string[] = []; mockFetch(calls, () => new Response("{}"));
    expect(await revokeApple(fakeAdmin("tok").admin, "u", null)).toBe("none");
    expect(calls).toEqual([]);
  });
  it("firma un client secret válido para la app", () => {
    const [h, c, s] = appleClientSecret(cfg, 1_800_000_000_000).split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toMatchObject({ alg: "ES256", kid: "KEY1234567" });
    expect(JSON.parse(Buffer.from(c, "base64url").toString())).toEqual({ iss: "TEAM123456", iat: 1_800_000_000, exp: 1_800_000_300, aud: "https://appleid.apple.com", sub: "app.bananaburn" });
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key: createPublicKey(publicKey.export({ type: "spki", format: "pem" })), dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"))).toBe(true);
  });
  it("guarda el token solo si es el Apple de esta cuenta", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const a = fakeAdmin(null); const bodies = mockFetch([], () => Response.json({ refresh_token: "r-token-1", id_token: idToken("ana") }));
    expect(await saveAppleToken(a.admin, "u", "otra", "c1", cfg)).toBe(false);
    expect(a.saved).toEqual([]);
    expect(await saveAppleToken(a.admin, "u", "ana", "c1", cfg)).toBe(true);
    expect(a.saved[0]).toMatchObject({ user_id: "u", refresh_token: "r-token-1" });
    expect(bodies[1].get("grant_type")).toBe("authorization_code");
  });
  it("al borrar la cuenta revoca primero y después borra; si Apple falla, borra igual", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
    for (const status of [200, 500]) {
      const a = fakeAdmin("r-token-1"); const bodies = mockFetch(a.calls, () => new Response(null, { status }));
      expect(await deleteAccountData(a.admin, "u")).toEqual({ ok: true });
      expect(a.calls).toEqual(["https://appleid.apple.com/auth/revoke", "deleteUser"]);
      expect(bodies[0].get("token")).toBe("r-token-1");
    }
  });
});
