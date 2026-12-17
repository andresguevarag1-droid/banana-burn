import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { ArrowRight, Barbell, House, ShieldCheck, Target } from "@/components/icons";
import { FunnelTracker } from "@/components/analytics";
import { PLANS } from "@/lib/plans";
import { money } from "@/lib/copy";
import { SOCIOS } from "@/lib/socios";

// 0082: portada del enlace que H2U manda por WhatsApp a cada cliente que compra una botella. El cliente de H2U compró una
// botella, no buscaba un plan de gym: en una pantalla entiende qué es Banana Burn, qué se pierde si no lo activa y que hoy no
// paga nada. Un solo botón, fijo abajo, lleva al cuestionario (/h2u/empezar deja la cookie del socio). Sin urgencia inventada.
export const metadata: Metadata = {
  title: "Tu regalo de H2U: 7 días gratis",
  description: "Banana Burn te dice qué ejercicio hacer, con cuánto peso y cuántas repeticiones. 7 días gratis con tu compra en H2U.",
  robots: { index: false, follow: false },
};
export const revalidate = 3600;

const H2U = SOCIOS.h2u;
const GO = "/h2u/empezar";
const FULL = PLANS.find((p) => p.id === "entreno")!.price.mes;

const GAINS = [
  { Icon: Target, title: "Un plan según tu nivel y tu meta", body: "Bajar grasa, tonificar o ganar fuerza. Lo armamos a tu medida con lo que nos cuentas de ti." },
  { Icon: Barbell, title: "Cada serie, guiada", body: "Qué máquina, cuánto peso, cuántas repeticiones y cuánto descansar. Sin adivinar." },
  { Icon: House, title: "También en casa", body: "Entrenos de 12 minutos sin equipo para los días que no llegas al gym." },
];

function Cta({ id }: { id: string }) {
  return (
    <Link href={GO} prefetch={false} data-cta={`h2u-${id}`} className="btn-primary flex h-14 w-full items-center justify-center gap-2 text-base font-extrabold">
      Activar mis {H2U.trialDays} días gratis <ArrowRight weight="bold" className="size-5" />
    </Link>
  );
}

export default function H2uHome() {
  return (
    <main className="min-h-dvh bg-cream pb-32 text-ink">
      <FunnelTracker view="page_view" props={{ screen: "h2u" }} />
      <header className="mx-auto flex max-w-md items-center justify-between px-4 pt-3">
        <Logo compact />
        <span className="rounded-full bg-banana-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-banana-ink">Regalo de {H2U.name}</span>
      </header>

      {/* 1. Qué es, en lo que se ve sin desplazar: el coach con la botella, una frase y el botón. */}
      <section className="mx-auto max-w-md px-4 pt-4 text-center">
        <Image src="/socios/h2u-coach.webp" alt={`Coach Banana con la botella Water H de ${H2U.name}`} width={176} height={176} priority className="mx-auto size-44 rounded-[2rem]" />
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-balance">Tu entrenador personal, gratis por {H2U.trialDays} días</h1>
        <p className="mt-2 text-body text-pretty">Banana Burn te dice qué ejercicio hacer, con cuánto peso y cuántas repeticiones. En el gym o en casa, desde tu celular.</p>
        <div className="mt-5"><Cta id="arriba" /></div>
        <p className="mt-2 text-sm font-semibold text-muted">Hoy $0 · Tu plan a tu medida · Cancelas cuando quieras</p>
      </section>

      {/* Lo que te llevas. */}
      <section aria-labelledby="h2u-incluye" className="mx-auto mt-8 max-w-md px-4">
        <h2 id="h2u-incluye" className="text-lg font-extrabold">Lo que activas hoy</h2>
        <ul className="mt-3 space-y-3">
          {GAINS.map(({ Icon, title, body }) => (
            <li key={title} className="flex items-start gap-3 rounded-3xl bg-white p-4 shadow-sm">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-banana-soft text-banana-ink"><Icon weight="duotone" className="size-6" /></span>
              <span><b className="block text-ink">{title}</b><span className="text-sm text-body text-pretty">{body}</span></span>
            </li>
          ))}
        </ul>
      </section>

      {/* 2. Lo que se pierde: sin fecha inventada, solo lo que de verdad pasa sin un plan y lo que vale. */}
      <section aria-labelledby="h2u-pierdes" className="mx-auto mt-8 max-w-md px-4">
        <div className="rounded-[1.75rem] bg-ink p-5 text-white">
          <h2 id="h2u-pierdes" className="text-lg font-extrabold text-balance">Ya cuidas tu hidratación. Falta el plan.</h2>
          <p className="mt-2 text-sm text-white/80 text-pretty">Sin un plan, el gym es adivinar: repites lo mismo, no sabes cuándo subir el peso y lo dejas cuando no ves avance. Con tu botella de {H2U.name} tienes {H2U.trialDays} días para probarlo sin pagar nada.</p>
          <p className="mt-3 text-sm font-bold text-banana">Banana Burn cuesta {money(FULL)} al mes. Tus primeros {H2U.trialDays} días: $0.</p>
        </div>
      </section>

      {/* 3. Confianza, en una línea. */}
      <p className="mx-auto mt-6 flex max-w-md items-start gap-2 px-4 text-sm text-body text-pretty">
        <ShieldCheck weight="duotone" className="mt-0.5 size-5 shrink-0 text-peel" />
        Te avisamos 2 días antes de cualquier cobro. Si no es para ti, cancelas en Mi plan y no pagas nada.
      </p>

      {/* El botón siempre a mano: nada que buscar ni pasos extra. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-cream/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto max-w-md"><Cta id="fijo" /></div>
      </div>
    </main>
  );
}
