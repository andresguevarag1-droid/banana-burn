import Link from "next/link";
import { ArrowRight, Barbell, Camera, ChatCircleText, ForkKnife, Target, TrendUp, X } from "@/components/icons";
import { Tp } from "@/components/tp";
import { COMPLETO, SIGNUP } from "./content";

// 30 dic 2026: el concepto ("tu entreno y tu comida en una sola app") y los dolores que quita, solo con funciones reales.
// `food`: viene en Entreno + Nutrición; se dice en la tarjeta para no prometerlo en los dos planes.
export const DOLORES: { icon: typeof Barbell; pain: string; fix: string; d: string; food?: boolean }[] = [
  { icon: Camera, pain: "Contar calorías a mano", fix: "Le tomas una foto a tu plato", d: "Te preguntamos por el aceite o la salsa y ves la tabla con calorías, proteína, carbos y grasa. Es un cálculo aproximado.", food: true },
  { icon: Barbell, pain: "Una app para entrenar y otra para comer", fix: "Todo en el mismo lugar", d: "Tu entreno, tus comidas, tu agua, tus pasos y tu peso, juntos y en español.", food: true },
  { icon: Target, pain: "Llegar al gym sin saber qué hacer", fix: "Abres la app y empiezas", d: "Cada ejercicio, con su animación, sus repeticiones y su descanso." },
  { icon: TrendUp, pain: "Usar siempre el mismo peso", fix: "Te dice cuánto cargar", d: "Cuando completas tus series, la próxima vez el peso sube solo." },
  { icon: ChatCircleText, pain: "Pagar un entrenador por sesión", fix: "Coach Banana a cualquier hora", d: "Le preguntas tus dudas de entreno cuando te surgen, sin agendar nada." },
  { icon: ForkKnife, pain: "Apps con comida que no es la tuya", fix: "Registras lo que sí comes", d: "Platos latinos y también comida rápida.", food: true },
];

export function Dolores() {
  return (
    <section id="una-sola-app" aria-labelledby="una-sola-app-t" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6 sm:pt-24">
      <h2 id="una-sola-app-t" className="max-w-3xl text-4xl font-extrabold tracking-[-0.03em] text-ink text-balance sm:text-5xl lg:text-6xl"><Tp>Tu entreno y tu comida, resueltos en una sola app.</Tp></h2>
      <p className="mt-5 max-w-[58ch] text-lg leading-relaxed text-muted text-pretty sm:text-xl">Esto es lo que dejas de hacer.</p>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {DOLORES.map(({ icon: I, pain, fix, d, food }) => (
          <li key={pain} className="rounded-[1.5rem] border border-line bg-white p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-muted"><X weight="bold" aria-hidden className="size-4 shrink-0 text-faint" /><span className="sr-only">Antes: </span><s>{pain}</s></p>
            <div className="mt-3 flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-banana text-ink"><I weight="duotone" aria-hidden className="size-6" /></span>
              <div className="min-w-0">
                <h3 className="text-lg font-extrabold leading-tight text-ink text-balance"><span className="sr-only">Con Banana Burn: </span>{fix}</h3>
                <p className="mt-1 leading-relaxed text-muted text-pretty">{d}</p>
                {food && <p className="mt-2 text-xs font-bold text-ink">En {COMPLETO.name}</p>}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Link href={SIGNUP} data-cta="una-sola-app" className="pressable mt-6 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-8 text-base font-extrabold text-banana shadow-lift hover:bg-black sm:w-auto">Empezar 7 días gratis <ArrowRight weight="bold" className="size-5" /></Link>
      <p className="mt-3 text-sm text-muted text-pretty">Durante los 7 días tienes todo, con cualquier plan. Hoy no se cobra nada.</p>
    </section>
  );
}
