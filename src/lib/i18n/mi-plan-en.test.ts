import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nativePlanView } from "@/app/(app)/app/suscripcion/native-plan";
import { offerTerms } from "@/app/(app)/app/suscripcion/native-offer";
import { trialNudge, progressLine } from "@/lib/copy";
import { PLANS } from "@/lib/plans";
import { planLine } from "@/lib/trial";
import type { Entitlements } from "@/lib/entitlements";
import { hasTranslation, tr } from "./t";

// Mi plan en inglés (#295): ninguna frase de las pantallas de cobro puede quedar en español para quien usa la app en inglés.
const DIR = "src/app/(app)/app/suscripcion/";
const FILES = [
  ...readdirSync(DIR).filter((f) => f.endsWith(".tsx") && !f.includes(".test.")).map((f) => DIR + f),
  "src/components/pricing.tsx", "src/components/beta-notice.tsx", "src/components/card-banner.tsx", "src/lib/copy.ts",
  ...["card-form", "demo-card-form", "retry-pay", "plan-picker"].map((f) => `src/components/pagos/${f}.tsx`),
];
const SPANISH = /[áéíóúñ¿¡]|\b(el|la|los|las|tu|tus|mi|que|para|con|sin|de|del|no|se|una?)\b/i;
const en = tr("en-US");

describe("Mi plan en inglés", () => {
  it.each(FILES)("%s: cada frase tiene traducción", (f) => {
    const src = readFileSync(f, "utf8");
    // Todo texto entre comillas de una llamada a t(…), también con un condicional dentro.
    const inT = [...src.matchAll(/\bt\(((?:[^()"]|"(?:[^"\\]|\\.)*")*)/g)].flatMap((m) => [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]));
    const missing = inT.filter((s) => SPANISH.test(s) && !hasTranslation("en-US", s));
    expect(missing).toEqual([]);
  });

  it.each(FILES.filter((f) => f.startsWith(DIR) || f.includes("pricing") || f.includes("card-banner")))("%s: no queda texto suelto fuera de t()", (f) => {
    const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, "");
    const loose = [...src.matchAll(/(?<![=-])>([^<>{}=;]*[a-záéíóúñ]{2,}[^<>{}=;]*)</g)].map((m) => m[1].trim()).filter((s) => SPANISH.test(s) && !/[()&|]|^,/.test(s));
    expect(loose).toEqual([]);
  });

  it("los planes, los motivos y los estados", () => {
    const reasons = ["manager", "guarantee-panel"].flatMap((f) => [.../REASONS[^=]*= \[([^\]]*)\]/.exec(readFileSync(`${DIR}${f}.tsx`, "utf8"))![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]));
    const labels = [...readFileSync(`${DIR}page.tsx`, "utf8").matchAll(/(?:label|text): "([^"]+)"/g)].map((m) => m[1]);
    const all = [...PLANS.flatMap((p) => [p.name, p.tagline, ...p.feats, ...p.excluded]), ...reasons, ...labels];
    expect(reasons.length).toBeGreaterThan(4);
    expect(all.filter((s) => !hasTranslation("en-US", s))).toEqual([]);
  });

  it("lo que se cobra y cuándo, sin mezclar idiomas y con el español de siempre", () => {
    const p = { plan: "entreno" as const, billing: "mes" as const, price: "$9.99", currency: "USD", freeDays: 7, returning: false };
    const redeem = { entreno: "x", completo: "y" };
    expect(offerTerms(p, redeem).line).toBe("7 días gratis. Después, tu primer mes cuesta $4.99. Desde el segundo mes, $9.99 al mes.");
    expect(offerTerms(p, redeem, en).line).toBe("7 days free. Then your first month is $4.99. From the second month, $9.99 per month.");
    expect(offerTerms({ ...p, freeDays: 0 }, null, en).line).toBe("$9.99 per month, starting today.");
    expect(planLine("completo", "anual", en)).toBe("Training + Nutrition, yearly");
    expect(trialNudge(3, 7, { amount: 4.99, canceled: false }, en).title).toBe("Your $4.99 plan is charged in 3 days");
    expect(progressLine({ workouts: 2, firstKg: 90, lastKg: 89 }, en, (kg) => `${kg} kg`)).toBe("So far: 2 workouts and −1 kg");
    const ent = { app: true, status: "active", fromSubscription: true, access: "subscription", plan: "entreno", renewsAt: "2027-02-01T12:00:00Z" } as Entitlements;
    expect(nativePlanView(ent, () => "February 1, 2027", en)).toMatchObject({ title: "Training", line: "It renews on February 1, 2027." });
  });
});
