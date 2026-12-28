// Recorrido: qué se guarda (y qué nunca) y cómo se lee.
import { describe, expect, it } from "vitest";
import { cleanEvent, cleanId, FUNNEL_EVENTS } from "@/app/api/track/event";
import { toMetaEvent } from "@/lib/meta-pixel";
import { cleanPath, eventLabel, secsText, sourceOf, stageOf, tapOf, visitsOf, type Ev } from "./recorrido";

const b = { tag: "BUTTON", aria: null, href: null, option: false };
describe("privacidad", () => {
  it("rutas sin identificadores ni parámetros", () => {
    expect(cleanPath("/app/comunidad/3f2a9c1e-1111-4222-8333-944455556666?x=1")).toBe("/app/comunidad/:id");
    expect(cleanPath("/c/12345678")).toBe("/c/:id"); expect(cleanPath("/")).toBe("/");
  });
  it("una respuesta nunca dice cuál fue", () => {
    expect(tapOf({ ...b, text: "Mujer", option: true }, "/empezar")).toBe("opción");
    expect(tapOf({ ...b, text: "Sí, uso un GLP-1" }, "/bienvenida")).toBe("botón");
    expect(tapOf({ ...b, text: "Continuar" }, "/bienvenida")).toBe("Continuar");
  });
  it("sin números ni correos; los enlaces por su destino", () => {
    expect(tapOf({ ...b, text: "Guardar 94.5 kg" }, "/app")).toBe("Guardar # kg");
    expect(tapOf({ ...b, text: "ana@correo.com" }, "/app")).toBeNull();
    expect(tapOf({ ...b, tag: "A", text: "Ana Mora", href: "/app/comunidad/ana?x=1" }, "/app")).toBe("enlace /app/comunidad/ana");
    expect(tapOf({ ...b, tag: "A", text: "x", href: "https://wa.me/50688887777" }, "/app")).toBe("enlace a wa.me");
  });
  it("el identificador es al azar y va fuera de los datos del evento", () => {
    for (const x of ["ana@correo.com", "88887777-1", "", 5, "A".repeat(12)]) expect(cleanId(x)).toBeNull();
    expect(cleanId("k3j9x0q2m1zz")).toBe("k3j9x0q2m1zz");
  });
  it("nada de esto va a Meta", () => { for (const n of ["screen_view", "screen_leave", "screen_back", "tap"] as const) expect(toMetaEvent(n, { path: "/pago/checkout" })).toBeNull(); });
});
it("guarda de qué anuncio llegó, aunque sea un número largo", () => {
  const src = sourceOf("?utm_source=ig&utm_campaign=condominio_v2&utm_content=120253857612910704&fbclid=x", "https://l.instagram.com/");
  expect(cleanEvent({ name: "screen_view", props: { path: "/empezar", ...src } })?.props).toEqual({ path: "/empezar", src: "ig", camp: "condominio_v2", ad: "120253857612910704" });
  expect(sourceOf("?fbclid=1", "")).toEqual({ src: "facebook" }); expect(sourceOf("", "https://www.bananaburn.app/")).toEqual({});
});

let id = 0;
const ev = (name: string, sid: string, vid: string, props = {}, user_id: string | null = null, path = "/empezar"): Ev => ({ id: ++id, name, path, user_id, props: { ...props, sid, vid }, created_at: new Date(1_798_000_000_000 + id * 1000).toISOString() });
describe("lectura", () => {
  it("una visita: de dónde, cuánto, hasta dónde; y lo de antes de registrarse queda con su cuenta", () => {
    const vs = visitsOf([ev("screen_view", "s1", "v1", { src: "ig", camp: "c" }), ev("quiz_step", "s1", "v1", { step: 0 }), ev("screen_leave", "s1", "v1", { secs: 12 }), ev("screen_view", "s2", "v1", {}, "u1", "/bienvenida"), ev("card_submit", "s2", "v1", {}, "u1"), ev("screen_view", "s3", "v2")]);
    expect(vs.map((v) => [v.sid, v.userId, v.reached])).toEqual([["s3", null, "Solo miró"], ["s2", "u1", "Tocó pagar"], ["s1", "u1", "Cuestionario"]]);
    expect(vs[2]).toMatchObject({ secs: 12, source: { src: "ig", camp: "c" }, last: "Cuestionario" });
  });
  it("cada evento en palabras", () => {
    expect(eventLabel({ name: "card_step_error", path: null, props: { reason: "conexion" } })).toBe("El pago no pasó: se cayó la conexión");
    expect(eventLabel({ name: "screen_leave", path: "/app/entreno", props: { away: true, secs: 75 } })).toBe("Salió de la app (1 min 15 s en Haciendo el entreno)");
    expect(secsText(3700)).toBe("1 h 1 min"); expect(stageOf(new Set(["set_done", "card_saved"]))).toBe("Pagó o dejó su tarjeta");
    for (const n of FUNNEL_EVENTS) expect(() => eventLabel({ name: n, path: null, props: {} })).not.toThrow();
  });
});
