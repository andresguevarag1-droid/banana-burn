import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanEvent } from "@/app/api/track/event";

const navigation = vi.hoisted(() => ({ query: "modo=registro" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(navigation.query),
  useRouter: () => ({ replace: () => {}, refresh: () => {} }),
}));
vi.mock("./actions", () => ({ afterSocialSignIn: vi.fn(), confirmAndCheck: vi.fn(), signUpConfirmed: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

const { LoginForm } = await import("./login-form");

describe("registro dentro de Instagram o Facebook (#235)", () => {
  it("sin Google y con el enlace para abrirla en Safari o Chrome; el correo queda primero", () => {
    for (const openIn of ["Safari", "Chrome"] as const) {
      const html = renderToStaticMarkup(<LoginForm configured googleEnabled openIn={openIn} />);
      expect(html).not.toContain("Continuar con Google");
      expect(html).toContain(`¿Prefieres Google? Ábrelo en ${openIn}`);
      expect(html).toContain("Empezar mi prueba gratis");
    }
  });
  it("en el navegador normal, todo igual", () => {
    const html = renderToStaticMarkup(<LoginForm configured googleEnabled />);
    expect(html).toContain("Continuar con Google");
    expect(html).not.toContain("¿Prefieres Google?");
  });
  it("sin Google activo no ofrece abrirla en otro navegador", () => {
    expect(renderToStaticMarkup(<LoginForm configured openIn="Safari" />)).not.toContain("¿Prefieres Google?");
  });
  it("signup_view es un evento permitido y guarda inapp", () => {
    expect(cleanEvent({ name: "signup_view", props: { inapp: true } })).toEqual({ name: "signup_view", props: { inapp: true } });
    expect(cleanEvent({ name: "signup_view", props: { inapp: false } })?.props).toEqual({ inapp: false });
  });
});


describe("login dentro de otra app (#235)", () => {
  it("mantiene correo y contraseña antes del enlace y oculta Google", () => {
    navigation.query = "";
    try {
      for (const openIn of ["Safari", "Chrome"] as const) {
        const html = renderToStaticMarkup(<LoginForm configured googleEnabled openIn={openIn} />);
        expect(html).not.toContain("Continuar con Google");
        expect(html).toContain('type="password"');
        expect(html.indexOf("</form>")).toBeLessThan(html.indexOf("¿Prefieres Google?"));
        expect(html).toContain('aria-expanded="false"');
        expect(html).toContain('data-cta="entrar-google-fuera"');
      }
    } finally { navigation.query = "modo=registro"; }
  });
});

describe("salir sin contraseña (auditoría 10 dic 2026)", () => {
  it("el código por correo es un botón del mismo tamaño, no un enlace de texto", () => {
    const html = renderToStaticMarkup(<LoginForm configured />);
    expect(html).toContain("Sin contraseña, mándame un código");
    // Mismo alto que el botón principal: deja de ser una salida escondida.
    const i = html.indexOf("Sin contraseña, mándame un código");
    expect(html.slice(Math.max(0, i - 700), i)).toContain("btn-ghost w-full h-13");
    expect(html).not.toContain("Prefiero recibir un código por correo");
  });
  it("la pista de la contraseña no asusta", () => {
    expect(renderToStaticMarkup(<LoginForm configured />)).toContain("Una frase que recuerdes sirve.");
  });
});
