import Link from "next/link";
import {
  ArrowRight, Barbell, ChartLine, ChatCircleText, Check, House, Lightning, Minus, Play, Trophy, TrendUp, X,
} from "@/components/icons";
import { Tp } from "@/components/tp";
import { GUARANTEE_DAYS } from "@/lib/garantia";
import { PLANS, usd } from "@/lib/plans";
import { promoPrice } from "@/lib/trial";
import { SIGNUP } from "./content";

// 15 dic 2026: la portada explica por qué Banana Burn le gana a lo de siempre (comparación honesta por tipo de opción, sin
// nombrar marcas) y todo lo que entra por el primer mes. Sin precios inventados de terceros ni testimonios.

type Cell = "si" | "no" | "medio";
const COLS = ["Banana Burn", "Entrenador personal", "Rutinas gratis de internet", "Ir al gym sin plan"] as const;
const ROWS: { t: string; c: [Cell, Cell, Cell, Cell] }[] = [
  { t: "Te dice qué ejercicio hacer hoy, según tu nivel", c: ["si", "si", "medio", "no"] },
  { t: "Te dice con cuánto peso y cuántas repeticiones", c: ["si", "si", "no", "no"] },
  { t: "Sube el peso cuando ya estás listo", c: ["si", "si", "no", "no"] },
  { t: "Te muestra cómo se hace cada ejercicio", c: ["si", "si", "medio", "no"] },
  { t: "Te responde a cualquier hora", c: ["si", "no", "no", "no"] },
  { t: "Se adapta a tu gym, tu casa o sin equipo", c: ["si", "si", "medio", "medio"] },
  { t: "Calcula las calorías de tu plato con una foto (en Entreno + Nutrición)", c: ["si", "no", "no", "no"] },
  { t: "Lleva tu progreso de fuerza, peso y medidas", c: ["si", "medio", "no", "no"] },
];
const PRICE_ROW = ["Primer mes", "Se paga por sesión", "Gratis", "Ya pagas la membresía"] as const;

function Mark({ v, strong }: { v: Cell; strong?: boolean }) {
  if (v === "si") return <span className={`mx-auto grid size-7 place-items-center rounded-full ${strong ? "bg-ink text-banana" : "bg-ink/10 text-ink"}`}><Check weight="bold" aria-label="Sí" className="size-4" /></span>;
  if (v === "medio") return <span className="mx-auto grid size-7 place-items-center rounded-full bg-ink/5 text-muted"><Minus weight="bold" aria-label="A medias" className="size-4" /></span>;
  return <span className="mx-auto grid size-7 place-items-center rounded-full bg-ink/5 text-muted/70"><X weight="bold" aria-label="No" className="size-4" /></span>;
}

const H2 = "text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-[-0.03em] text-ink text-balance";

/** Banana Burn frente a las otras formas de entrenar. */
export function Comparison() {
  const first = usd(promoPrice("entreno"));
  return (
    <section id="comparar" aria-labelledby="comparar-t" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6 sm:pt-24">
      <h2 id="comparar-t" className={`${H2} max-w-3xl`}><Tp>Lo que hace un entrenador personal, al precio de una app.</Tp></h2>
      <p className="mt-5 max-w-[58ch] text-lg sm:text-xl text-muted leading-relaxed text-pretty">Una rutina de internet no sabe cuánto levantas. Un entrenador sí, pero se paga por sesión y no está contigo a las 6 de la mañana.</p>
      <div tabIndex={0} role="region" aria-label="Comparación de opciones" className="mt-8 overflow-x-auto rounded-[1.5rem] border border-line bg-white [contain:inline-size] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-banana/50">
        <table className="w-full border-collapse text-[13px] sm:text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-[44%] p-4 text-left font-bold text-muted sm:w-auto"><span className="sr-only">Qué te da</span></th>
              {COLS.map((c, i) => (
                <th key={c} scope="col" className={`px-1.5 py-4 text-center font-extrabold leading-tight sm:p-4 ${i === 3 ? "hidden sm:table-cell " : ""}${i === 0 ? "bg-banana text-ink" : "text-ink/80"}`}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.t} className="border-t border-line">
                <th scope="row" className="p-3 text-left font-semibold text-ink text-pretty sm:p-4">{r.t}</th>
                {r.c.map((v, i) => <td key={i} className={`px-1.5 py-3 sm:p-3 ${i === 3 ? "hidden sm:table-cell " : ""}${i === 0 ? "bg-banana/40" : ""}`}><Mark v={v} strong={i === 0} /></td>)}
              </tr>
            ))}
            <tr className="border-t border-line">
              <th scope="row" className="p-3 text-left font-semibold text-ink sm:p-4">Cuánto cuesta</th>
              {PRICE_ROW.map((p, i) => (
                <td key={p} className={`px-1.5 py-4 text-center font-bold leading-tight sm:p-4 ${i === 3 ? "hidden sm:table-cell " : ""}${i === 0 ? "bg-banana/40 text-ink" : "text-muted"}`}>{i === 0 ? <>{first}<span className="block text-xs font-semibold text-ink/70">luego {usd(PLANS[0].price.mes)} al mes</span></> : p}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted">Comparación general por tipo de opción.</p>
    </section>
  );
}

const STACK: { icon: typeof Check; t: string; d: string }[] = [
  { icon: Barbell, t: "Tu rutina de gym o de casa, hecha para ti", d: "Según tu meta, tu nivel, tus días y el equipo que tienes." },
  { icon: TrendUp, t: "El peso exacto de cada serie", d: "Y sube solo cuando completas tus repeticiones. Así no te estancas." },
  { icon: Play, t: "Cada ejercicio animado", d: "Ves cómo se hace antes de hacerlo, con consejos de técnica." },
  { icon: ChatCircleText, t: "Coach Banana a cualquier hora", d: "Le preguntas tus dudas de entreno, a la hora que sea." },
  { icon: Lightning, t: "Entrenos exprés de 10 a 15 minutos", d: "Para los días apretados, también en casa y sin equipo." },
  { icon: ChartLine, t: "Tu progreso a la vista", d: "Fuerza, peso, medidas y fotos, semana a semana." },
  { icon: House, t: "Agua, pasos y sueño", d: "Todo en el mismo lugar, sin otra app." },
  { icon: Trophy, t: "Niveles, rachas y comunidad", d: "Para que entrenar se vuelva costumbre." },
];

/** Todo lo que entra por el primer mes. */
export function ValueStack() {
  const first = usd(promoPrice("entreno"));
  return (
    <section id="que-incluye" aria-labelledby="que-incluye-t" className="pt-16 sm:pt-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="rounded-[2.25rem] bg-ink p-6 text-white sm:p-12 lg:p-16">
          <p className="w-fit rounded-full bg-banana px-3.5 py-1.5 text-sm font-extrabold text-ink">Tu primer mes: {first}</p>
          <h2 id="que-incluye-t" className="mt-5 max-w-3xl text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-[-0.03em] text-balance"><Tp>
            Todo esto por <span className="text-banana">{first}</span>, menos que una comida fuera.
          </Tp></h2>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STACK.map(({ icon: I, t, d }) => (
              <li key={t} className="rounded-[1.5rem] bg-white/[.06] p-5">
                <I weight="duotone" aria-hidden className="size-7 text-banana" />
                <h3 className="mt-3 text-lg font-extrabold text-balance">{t}</h3>
                <p className="mt-1 leading-relaxed text-white/75 text-pretty">{d}</p>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
            <Link href={SIGNUP} data-cta="que-incluye" className="pressable inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-banana px-8 text-base font-extrabold text-ink shadow-lift sm:w-auto">Crear mi plan <ArrowRight weight="bold" aria-hidden className="size-5" /></Link>
            <p className="text-sm font-semibold text-white/80 text-pretty">Garantía de {GUARANTEE_DAYS} días: si no es para ti, te devolvemos el 100 %. Luego {usd(PLANS[0].price.mes)} al mes y cancelas cuando quieras.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
