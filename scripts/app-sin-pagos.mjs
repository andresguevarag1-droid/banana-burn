// Recorre la app con el user agent de la app de iPhone (modo demo, sin Supabase) y falla si queda a la vista un rastro
// de pagos web: Stripe, precios, tarjetas, enlaces a páginas de pago, "beta" o "Instala la app" (App Store 3.1.1 y 2.2).
//   npm run build && npx next start -p 3210 &   y luego:   node scripts/app-sin-pagos.mjs http://localhost:3210
// Con --android revisa la app de Android (Google Play pide lo mismo). En las dos, tampoco se nombra la otra tienda (2.3.10).
// Con --todo muestra todo lo que encuentra sin cortar la lista. Con --web usa un navegador normal (control: debe encontrar pagos).
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const args = process.argv.slice(2);
const base = args.find((a) => a.startsWith("http")) ?? "http://localhost:3210";
const web = args.includes("--web");
const android = args.includes("--android");
const PIXEL = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const UA = web ? `${IPHONE} Version/26.0 Safari/604.1` : android ? `${PIXEL} BananaBurnApp/3 (android)` : `${IPHONE} BananaBurnApp/3 (ios)`;

/** Texto visible prohibido dentro de la app. */
const TEXT = [
  ["precio", /(?:US)?\$\s?\d/],
  ["stripe", /\b(stripe|apple pay|google pay)\b/i],
  ["tarjeta de pago", /\b(tu|la|una|otra|su|sin|con) tarjeta\b|tarjeta de (crédito|débito)/i],
  ["cobro", /\b(se (te )?cobra|cobros?|cobramos|pago único|pagas?\b|primer mes al|50 ?%)/i],
  ["precios", /\b(ver planes|ver precios|más barato|comprar(lo|la)?)\b/i],
  ["beta", /\bbeta\b/i],
  ["navegador", /\b(safari|chrome|navegador|instala(r|la|)? (la )?app|LinkApp|pantalla de inicio)\b/i],
  ["otra tienda", android ? /\b(app store|apple|iphone|ios)\b/i : /\b(google play|play store|android|health connect)\b/i],
];
/** Textos legales (Términos y Privacidad explican los cobros de los dos lados) y frases que no hablan de un pago. */
const LEGAL = /^\/(terminos|privacidad)$/;
const ALLOW = [/^Modo demo/, /^Pagos y cobros$/, /No tienes que comprar nada más/, /ingredientes?.*comprar|comprar.*ingredientes?/i, /compras en la app/i, /Pagos y cobros/, /tarjeta de Hoy/, /tipo de dispositivo/, /primer cobro|No pagas nada|paga el plan anual|Cuenta el cobro del día/];
/** Enlaces que sacan a páginas de venta o de pago web. */
const HREF = /^(https:\/\/(www\.)?bananaburn\.app)?\/(precios|h2u|pago|condominios|en\/pricing|c\/|app\/instalar|admin)|stripe\.com/;

const PAGES = ["/app", "/app/aprende", "/app/coach", "/app/comunidad", "/app/conexiones", "/app/correr", "/app/correr/plan", "/app/correr/tecnica", "/app/ejercicios", "/app/entrenar", "/app/entreno", "/app/glp1", "/app/incluye", "/app/niveles", "/app/novedades", "/app/nutricion", "/app/nutricion/recetas", "/app/perfil", "/app/perfil/bloqueados", "/app/perfil/verificar", "/app/primer-entreno", "/app/progreso", "/app/referidos", "/app/retos", "/app/soporte", "/app/soporte/nuevo", "/app/suscripcion", "/app/temporadas", "/app/afiliados", "/app/instalar", "/entrar", "/empezar", "/bienvenida", "/privacidad", "/terminos", "/precios", "/h2u", "/pago", "/condominios", "/admin", "/"];
const STATES = ["beta", "prueba", "nueva", "fallo", "procesando", "cancelado", "vencida"];

const browser = await chromium.launch();
const found = [];
let visited = 0, ip = 0;
async function visit(ctx, path, tag) {
  const page = await ctx.newPage();
  // Una dirección por pantalla: si no, el freno por IP del middleware responde 429 y la pantalla sale "limpia" sin serlo.
  const n = ++ip; await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.9.${n >> 8}.${n & 255}`, "x-real-ip": `10.9.${n >> 8}.${n & 255}` });
  try {
    const res = await page.goto(base + path, { waitUntil: "load", timeout: 45_000 });
    await page.waitForTimeout(350);
    visited++;
    if ((res?.status() ?? 599) >= 400) found.push({ tag, path, kind: "error", hit: String(res.status()) });
    const { text, links } = await page.evaluate(() => ({
      text: document.body.innerText,
      links: [...document.querySelectorAll("a[href]")].filter((a) => a.checkVisibility()).map((a) => a.getAttribute("href")),
    }));
    if (!LEGAL.test(path)) for (const line of text.split("\n")) if (web || !ALLOW.some((a) => a.test(line.trim()))) for (const [kind, re] of TEXT) if (re.test(line)) { found.push({ tag, path, kind, hit: line.trim().slice(0, 170) }); break; }
    for (const h of new Set(links)) if (HREF.test(h)) found.push({ tag, path, kind: "enlace", hit: h });
    return links;
  } catch (e) { found.push({ tag, path, kind: "error", hit: String(e.message).split("\n")[0] }); return []; } finally { await page.close(); }
}
async function pool(jobs, n = 6) { const it = jobs[Symbol.iterator](); await Promise.all(Array.from({ length: n }, async () => { for (const j of it) await j(); })); }
const context = () => browser.newContext({ userAgent: UA, viewport: { width: 390, height: 844 }, locale: "es-CR" });

const ctx = await context();
const slugs = new Set();
await pool(PAGES.map((p) => async () => { for (const h of await visit(ctx, p, "normal")) if (/^\/app\/(retos|temporadas|aprende)\/[a-z0-9-]+$/.test(h)) slugs.add(h); }));
await pool([...slugs].map((p) => async () => { await visit(ctx, p, "normal"); }));
for (const s of STATES) {
  const c = await context();
  await visit(c, `/app/suscripcion?demo=${s}`, s);
  await pool(["/app", "/app/perfil", "/app/entrenar", "/app/nutricion", "/app/progreso"].map((p) => async () => { await visit(c, p, s); }));
  await c.close();
}
await browser.close();

const uniq = [...new Map(found.map((f) => [`${f.tag}|${f.path.split("?")[0]}|${f.kind}|${f.hit}`, f])).values()];
for (const f of uniq.slice(0, args.includes("--todo") ? undefined : 60)) console.log(`${f.kind.padEnd(16)} ${f.path} [${f.tag}]  ${f.hit}`);
console.log(`\n${visited} pantallas, ${uniq.length} rastros`);
if (web) process.exit(uniq.length ? 0 : 1);
process.exit(uniq.length ? 1 : 0);
