import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { ArrowRight, Check, Drop, ShieldCheck } from "@/components/icons";
import { FunnelTracker } from "@/components/analytics";
import { FotoEjemplo } from "@/components/foto-ejemplo";
import { Phone } from "@/components/phone";
import { PLANS } from "@/lib/plans";
import { money } from "@/lib/copy";
import { SOCIOS } from "@/lib/socios";
import { PROMO_ID, firstChargeMinor } from "@/lib/trial";

// 0082: portada del enlace que H2U manda por WhatsApp a cada cliente que compra una botella. Esa persona compró una botella, no
// buscaba un plan de gym: en la primera pantalla entiende qué recibe y que hoy paga $0.
// 30 dic 2026: muestra la app de verdad (la foto de la comida se puede probar aquí mismo) y su botella tiene dónde contar: el
// registro de agua. Un solo botón, siempre a mano, lleva al cuestionario (/h2u/empezar deja la cookie del socio).

export const metadata: Metadata = {
  title: "Tu regalo de H2U: 7 días gratis",
  description: "Tu entreno guiado y las calorías de tu plato con una foto. 7 días gratis con tu compra en H2U.",
  robots: { index: false, follow: false },
};
export const revalidate = 3600;

const H2U = SOCIOS.h2u;
const GO = "/h2u/empezar";
const FULL = PLANS.find((p) => p.id === "entreno")!.price.mes;
const FIRST = firstChargeMinor("entreno", "mes", PROMO_ID) / 100;
const FOOD = PLANS.find((p) => p.nutrition)!.name;

/** Pantallas reales de la app. */
const SCREENS = [
  { src: "/landing/hoy-dic.webp", t: "Abres y ya sabes qué toca", d: "Tu entreno del día, según tu nivel, tu meta y tu tiempo." },
  { src: "/landing/entreno-dic.webp", t: "Cada ejercicio, explicado", d: "Lo ves en movimiento, con tus series, tus repeticiones y tu peso." },
  { src: "/landing/coach-dic.webp", t: "Coach Banana te responde", d: "¿La máquina está ocupada? Le preguntas y te da otra opción." },
  { src: "/landing/progreso-dic.webp", t: "Ves que avanzas", d: "Tu fuerza y tu peso, semana a semana." },
];

const DAYS = [
  { k: "Hoy", t: "Pagas $0", d: "Guardas tu tarjeta y se abre todo, también la comida." },
  { k: "2 días antes", t: "Te avisamos", d: "Te llega un correo con la fecha y el monto." },
  { k: `Día ${H2U.trialDays + 1}`, t: `Primer mes a ${money(FIRST)}`, d: `Luego ${money(FULL)} al mes en Entreno (USD). ¿No es para ti? Cancelas antes y no pagas.` },
];

function Cta({ id, dark = false }: { id: string; dark?: boolean }) {
  return (
    <Link href={GO} prefetch={false} data-cta={`h2u-${id}`} className={`${dark ? "pressable bg-ink text-banana hover:bg-black" : "btn-primary"} flex h-14 w-full items-center justify-center gap-2 rounded-full px-6 text-base font-extrabold`}>
      Activar mis {H2U.trialDays} días gratis <ArrowRight weight="bold" className="size-5" />
    </Link>
  );
}

const H = "text-3xl font-extrabold leading-tight tracking-[-0.02em] text-balance sm:text-4xl";

export default function H2uHome() {
  return (
    <main className="min-h-dvh bg-cream pb-32 text-ink lg:pb-20">
      <FunnelTracker view="page_view" props={{ screen: "h2u" }} />

      {/* 1. El regalo: qué recibe y cuánto paga hoy, sin desplazar. */}
      <section aria-labelledby="h2u-regalo" className="overflow-hidden bg-banana">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 pt-3 sm:px-6">
          <Logo compact />
          <span className="rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-banana">Regalo de {H2U.name}</span>
        </div>
        <div className="mx-auto grid max-w-5xl items-center gap-x-10 px-4 pb-8 sm:px-6 lg:grid-cols-2 lg:pb-12">
          <Image src="/socios/h2u-coach-solo.webp" alt={`Coach Banana con la botella Water H de ${H2U.name}`} width={574} height={775} priority sizes="(min-width: 1024px) 460px, 260px" className="mx-auto w-[min(46vw,200px)] lg:order-2 lg:w-full lg:max-w-[380px]" />
          <div className="text-center lg:text-left">
            <h1 id="h2u-regalo" className="mt-4 text-[2.25rem] font-extrabold leading-[1.05] tracking-[-0.03em] text-balance sm:text-5xl lg:text-6xl">Tu botella viene con {H2U.trialDays} días de entrenador</h1>
            <p className="mx-auto mt-3 max-w-[36ch] text-lg leading-snug text-pretty lg:mx-0 lg:text-xl">Banana Burn te guía en cada entreno y calcula las calorías de tu plato con una foto.</p>
            <p className="mt-4 text-base font-extrabold">Hoy pagas $0</p>
            <div className="mt-5 hidden max-w-sm lg:block"><Cta id="arriba" dark /></div>
          </div>
        </div>
      </section>

      {/* 2. La foto de la comida: se prueba aquí, antes de dejar un dato. */}
      <section aria-labelledby="h2u-foto" className="mx-auto grid max-w-5xl items-center gap-6 px-4 pt-12 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:pt-20">
        <div>
          <h2 id="h2u-foto" className={H}>Tómale una foto a tu plato</h2>
          <p className="mt-3 max-w-[46ch] text-lg leading-relaxed text-body text-pretty">Te preguntamos lo que la foto no muestra, como el aceite, y ves sus calorías, proteína, carbos y grasa. Es un cálculo aproximado.</p>
          <p className="mt-3 text-sm text-muted text-pretty">Incluido en tus {H2U.trialDays} días gratis. Después sigue con el plan {FOOD}.</p>
        </div>
        <FotoEjemplo where="h2u" />
      </section>

      {/* 3. La app por dentro, con capturas reales. */}
      <section aria-labelledby="h2u-app" className="mx-auto max-w-5xl pt-14 lg:pt-20">
        <h2 id="h2u-app" className={`${H} px-4 sm:px-6`}>Así se ve tu entrenador</h2>
        <ul tabIndex={0} aria-label="Pantallas de la app" className="mt-6 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 [scrollbar-width:none] sm:scroll-px-6 sm:px-6 lg:grid lg:grid-cols-4 lg:overflow-visible">
          {SCREENS.map(({ src, t, d }) => (
            <li key={src} className="w-[62vw] max-w-[240px] shrink-0 snap-start lg:w-auto lg:max-w-none">
              <Phone src={src} alt="" sizes="240px" className="w-full" />
              <h3 className="mt-4 text-lg font-extrabold leading-tight text-balance">{t}</h3>
              <p className="mt-1 text-body text-pretty">{d}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* 4. Su botella dentro de la app: el registro de agua es real. */}
      <section aria-labelledby="h2u-agua" className="mx-auto max-w-5xl px-4 pt-12 sm:px-6 lg:pt-20">
        <div className="grid items-center overflow-hidden rounded-[1.75rem] bg-ink text-white sm:grid-cols-[1.2fr_1fr]">
          <div className="p-6 sm:p-10">
            <span className="grid size-12 place-items-center rounded-2xl bg-banana text-ink"><Drop weight="duotone" aria-hidden className="size-7" /></span>
            <h2 id="h2u-agua" className={`mt-4 ${H}`}>Tu botella también suma</h2>
            <p className="mt-3 max-w-[42ch] text-lg leading-relaxed text-white/85 text-pretty">Anotas tu agua con un toque y la ves junto a tus entrenos, tus pasos y tu comida.</p>
          </div>
          <Image src="/socios/h2u-historia.webp" alt="" width={720} height={1273} sizes="(min-width: 640px) 400px, 100vw" className="h-64 w-full object-cover object-[50%_38%] sm:h-full sm:max-h-[380px]" />
        </div>
      </section>

      {/* 5. Los 7 días y el cobro, dichos completos antes de tocar el botón. */}
      <section aria-labelledby="h2u-dias" className="mx-auto max-w-5xl px-4 pt-12 sm:px-6 lg:pt-20">
        <h2 id="h2u-dias" className={H}>Primero pruebas, después decides</h2>
        <ol className="mt-6 grid gap-3 sm:grid-cols-3">
          {DAYS.map(({ k, t, d }, i) => (
            <li key={k} className={`rounded-[1.5rem] p-5 ${i === 0 ? "bg-banana" : "border border-line bg-white"}`}>
              <p className={`text-sm font-bold ${i === 0 ? "text-ink" : "text-muted"}`}>{k}</p>
              <h3 className="mt-1 text-xl font-extrabold leading-tight">{t}</h3>
              <p className={`mt-1.5 text-pretty ${i === 0 ? "text-ink" : "text-body"}`}>{d}</p>
            </li>
          ))}
        </ol>
        <ul className="mt-6 grid gap-2 text-body sm:grid-cols-2">
          <li className="flex items-start gap-2"><Check weight="bold" aria-hidden className="mt-1 size-4 shrink-0 text-peel" />Cancelas en 2 toques desde Mi plan.</li>
          <li className="flex items-start gap-2"><ShieldCheck weight="duotone" aria-hidden className="mt-0.5 size-5 shrink-0 text-peel" />Tu tarjeta la guarda Stripe. Nosotros no vemos su número.</li>
        </ul>
        <div className="mt-8 hidden max-w-sm lg:block"><Cta id="abajo" /></div>
      </section>

      {/* En el teléfono, el botón siempre a mano. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-cream/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        <div className="mx-auto max-w-md"><Cta id="fijo" /></div>
      </div>
    </main>
  );
}
