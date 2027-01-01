// Capturas para el App Store: pantallas de la app de iPhone en modo demo (datos de ejemplo, nunca de una persona real)
// sobre el fondo de la marca, en 1320 x 2868 (iPhone grande con Dynamic Island), JPG sin transparencia.
//   npm run build && npx next start -p 3210 &   y luego:   node scripts/capturas-tienda.mjs [carpeta] [http://localhost:3210]
// Se oculta el aviso de demo y el nombre de ejemplo pasa a "Sofía". Nada más cambia de lo que pinta la app.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const out = process.argv[2] ?? "docs/ios/capturas";
const base = process.argv[3] ?? "http://localhost:3210";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 BananaBurnApp/3 (ios)";
const YELLOW = ["#FFD60A", "#1B1505"], INK = ["#1B1505", "#FFD60A"], CREAM = ["#FFF8E3", "#1B1505"];

/** `tap`: botón que se toca antes de la foto. `to`: texto que queda arriba de la pantalla. */
const SHOTS = [
  { id: "1-tecnica", path: "/app/entreno?donde=gym", tap: /^Ver el movimiento/, title: "Coach Banana te explica cada ejercicio", c: YELLOW },
  { id: "2-entreno", path: "/app/entreno?donde=gym", title: "Sabes qué hacer y con cuánto peso", c: INK },
  { id: "3-hoy", path: "/app", title: "Tu entreno de hoy, ya listo", c: CREAM },
  { id: "4-expres", path: "/app/entreno?expres=10", title: "¿Poco tiempo? Entrena en 10 minutos", c: YELLOW },
  { id: "5-comida", path: "/app/nutricion", title: "Tu comida, con números claros", note: "Con el plan Entreno + Nutrición", c: INK },
  { id: "6-coach", path: "/app/coach", title: "Resuelve tus dudas al momento", c: CREAM },
  { id: "7-biblioteca", path: "/app/ejercicios", title: "1,276 ejercicios con pasos en español", c: YELLOW },
];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const frame = (s, png) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{margin:0;box-sizing:border-box}body{width:440px;height:956px;background:${s.c[0]};overflow:hidden;font-family:'Plus Jakarta Sans',sans-serif;color:${s.c[1]};text-align:center}
h1{font-weight:800;font-size:37px;line-height:1.1;letter-spacing:-.025em;text-wrap:balance;padding:0 26px}.t{height:172px;display:flex;flex-direction:column;justify-content:center;gap:10px}p{font-weight:700;font-size:16px;opacity:.85}
.f{width:372px;height:808px;margin:0 auto;border:9px solid ${s.c[0] === "#1B1505" ? "#3A3015" : "#1B1505"};border-radius:54px;overflow:hidden;background:#FFF8E3}img{display:block;width:100%}</style></head><body><div class="t"><h1>${s.title}</h1>${s.note ? `<p>${s.note}</p>` : ""}</div><div class="f"><img src="data:image/png;base64,${png.toString("base64")}"></div></body></html>`;

async function shot(s, i) {
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA, locale: "es-CR", extraHTTPHeaders: { "x-real-ip": `10.44.0.${i + 1}` } });
  const page = await ctx.newPage();
  await page.goto(base + s.path, { timeout: 30_000 });
  await page.waitForTimeout(2000);
  // Recorridos y bienvenida: se saltan como lo haría la persona.
  const skip = async () => { for (let n = 0; n < 5; n++) {
    const hit = await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => x.checkVisibility() && /^(Saltar|Ahora no|Entendido)$/.test(x.innerText.trim())); b?.click(); return !!b; });
    if (!hit) break;
    await page.waitForTimeout(600);
  } };
  await skip();
  await page.waitForTimeout(1200); // al cerrar la bienvenida, Hoy abre su recorrido
  await skip();
  if (s.tap) {
    const ok = await page.evaluate((src) => { const b = [...document.querySelectorAll("button")].filter((x) => new RegExp(src).test(x.innerText.trim())).pop(); b?.click(); return !!b; }, s.tap.source);
    if (!ok) throw new Error(`${s.id}: no encontré el botón ${s.tap}`);
  }
  await page.evaluate(() => {
    document.querySelector('[aria-label="Aviso de demo"]')?.remove();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.includes("Andrés")) n.data = n.data.replaceAll("Andrés", "Sofía");
    for (const e of document.querySelectorAll("a, span, div")) if (!e.children.length && e.textContent.trim() === "A") e.textContent = "S"; // inicial del avatar
    scrollTo(0, 0);
  });
  await page.waitForTimeout(3000);
  const png = await page.screenshot();
  // Mismo origen para que la fuente de la app esté disponible en el marco.
  const fonts = await page.evaluate(() => [...document.styleSheets].flatMap((x) => { try { return [...x.cssRules].filter((r) => r.type === 5).map((r) => r.cssText.replaceAll("url(\"../", `url("${location.origin}/_next/static/`)); } catch { return []; } }).join("\n"));
  const family = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  await page.route("**/marco", (r) => r.fulfill({ contentType: "text/html", body: frame(s, png).replace("<style>", `<style>${fonts}`).replace("'Plus Jakarta Sans',sans-serif", family.replaceAll('"', "'")) }));
  await page.goto(`${base}/marco`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${out}/${s.id}.jpg`, type: "jpeg", quality: 88 });
  await ctx.close();
}
const jobs = SHOTS.map((s, i) => () => shot(s, i))[Symbol.iterator]();
await Promise.all([1, 2, 3].map(async () => { for (const j of jobs) await j(); }));
await browser.close();
console.log(`${SHOTS.length} capturas en ${out}`);
