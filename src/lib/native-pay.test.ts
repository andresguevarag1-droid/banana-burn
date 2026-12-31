import { describe, expect, it } from "vitest";
import { forNativeView, isWebPayApi, mentionsWebPay, nativeRedirect, webPayBlocked } from "./native-pay";
import { NOVEDADES, releasesFor } from "./novedades";
import { guideSteps } from "./guide";
import type { Entitlements } from "./entitlements";
import { nativePlanView } from "@/app/(app)/app/suscripcion/native-plan";

const IOS = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 BananaBurnApp/2 (ios)";
const req = (ua: string) => new Request("https://x.test/api/pagos/stripe", { method: "POST", headers: { "user-agent": ua } });

describe("pagos web fuera de la app", () => {
  it("las páginas de venta, pago, instalar y panel no se abren en la app", () => {
    for (const p of ["/", "/precios", "/h2u", "/h2u/x", "/condominios", "/c/abc", "/en", "/en/pricing", "/pago", "/pago/listo", "/referidor/invitacion", "/admin", "/admin/usuarios", "/app/instalar", "/app/afiliados", "/temporadas/running", "/anuncio/x"]) expect(nativeRedirect(p), p).toBe("/app");
    expect(nativeRedirect("/empezar")).toBe("/entrar?modo=registro");
  });
  it("la app, la entrada y lo legal sí", () => {
    for (const p of ["/app", "/app/suscripcion", "/app/temporadas", "/app/entreno", "/app/glp1", "/app/correr", "/entrar", "/bienvenida", "/privacidad", "/terminos", "/correo", "/enlace", "/r/abc", "/cuenta"]) expect(nativeRedirect(p), p).toBeNull();
  });
  it("bloquea las rutas que inician un cobro; cancelar, quitar la tarjeta y los webhooks no", () => {
    for (const p of ["/api/pagos/stripe", "/api/pagos/stripe/prueba", "/api/pagos/stripe/tarjeta", "/api/retos/comprar", "/api/temporadas/comprar"]) expect(isWebPayApi(p), p).toBe(true);
    for (const p of ["/api/pagos/cancelar", "/api/pagos/tarjeta", "/api/pagos/prueba", "/api/pagos/garantia", "/api/pagos/stripe/webhook", "/api/pagos/stripe/vuelta", "/api/modo-deporte"]) expect(isWebPayApi(p), p).toBe(false);
  });
  it("webPayBlocked: 403 en la app y nada en la web", async () => {
    expect(webPayBlocked(req("Mozilla/5.0 Safari/604.1"))).toBeNull();
    const r = webPayBlocked(req(IOS))!;
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ ok: false, code: "app_nativa" });
  });
  it("forNativeView no cambia ningún permiso", () => {
    const ent = { app: true, nutrition: false, access: "trial", locked: false, plan: "free", cardStep: "trial", card: { active: true }, charge: { phase: "programado" }, annualUpsell: true } as unknown as Entitlements;
    const n = forNativeView(ent);
    expect([n.app, n.nutrition, n.access, n.locked, n.plan]).toEqual([true, false, "trial", false, "free"]);
    expect([n.card, n.charge, n.cardStep, n.annualUpsell]).toEqual([null, null, "none", false]);
  });
  it("las novedades y la guía de la app no hablan de precios ni tarjetas", () => {
    for (const nutrition of [true, false]) {
      const items = releasesFor({ nutrition, plan: nutrition ? "completo" : "entreno", program: true, staff: true, native: true }).flatMap((r) => r.items);
      expect(items.length).toBeGreaterThan(5);
      expect(items.length).toBeLessThan(NOVEDADES.flatMap((r) => r.items).length);
      for (const i of items) { expect(mentionsWebPay(i.title, i.benefit), i.title).toBe(false); expect(i.href).not.toMatch(/suscripcion|admin|instalar/); }
      for (const short of [true, false]) for (const trial of [null, { beta: false, endsAt: "2027-01-10T00:00:00Z", daysLeft: 5 }]) {
        const steps = guideSteps({ native: true, name: "Ana", plan: nutrition ? "completo" : "entreno", nutrition, trial, charge: null, cardStep: "none", program: null }, { lastFree: "x", firstPaid: "y", day: () => "z" }, { short });
        const txt = steps.flatMap((s) => [s.title, s.body, s.note ?? "", ...(s.bullets ?? [])]).join(" ");
        expect(txt).not.toMatch(/\$\d|tarjeta|cobra|Ver planes/);
      }
    }
  });
});

describe("Mi plan en la app", () => {
  const day = (iso: string) => iso.slice(0, 10);
  const base = { plan: "completo", app: true, nutrition: true, access: "subscription", status: "active", fromSubscription: true, renewsAt: "2027-02-01T00:00:00Z", trial: null, charge: null, card: null, locked: false } as unknown as Entitlements;
  it("quien pagó en la web ve su plan, puede cancelarlo y no ve otra compra", () => {
    expect(nativePlanView(base, day)).toMatchObject({ title: "Entreno + Nutrición", active: true, web: true, cancel: "suscripcion", until: "2027-02-01", line: "Se renueva el 2027-02-01." });
  });
  it("ya cancelado: dice hasta cuándo y no ofrece cancelar otra vez", () => {
    expect(nativePlanView({ ...base, status: "canceling", endsAt: "2027-02-01T00:00:00Z" } as Entitlements, day)).toMatchObject({ cancel: null, line: "Cancelaste tu plan. Sigues con acceso hasta el 2027-02-01." });
  });
  it("con el cobro de la web programado puede cancelarlo", () => {
    const e = { ...base, plan: "free", fromSubscription: false, status: "none", access: "trial", trial: { beta: false, endsAt: "2027-01-08T00:00:00Z", daysLeft: 3 }, charge: { phase: "programado", canCancel: true, chargeAt: "2027-01-08T00:00:00Z" } } as unknown as Entitlements;
    expect(nativePlanView(e, day)).toMatchObject({ web: true, cancel: "programado", until: "2027-01-08" });
  });
  it("sin plan", () => {
    expect(nativePlanView({ ...base, plan: "free", app: false, nutrition: false, fromSubscription: false, status: "none", access: "none", renewsAt: undefined } as unknown as Entitlements, day)).toMatchObject({ title: "Sin plan activo", active: false, web: false, cancel: null });
  });
});
