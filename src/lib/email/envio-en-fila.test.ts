import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("./suppression", () => ({ isSuppressed: async () => false }));
import { sendEmail, retryWaitMs, resetSendQueue, SEND_GAP_MS } from "./send";

const msg = { subject: "Hola", html: "<p>Hola</p>", text: "Hola" };
const ok = () => new Response(JSON.stringify({ id: "e1" }), { status: 200 });
const limited = (retry?: string) => new Response("{}", { status: 429, headers: retry ? { "retry-after": retry } : {} });

describe("envío de correos en fila (22 dic 2026, resend_429)", () => {
  beforeEach(() => { vi.useFakeTimers(); resetSendQueue(); vi.stubEnv("RESEND_API_KEY", "re_test"); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("varios correos a la vez salen separados por SEND_GAP_MS", async () => {
    const at: number[] = [];
    vi.stubGlobal("fetch", vi.fn(async () => { at.push(Date.now()); return ok(); }));
    const all = Promise.all([1, 2, 3].map((i) => sendEmail(`a${i}@x.com`, msg)));
    await vi.runAllTimersAsync();
    const r = await all;
    expect(r.every((x) => x.ok)).toBe(true);
    expect(at[1] - at[0]).toBeGreaterThanOrEqual(SEND_GAP_MS);
    expect(at[2] - at[1]).toBeGreaterThanOrEqual(SEND_GAP_MS);
  });

  it("un 429 se reintenta hasta que pasa (no se pierde el correo)", async () => {
    const f = vi.fn().mockResolvedValueOnce(limited("1")).mockResolvedValueOnce(limited()).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", f);
    const p = sendEmail("a@x.com", msg, { idempotencyKey: "k1" });
    await vi.runAllTimersAsync();
    expect((await p).ok).toBe(true);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("después de 3 reintentos con 429 se rinde y lo reporta", async () => {
    const f = vi.fn(async () => limited());
    vi.stubGlobal("fetch", f);
    const p = sendEmail("a@x.com", msg);
    await vi.runAllTimersAsync();
    expect((await p).ok).toBe(false);
    expect(f).toHaveBeenCalledTimes(4);
  });

  it("espera lo que pide Resend, con tope de 10 s", () => {
    expect(retryWaitMs("2", 1)).toBe(2000);
    expect(retryWaitMs("60", 1)).toBe(10_000);
    expect(retryWaitMs(null, 2)).toBe(3000);
  });
});
