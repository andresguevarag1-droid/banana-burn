// 1 ene 2027: seguridad y deseo en la pantalla de la tarjeta. Su plan primero, el cobro una vez y la tarjeta en su caja.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlanArriba } from "@/app/bienvenida/plan-arriba";
import { AsiSeCancela, CardBox } from "@/components/pagos/card-box";
import { firstWorkoutOf } from "@/components/pagos/first-workout-card";
import { trustCopy } from "./card-trust";
import { hasTranslation } from "./i18n/t";

const read = (p: string) => readFileSync(p, "utf8");
const wizard = read("src/app/bienvenida/wizard.tsx"), panel = read("src/app/(app)/app/suscripcion/card-panel.tsx"), pay = read("src/components/pagos/stripe-pay.tsx");

describe("pantalla de la tarjeta", () => {
  it("su plan va antes del cobro y de la tarjeta, con sus ejercicios reales", () => {
    expect(wizard.indexOf("<PlanArriba")).toBeLessThan(wizard.indexOf("<ChargeStrip"));
    expect(wizard.indexOf("<ChargeStrip")).toBeLessThan(wizard.indexOf("stripeTrial={!!socio}"));
    const settings = { days: 4, equipment: "casa", level: "principiante", minutes: 45 } as const;
    const h = renderToStaticMarkup(<PlanArriba items={[{ icon: "target", title: "Meta: 78 kg", detail: "" }]} settings={settings} />);
    expect(h).toContain("Meta: 78 kg");
    for (const e of firstWorkoutOf(settings)!.exercises.slice(0, 3)) expect(h).toContain(e.name);
  });
  it("la caja solo cambia la pantalla de la bienvenida y guarda dentro los campos de Stripe", () => {
    expect(renderToStaticMarkup(<CardBox><i /></CardBox>)).toBe("<i></i>");
    const h = renderToStaticMarkup(<CardBox on><i /></CardBox>);
    for (const x of ["Pago seguro", "Hoy no se cobra nada.", "Visa", "Mastercard", "no ve ni guarda"]) expect(h).toContain(x);
    expect(pay.match(/<CardBox on=\{boxed\}><PaymentSlot/g)).toHaveLength(1);
  });
  it("los 2 toques para cancelar se llaman igual que en Mi plan, también en las preguntas", () => {
    const h = renderToStaticMarkup(<AsiSeCancela />), faq = trustCopy().faq.find(([q]) => q === "¿Cómo cancelo?")![1];
    for (const b of ["Cancelar mi plan", "Confirmar cancelación"]) { expect(h).toContain(b); expect(faq).toContain(b); expect(panel).toContain(`{t("${b}")}</button>`); }
    expect(h).not.toContain("<button");
  });
  it("los textos nuevos están en inglés", () => {
    for (const p of ["src/components/pagos/card-box.tsx", "src/app/bienvenida/plan-arriba.tsx"]) for (const [, s] of read(p).matchAll(/\bt\("([^"]+)"\)/g)) expect(hasTranslation("en-US", s), s).toBe(true);
    for (const s of ["7 días gratis con todo, también nutrición", "Cancelas antes y no pagas nada."]) expect(hasTranslation("en-US", s)).toBe(true);
  });
});
