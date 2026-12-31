import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ links: [] as ({ code: string } | null)[], calls: [] as string[] }));
const token = `h.${Buffer.from(JSON.stringify({ sub: "ap-1" })).toString("base64url")}.f`;
vi.mock("@capgo/capacitor-social-login", () => ({ SocialLogin: { initialize: async () => {}, login: async () => ({ result: { idToken: token, accessToken: { token: "codigo-1" } } }) } }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { linkIdentity: async () => { h.calls.push("link"); return { error: h.links.shift() ?? null }; } } }) }));
const { linkApple } = await import("./auth");
const server = (ok: boolean) => vi.stubGlobal("fetch", async (url: string, i: { body: string }) => { h.calls.push(`${url} ${i.body}`); return new Response("{}", { status: ok ? 200 : 409 }); });
afterEach(() => { h.calls.length = 0; h.links.length = 0; vi.unstubAllGlobals(); });

describe("conectar Apple a la cuenta de siempre", () => {
  it("si ese Apple ya es de la cuenta nueva, la borra y lo conecta", async () => {
    server(true); h.links.push({ code: "identity_already_exists" }, null);
    expect(await linkApple()).toEqual({ ok: true });
    expect(h.calls).toEqual(["link", '/api/cuenta/unir {"paso":"terminar","sub":"ap-1"}', "link", '/api/cuenta/apple {"code":"codigo-1"}']);
  });
  it("con la unión apagada en Supabase no pide borrar nada", async () => {
    server(true); h.links.push({ code: "manual_linking_disabled" });
    expect(await linkApple()).toEqual({ ok: false, canceled: false });
    expect(h.calls).toEqual(["link"]);
  });
  it("si el servidor no permite borrar, no insiste", async () => {
    server(false); h.links.push({ code: "identity_already_exists" });
    expect(await linkApple()).toEqual({ ok: false, canceled: false });
    expect(h.calls).toHaveLength(2);
  });
});
