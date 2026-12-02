// #362: tarjeta de otro país desde Instagram/Facebook: antes de salir a la página de pago se ofrece Chrome o Safari.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { browserIntentUrl, detectInstallEnv, inAppOpenIn, payElsewherePath } from "./install-env";
import { cleanEvent } from "@/app/api/track/event";

const IG_ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 358.0.0.30.106 Android";
const IG_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 358.0.0.30.106";

describe("abrir el pago fuera de Instagram", () => {
  it("detecta Instagram en Android (Chrome) y en iPhone (Safari)", () => {
    expect(inAppOpenIn(detectInstallEnv(IG_ANDROID))).toBe("Chrome");
    expect(inAppOpenIn(detectInstallEnv(IG_IOS))).toBe("Safari");
  });
  it("Android abre la misma ruta en el navegador predeterminado (sin forzar uno), con respaldo", () => {
    const url = "https://www.bananaburn.app/entrar?desde=pago&next=%2Fbienvenida";
    const i = browserIntentUrl(url);
    expect(i.startsWith("intent://www.bananaburn.app/entrar?desde=pago&next=%2Fbienvenida#Intent;scheme=https;action=android.intent.action.VIEW;")).toBe(true);
    expect(i).not.toContain("package=");
    expect(i).toContain(`S.browser_fallback_url=${encodeURIComponent(url)};end`);
  });
  it("vuelve a entrar y sigue en la misma pantalla; nunca a otro sitio", () => {
    expect(payElsewherePath("/bienvenida")).toBe("/entrar?desde=pago&next=%2Fbienvenida");
    expect(payElsewherePath("/app/suscripcion")).toBe("/entrar?desde=pago&next=%2Fapp%2Fsuscripcion");
    expect(payElsewherePath("//malo.com")).toBe("/entrar?desde=pago&next=%2Fapp%2Fsuscripcion");
  });
  it("eventos del paso, sin datos personales", () => {
    expect(cleanEvent({ name: "card_browser_ask", props: { where: "bienvenida" } })?.props).toEqual({ where: "bienvenida" });
    expect(cleanEvent({ name: "card_tilopay_go", props: { where: "mi-plan", inapp: true } })?.props).toEqual({ where: "mi-plan", inapp: true });
    expect(cleanEvent({ name: "card_tilopay_go", props: { where: "mi-plan" } })).toBeNull();
  });
  it("el formulario deja seguir aquí y no nombra al procesador", () => {
    const f = readFileSync("src/components/pagos/card-form.tsx", "utf8");
    expect(f).toContain("Pagar aquí de todas formas");
    expect(f).toContain("Para pagar, ábrelo en tu navegador predeterminado");
    const block = f.slice(f.indexOf("{askBrowser ? ("), f.indexOf("Pagar aquí de todas formas"));
    expect(block).not.toMatch(/tilopay|onvo|chrome|safari/i);
  });
  it("la vuelta de la página de pago queda registrada", () => {
    expect(readFileSync("src/app/api/pagos/tilopay/vuelta/route.ts", "utf8").match(/msg: "vuelta"/g)?.length).toBe(2);
  });
});
