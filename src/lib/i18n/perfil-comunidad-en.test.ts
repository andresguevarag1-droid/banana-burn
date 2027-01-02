import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { howToGrow, TIERS } from "@/lib/profile-power";
import { fmtVolume, timeAgo } from "@/lib/community-view";
import { CONSENT_POINTS, DOC_TYPES } from "@/lib/identity";
import { VOICES } from "@/lib/voice";
import { LEVELS } from "@/lib/gamify";
import { insigniaText } from "./content";
import { hasTranslation, tr } from "./t";

// Perfil y comunidad en inglés: ninguna frase de estas pantallas puede quedar en español para quien usa la app en inglés.
const tsx = (d: string) => readdirSync(d, { recursive: true }).map(String).filter((f) => f.endsWith(".tsx") && !f.includes(".test.")).map((f) => `${d}/${f}`);
const FILES = [
  ...tsx("src/app/(app)/app/perfil"), ...tsx("src/app/(app)/app/comunidad"), ...tsx("src/components/perfil"),
  ...["community/flair", "community/avatar", "community/block", "notifications/settings", "post-card", "testers/tester-badge", "voice-picker"].map((f) => `src/components/${f}.tsx`),
  "src/lib/profile-power.ts",
];
const SPANISH = /[áéíóúñ¿¡]|\b(el|la|los|las|tu|tus|mi|que|para|con|sin|de|del|no|se|una?)\b/i;
const en = tr("en-US");

describe("Perfil y comunidad en inglés", () => {
  it.each(FILES)("%s: cada frase tiene traducción", (f) => {
    const src = readFileSync(f, "utf8");
    const inT = [...src.matchAll(/\bt\(((?:[^()"]|"(?:[^"\\]|\\.)*")*)/g)].flatMap((m) => [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]));
    expect(inT.filter((s) => SPANISH.test(s) && !hasTranslation("en-US", s))).toEqual([]);
  });

  it.each(FILES.filter((f) => f.endsWith(".tsx")))("%s: no queda texto suelto fuera de t()", (f) => {
    const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, "");
    const loose = [...src.matchAll(/(?<![=-])>([^<>{}=;]*[a-záéíóúñ]{2,}[^<>{}=;]*)</g)].map((m) => m[1].trim()).filter((s) => SPANISH.test(s) && !/[()&|]|^,/.test(s));
    expect(loose).toEqual([]);
  });

  it("los errores del servidor, el consentimiento, los documentos, las voces y los niveles", () => {
    const errors = ["src/app/actions/community.ts", "src/app/actions/notifications.ts", "src/app/actions/perfil-poder.ts", "src/app/(app)/app/perfil/actions.ts"]
      .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/error: "([^"]+)"/g)].map((m) => m[1]));
    expect(errors.length).toBeGreaterThan(30);
    const all = [...errors, ...CONSENT_POINTS, ...Object.values(DOC_TYPES).flatMap((d) => [d.label, d.hint]), ...VOICES.flatMap((v) => [v.label, v.d, v.sample]), ...TIERS.flatMap((x) => [x.name, x.unlock]), ...LEVELS.map((l) => l.n)];
    expect([...new Set(all)].filter((s) => !hasTranslation("en-US", s))).toEqual([]);
  });

  it("insignias, puntos, volumen y hora, con el español de siempre", () => {
    expect(insigniaText("en-US", "Nivel 4")).toBe("Level 4");
    expect(insigniaText("es-419", "Nivel 4")).toBe("Nivel 4");
    expect(howToGrow({} as never, en)[0].title).toBe("Add Premium programs to your collection");
    expect(howToGrow({} as never)[0].title).toBe("Suma programas Premium a tu colección");
    expect(fmtVolume(7400)).toBe("7.4 t");
    expect(fmtVolume(7400, "imperial")).toBe("16,314 lb");
    const now = new Date("2027-01-02T12:00:00Z");
    expect(timeAgo("2027-01-02T11:59:50Z", now, "en-US")).toBe("now");
    expect(timeAgo("2027-01-02T11:59:50Z", now)).toBe("ahora");
  });
});
