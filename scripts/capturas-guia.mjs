// Pantallas en inglés que muestra la guía de la app (src/components/guide): modo demo, datos de ejemplo, 780 x 1688 en webp.
//   npm run build && npx next start -p 3210 &   y luego:   node scripts/capturas-guia.mjs [carpeta] [http://localhost:3210]
// Se ocultan los avisos de demo y de prueba, y el nombre de ejemplo pasa a "Sofia". Nada más cambia de lo que pinta la app.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import sharp from "sharp";
const { chromium } = createRequire(import.meta.url)("playwright");

const out = process.argv[2] ?? "public/landing/en";
const base = process.argv[3] ?? "http://localhost:3210";
const SHOTS = { hoy2: "/app", entreno: "/app/entreno?donde=gym", retos: "/app/retos", nutricion: "/app/nutricion", comunidad: "/app/comunidad", progreso: "/app/progreso" };

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
await Promise.all(Object.entries(SHOTS).map(async ([id, path], i) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "en-US", extraHTTPHeaders: { "x-real-ip": `10.45.0.${i + 1}` } });
  await ctx.addCookies([["bb_idioma", "en-US"], ["bb_unidades", "imperial"], ["bb_demo_programa", "no"]].map(([name, value]) => ({ name, value, url: base })));
  const page = await ctx.newPage();
  await page.goto(base + path, { timeout: 30_000 });
  await page.waitForTimeout(2500);
  for (let n = 0; n < 6; n++) { // la bienvenida y los recorridos se saltan como lo haría la persona
    const hit = await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => x.checkVisibility() && /^(Skip|Not now|Got it)$/.test(x.innerText.trim())); b?.click(); return !!b; });
    if (!hit && n > 1) break;
    await page.waitForTimeout(900);
  }
  await page.evaluate(() => {
    document.querySelector('[aria-label="Aviso de demo"]')?.remove();
    document.querySelector('aside[aria-label="Free trial"]')?.remove();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.includes("Andrés")) n.data = n.data.replaceAll("Andrés", "Sofia");
    for (const e of document.querySelectorAll("a, span, div")) if (!e.children.length && e.textContent.trim() === "A") e.textContent = "S"; // inicial del avatar
    scrollTo(0, 0);
  });
  await page.waitForTimeout(2000);
  await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(`${out}/${id}.webp`);
  await ctx.close();
}));
await browser.close();
console.log(`${Object.keys(SHOTS).length} capturas en ${out}`);
