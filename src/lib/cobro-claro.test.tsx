// 31 dic 2026: por qué nadie guarda la tarjeta. Desde el 18 dic no llegó ninguna petición a Stripe: se detenían en el formulario.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { emailError, signupReason } from "@/app/(auth)/entrar/validate";
import { cleanEvent } from "@/app/api/track/event";
import { goalError, goalFix, goalPicks, weightHint } from "@/app/bienvenida/goal";
import { PlatoAnuncio } from "@/components/foto-ejemplo";
import { ejemploTotal } from "./foto-ejemplo";
import { cardField } from "./pago-fallo";
import { revisarPasarela } from "./pasarela";
import { countStripeIntents, probeSetupIntent } from "./stripe";

const pay = readFileSync("src/components/pagos/stripe-pay.tsx", "utf8");
const wizard = readFileSync("src/app/bienvenida/wizard.tsx", "utf8");
const env = { STRIPE_SECRET_KEY: "sk_test_x" } as unknown as NodeJS.ProcessEnv;

describe("la tarjeta", () => {
  it("Link va arriba como botón y nunca dentro del formulario", () => {
    expect(pay).toContain('link: "never" } as const');
    expect(pay.match(/wallets: WALLETS/g)).toHaveLength(2);
    expect(pay).toContain('link: inApp ? "never" : "auto"'); expect(pay.match(/options=\{expressOpts\}/g)).toHaveLength(2);
  });
  it("dice qué dato frenó, sin su valor", () => {
    expect(["incomplete_number", "invalid_expiry_year_past", "incomplete_cvc", "incomplete_zip"].map((code) => cardField({ type: "validation_error", code }))).toEqual(["numero", "vencimiento", "codigo", "postal"]);
    expect(cardField({ type: "invalid_request_error" })).toBe("config");
    expect(cleanEvent({ name: "card_step_error", props: { where: "bienvenida", reason: "datos", campo: "codigo" } })?.props).toEqual({ where: "bienvenida", reason: "datos", campo: "codigo" });
    expect(cleanEvent({ name: "card_step_error", props: { where: "bienvenida", reason: "datos", campo: "4242" } })?.props).toEqual({ where: "bienvenida", reason: "datos" });
  });
  it("marca cada etapa", () => {
    expect(cleanEvent({ name: "card_stage", props: { where: "bienvenida", paso: "banco" } })?.props).toEqual({ where: "bienvenida", paso: "banco" });
    expect(cleanEvent({ name: "card_stage", props: { where: "bienvenida", paso: "x" } })).toBeNull();
  });
});

describe("botones que explican qué falta", () => {
  it("el correo", () => {
    expect(emailError("")).toMatch(/Escribe/); expect(emailError("ana.gmail.com")).toMatch(/@/); expect(emailError("ana@gmail.con")).toMatch(/\.com/);
    expect(emailError("ana@x")).toMatch(/bien escrito/); expect(emailError(" Ana@Gmail.com ")).toBeNull(); expect(emailError("ana@empresa.co")).toBeNull();
    for (const m of ["", "ana.gmail.com", "ana@gmail.con", "ana@x"]) expect(signupReason(emailError(m))).toBe("invalid_email");
  });
  it("la autorización se marca y la pantalla va hasta ella", () => { expect(wizard).toContain("data-falta={!o.consent || undefined}"); expect(wizard).toContain('querySelector("[data-falta]")'); });
  it("la primera pantalla del anuncio de la comida muestra el plato con sus calorías", () => {
    expect(renderToStaticMarkup(createElement(PlatoAnuncio))).toContain(String(ejemploTotal(0).kcal));
  });
});

describe("revisión de la pasarela", () => {
  const rows = { data: [{ status: "succeeded" }, { status: "requires_payment_method", last_setup_error: { code: "card_declined", decline_code: "do_not_honor" } }, { status: "canceled", metadata: { kind: "revision" } }] };
  it("cuenta intentos y motivos sin contar las pruebas propias", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(rows)));
    expect(await countStripeIntents("setup_intents", 1, { fetcher, env })).toEqual({ total: 2, ok: 1, errors: ["do_not_honor"] });
  });
  it("la prueba crea y cancela, sin cliente, tarjeta ni monto", async () => {
    const calls: [string, string][] = [];
    const fetcher = async (u: string, i: RequestInit) => { calls.push([u, String(i.body ?? "")]); return new Response(JSON.stringify({ id: "seti_1", status: "requires_payment_method", client_secret: "s" })); };
    expect(await probeSetupIntent({ fetcher, env })).toBe(true);
    expect(calls.map((c) => c[0].split("/v1/")[1])).toEqual(["setup_intents", "setup_intents/seti_1/cancel"]);
    expect(calls[0][1]).not.toMatch(/amount|customer|payment_method=/);
  });
  it("prueba cada 6 horas y una falla no tumba el resumen", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = { countStripeIntents: vi.fn(async () => ({ total: 0, ok: 0, errors: [] as string[] })), probeSetupIntent: vi.fn(async () => true) };
    expect((await revisarPasarela(new Date("2027-01-01T11:05:00Z"), deps)).crea).toBeNull();
    expect((await revisarPasarela(new Date("2027-01-01T12:05:00Z"), deps)).crea).toBe(true);
    const down = { countStripeIntents: vi.fn(async () => { throw new Error("x"); }), probeSetupIntent: vi.fn(async () => { throw new Error("x"); }) };
    expect(await revisarPasarela(new Date("2027-01-01T12:05:00Z"), down)).toMatchObject({ responde: false, crea: false });
  });
});

// 31 dic 2026: una persona del anuncio terminó el cuestionario, tocó "Ver mi plan" 7 veces y no pudo seguir.
describe("el cuestionario no deja a nadie sin salida", () => {
  it("con una condición de salud se puede ver el plan sin afirmar que el médico ya autorizó", () => {
    expect(wizard).not.toContain("Mi médico me autorizó");
    expect(wizard).toContain("Entiendo: voy a hablar con mi médico antes de entrenar");
    expect(wizard).toContain("detente y busca atención médica");
    expect(wizard).toContain('o.level && parqYes ? "principiante" : o.level');
    expect(readFileSync("src/components/readiness.tsx", "utf8").match(/<MedNote/g)).toHaveLength(3);
  });
  it("toda meta que no sirve trae un arreglo de un toque que sí sirve", () => {
    for (const goal of ["grasa", "recomp", "fuerza"] as const) for (const heightCm of [145, 160, 182]) for (let weight = 40; weight <= 160; weight += 3) for (const goalWeight of [40, 55, 70, 100, 170]) {
      const i = { goal, weight, goalWeight, heightCm }, fix = goalFix(i);
      if (goalError(i)) expect(goalError({ ...i, ...fix! })).toBeNull(); else expect(fix).toBeNull();
    }
  });
  it("las metas sugeridas siempre sirven y nunca bajan de un IMC de 20", () => {
    expect(goalPicks({ goal: "grasa", weight: 90, heightCm: 175 })).toEqual([86, 81, 77]);
    expect(goalPicks({ goal: "grasa", weight: 54, heightCm: 165 })).toEqual([54]);
    for (const goal of ["grasa", "recomp", "fuerza"] as const) for (const heightCm of [145, 160, 182]) for (let weight = 40; weight <= 160; weight += 1.5) for (const g of goalPicks({ goal, weight, heightCm })) {
      expect(goalError({ goal, weight, goalWeight: g, heightCm })).toBeNull();
      if (g < weight) expect(g / (heightCm / 100) ** 2).toBeGreaterThanOrEqual(20);
    }
  });
  it("el peso empieza cerca de lo común para la estatura", () => { expect(weightHint(null)).toBe(75); expect(weightHint(160)).toBe(67); expect(weightHint(185)).toBe(89); });
});

// 31 dic 2026: 2 personas llegaron a la tarjeta y se fueron sin tocarla; nadie les había dicho que se pedía.
describe("la tarjeta no llega de sorpresa", () => {
  const plan = readFileSync("src/app/bienvenida/plan-listo.tsx", "utf8"), hoja = readFileSync("src/app/bienvenida/guardar-plan.tsx", "utf8");
  it("el plan y la hoja del correo avisan que se pide tarjeta", () => {
    expect(plan).toContain("Se pide tarjeta. Primer cobro el día 8, con aviso."); expect(hoja).toContain("Después dejas tu tarjeta: hoy no se cobra nada");
  });
  it("hoy, el aviso y el cobro van antes del formulario", () => {
    const i = wizard.indexOf("<ChargeStrip"); expect(i).toBeGreaterThan(0); expect(wizard.indexOf("stripeTrial={!!socio}")).toBeGreaterThan(i);
  });
});
