import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { errorKind, isNetworkCut } from "./error-kind";
import { MIN_GAP_MS, reloadWhenBack } from "./reload-when-back";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("recarga cuando vuelve la conexión (27 dic 2026)", () => {
  it("el error real del 26 dic cuenta como corte de conexión", () => {
    expect(errorKind({ name: "TypeError", message: "network error" })).toBe("offline");
    expect(isNetworkCut({ name: "TypeError", message: "network error" })).toBe(true);
    expect(isNetworkCut({ name: "TypeError", message: "Cannot read properties of null" })).toBe(false);
    expect(isNetworkCut({ message: "Failed to fetch dynamically imported module: /x.js" })).toBe(false);
  });
  it("espera a que vuelva y recarga una sola vez", async () => {
    const reload = vi.fn(); let up = false; const store = mem();
    reloadWhenBack({ ping: async () => up, reload, store, now: () => 1e9 });
    await vi.advanceTimersByTimeAsync(8000);
    expect(reload).not.toHaveBeenCalled();
    up = true;
    await vi.advanceTimersByTimeAsync(20000);
    expect(reload).toHaveBeenCalledTimes(1);
    reloadWhenBack({ ping: async () => true, reload, store, now: () => 1e9 + 5000 });
    await vi.advanceTimersByTimeAsync(20000);
    expect(reload).toHaveBeenCalledTimes(1);
    reloadWhenBack({ ping: async () => true, reload, store, now: () => 1e9 + MIN_GAP_MS + 1 });
    await vi.advanceTimersByTimeAsync(2000);
    expect(reload).toHaveBeenCalledTimes(2);
  });
  it("si la persona sale de la pantalla, no recarga", async () => {
    const reload = vi.fn();
    reloadWhenBack({ ping: async () => true, reload, store: mem(), now: () => 1e9 })();
    await vi.advanceTimersByTimeAsync(20000);
    expect(reload).not.toHaveBeenCalled();
  });
});
