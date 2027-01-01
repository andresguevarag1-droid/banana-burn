// Ruta de la foto de comida: permisos, tipo de archivo, límite y errores. La IA va simulada (nunca se llama de verdad).
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ viewer: null as unknown, denied: null as string | null, budget: true, limit: { ok: true } as unknown, create: vi.fn(), usage: vi.fn(), same: true, falta: false, locale: "es-419" }));
vi.mock("@/lib/i18n/server", () => ({ getLocale: async () => m.locale }));
vi.mock("@/lib/permiso-ia-server", () => ({ aiConsentMissing: async () => m.falta }));
vi.mock("@/lib/supabase/server", () => ({ getViewer: async () => m.viewer }));
vi.mock("@/lib/entitlements", () => ({ accessError: async () => m.denied }));
vi.mock("@/lib/security", () => ({ isSameOrigin: () => m.same, clientIp: () => "1", memoryRateLimit: () => true }));
vi.mock("@/lib/security/limits", () => ({ hitLimit: async () => m.limit, tooMany: (r: { error: string }) => Response.json({ ok: false, error: r.error }, { status: 429 }) }));
vi.mock("@/lib/ai-budget", () => ({ AI_BUSY_MSG: "El coach lleno", takeAiBudget: async () => m.budget, addAiUsage: m.usage }));
vi.mock("@anthropic-ai/sdk", () => { class APIError extends Error { status = 500; } class A { static APIError = APIError; messages = { create: m.create }; } return { default: A }; });
import { POST } from "./route";

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
const send = (bytes: Uint8Array | null = JPG) => { const f = new FormData(); if (bytes) f.append("foto", new Blob([bytes as BlobPart]), "x.jpg"); return POST(new Request("http://localhost/api/comida/foto", { method: "POST", body: f })); };
const answer = (o: unknown) => m.create.mockResolvedValue({ content: [{ type: "text", text: typeof o === "string" ? o : JSON.stringify(o) }], usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: "end_turn" });

beforeEach(() => { Object.assign(m, { viewer: { id: "u", demo: false, country: "CR" }, denied: null, budget: true, limit: { ok: true }, same: true, falta: false }); m.create.mockReset(); m.usage.mockReset(); process.env.ANTHROPIC_API_KEY = "prueba"; });

describe("POST /api/comida/foto", () => {
  it("sin sesión 401, sin nutrición 402, otro origen 403: nunca llama a la IA", async () => {
    m.viewer = null; expect((await send()).status).toBe(401);
    m.viewer = { id: "u" }; m.denied = "Viene en Entreno + Nutrición"; expect((await send()).status).toBe(402);
    m.denied = null; m.same = false; expect((await send()).status).toBe(403);
    expect(m.create).not.toHaveBeenCalled();
  });
  it("sin su permiso 403 y la foto no sale hacia el proveedor", async () => {
    m.falta = true; const r = await send(); expect(r.status).toBe(403);
    expect((await r.json()).error).toMatch(/permiso/); expect(m.create).not.toHaveBeenCalled(); expect(m.usage).not.toHaveBeenCalled();
  });
  it("rechaza lo que no es una foto y lo que no trae archivo", async () => {
    expect((await send(new TextEncoder().encode("<svg onload=1>")) ).status).toBe(415);
    expect((await send(null)).status).toBe(400);
    expect(m.create).not.toHaveBeenCalled();
  });
  it("al pasar las 5 del día responde 429 y devuelve la llamada reservada", async () => {
    m.limit = { ok: false, error: "Ya usaste tus 5 fotos" };
    const r = await send(); expect(r.status).toBe(429); expect((await r.json()).error).toMatch(/5 fotos/);
    expect(m.usage).toHaveBeenCalledWith("chat", {}, { refund: true }); expect(m.create).not.toHaveBeenCalled();
  });
  it("devuelve los alimentos con sus macros", async () => {
    answer({ plato: "Pollo", alimentos: [{ nombre: "Pechuga de pollo", gramos: 150, kcal: 248, proteina: 46, carbos: 0, grasa: 5 }] });
    const r = await send(); expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, name: "Pollo", items: [{ ref: "pollo", grams: 150 }] });
    expect(r.headers.get("cache-control")).toBe("no-store");
  });
  it("sin comida 422; respuesta cortada o caída 502 con un mensaje claro", async () => {
    answer({ plato: "", alimentos: [] }); expect((await send()).status).toBe(422);
    vi.spyOn(console, "error").mockImplementation(() => {});
    answer('{"plato":"Po'); expect((await send()).status).toBe(502);
    m.create.mockRejectedValue(new Error("red")); const r = await send(); expect(r.status).toBe(502); expect((await r.json()).error).toMatch(/buscar?|busca/);
  });
});
