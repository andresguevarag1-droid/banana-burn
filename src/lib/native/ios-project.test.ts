import { join } from "node:path";
// El proyecto de iPhone trae lo que Apple exige (docs/ios/PROGRESO.md, B4, B5 y B12). Sin una clave de permiso, iOS
// cierra la app al abrir la cámara; sin el manifiesto en Resources, App Store Connect rechaza la compilación.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(`ios/App/${p}`, "utf8");
const plist = read("App/Info.plist");
const project = read("App.xcodeproj/project.pbxproj");
const usageOf = (key: string) => new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`).exec(plist)?.[1];

describe("Info.plist", () => {
  const strings = (JSON.parse(read("App/InfoPlist.xcstrings")) as { strings: Record<string, { localizations: Record<"es" | "en", { stringUnit: { value: string } }> }> }).strings;

  it.each([
    "NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "NSPhotoLibraryAddUsageDescription",
    "NSHealthShareUsageDescription", "NSLocationWhenInUseUsageDescription", "NSLocationAlwaysAndWhenInUseUsageDescription",
  ])("%s explica para qué, en español y en inglés", (key) => {
    const es = usageOf(key);
    expect(es?.length ?? 0).toBeGreaterThan(40);
    expect(strings[key].localizations.es.stringUnit.value).toBe(es);
    expect(strings[key].localizations.en.stringUnit.value.length).toBeGreaterThan(40);
    expect(strings[key].localizations.en.stringUnit.value).not.toBe(es);
  });

  it("todo permiso del Info.plist tiene su traducción", () => {
    const keys = [...plist.matchAll(/<key>(NS\w+UsageDescription)<\/key>/g)].map((m) => m[1]).sort();
    // Xcode agrega solo el nombre de la app al abrir el proyecto: se acepta eso y nada más.
    const names = ["CFBundleDisplayName", "CFBundleName"];
    expect(Object.keys(strings).filter((k) => !names.includes(k)).sort()).toEqual(keys);
    if (strings.CFBundleDisplayName) expect(strings.CFBundleDisplayName.localizations.es.stringUnit.value).toBe("Banana Burn");
  });

  it("pide arm64, no armv7", () => {
    expect(plist).toContain("<string>arm64</string>");
    expect(plist).not.toContain("armv7");
  });
});

describe("PrivacyInfo.xcprivacy", () => {
  const privacy = read("App/PrivacyInfo.xcprivacy");
  it("sin rastreo y con las API que la app usa", () => {
    expect(privacy).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>/);
    expect(privacy).not.toMatch(/DataTypeTracking<\/key>\s*<true\/>/);
    for (const reason of ["CA92.1", "C617.1"]) expect(privacy).toContain(`<string>${reason}</string>`);
  });
  it.each(["PrivacyInfo.xcprivacy", "InfoPlist.xcstrings"])("%s va dentro de la app (Resources)", (f) => {
    const phase = /Begin PBXResourcesBuildPhase section([\s\S]*?)End PBXResourcesBuildPhase/.exec(project)?.[1];
    expect(phase).toContain(`${f} in Resources`);
  });
});

it("los recursos de Android no llevan espacios en el nombre (con uno, no compila)", () => {
  const files = readdirSync("android/app/src/main/res", { recursive: true }) as string[];
  expect(files.filter((f) => /\s/.test(f))).toEqual([]);
});

it("AppDelegate le pasa el token de avisos a Capacitor", () => {
  const app = read("App/AppDelegate.swift");
  expect(app).toContain(".capacitorDidRegisterForRemoteNotifications");
  expect(app).toContain(".capacitorDidFailToRegisterForRemoteNotifications");
});

// Capacitor en iOS llama a exit(1) si server.appStartPath no existe dentro de la app, aunque cargue la web remota.
it("la ruta de arranque existe dentro de la app", () => {
  const config = readFileSync(join(process.cwd(), "capacitor.config.ts"), "utf8");
  const start = /appStartPath: "([^"]+)"/.exec(config)?.[1];
  expect(start).toBe("/app");
  expect(existsSync(join(process.cwd(), "native/www", start!))).toBe(true);
});
