// #363: la curva de "Tu plan está listo": de su peso de hoy a su meta, en su fecha. Solo con sus números; la forma (un poco
// más rápida al principio y más suave al final) es ilustrativa y la nota lo dice. Sin datos inventados ni promesas.
import { fmtWeight } from "@/lib/i18n/format";
import type { Locale, Units } from "@/lib/i18n/locale";
import type { T } from "@/lib/i18n/t";

const W = 300, H = 118, L = 12, R = 12, TOP = 28, BOT = 24;

/** Puntos de la curva en el lienzo (puro, para las pruebas): y crece hacia abajo. */
export function curveGeometry(from: number, to: number) {
  const x0 = L, x1 = W - R, top = TOP, bottom = H - BOT;
  const mid = (top + bottom) / 2;
  const down = to < from;
  const flat = Math.abs(to - from) < 0.05;
  const y0 = flat ? mid : down ? top : bottom;
  const y1 = flat ? mid : down ? bottom : top;
  const w = x1 - x0;
  const path = `M${x0},${y0} C${x0 + w * 0.3},${y0 + (y1 - y0) * 0.75} ${x0 + w * 0.62},${y1} ${x1},${y1}`;
  return { x0, x1, y0, y1, path, area: `${path} L${x1},${bottom + 8} L${x0},${bottom + 8} Z`, bottom };
}

export function ProgressCurve({ from, to, goalDate, units, locale, t }: { from: number; to: number; goalDate: string; units: Units; locale: Locale; t: T }) {
  const g = curveGeometry(from, to);
  const imperial = units === "imperial";
  const end = new Date(`${goalDate}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short" }).replace(".", "");
  const label = (kg: number) => fmtWeight(kg, units, locale, imperial ? 0 : 1);
  return (
    <figure className="mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" role="img" aria-label={t("De {from} hoy a {to} el {date}", { from: label(from), to: label(to), date: end })}>
        <style>{"@keyframes bbcurve{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}@keyframes bbfade{from{opacity:0}to{opacity:1}}.bb-draw{stroke-dasharray:1;animation:bbcurve 1.1s cubic-bezier(.23,1,.32,1) .25s both}.bb-in{animation:bbfade .5s ease-out 1.1s both}@media (prefers-reduced-motion:reduce){.bb-draw,.bb-in{animation:none}}"}</style>
        <defs>
          <linearGradient id="bbArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFD60A" stopOpacity=".32" />
            <stop offset="1" stopColor="#FFD60A" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={g.x0} x2={g.x1} y1={g.bottom + 8} y2={g.bottom + 8} stroke="rgba(255,255,255,.18)" strokeDasharray="3 5" />
        <path d={g.area} fill="url(#bbArea)" className="bb-in" />
        <path d={g.path} pathLength={1} fill="none" stroke="#FFD60A" strokeWidth={4} strokeLinecap="round" className="bb-draw" />
        <circle cx={g.x0} cy={g.y0} r={6} fill="#1B1505" stroke="#fff" strokeWidth={3} />
        <circle cx={g.x1} cy={g.y1} r={11} fill="#FFD60A" opacity={0.25} className="bb-in" />
        <circle cx={g.x1} cy={g.y1} r={6.5} fill="#FFD60A" stroke="#1B1505" strokeWidth={2.5} className="bb-in" />
        <text x={g.x0} y={g.y0 - 13} fill="rgba(255,255,255,.85)" fontSize={13} fontWeight={700}>{label(from)}</text>
        <text x={g.x1} y={g.y1 + (g.y1 < g.y0 ? -14 : -14)} textAnchor="end" fill="#FFD60A" fontSize={14} fontWeight={800} className="bb-in">{label(to)}</text>
        <text x={g.x0} y={H - 4} fill="rgba(255,255,255,.6)" fontSize={12} fontWeight={600}>{t("Hoy")}</text>
        <text x={g.x1} y={H - 4} textAnchor="end" fill="rgba(255,255,255,.6)" fontSize={12} fontWeight={600}>{end}</text>
      </svg>
      <figcaption className="mt-1 text-xs text-white/55 text-pretty">{t("Proyección con tu plan. Cada cuerpo avanza a su ritmo.")}</figcaption>
    </figure>
  );
}
