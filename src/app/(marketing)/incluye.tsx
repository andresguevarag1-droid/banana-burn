import Link from "next/link";
import { ArrowRight, Check } from "@/components/icons";
import { Tp } from "@/components/tp";
import { cardRequiredNow } from "@/lib/card-required";
import { CHARGE_DAY, NOTICE_DAY } from "@/lib/card-trust";
import { TRIAL_DAYS, money } from "@/lib/copy";
import { LIB_COUNT } from "@/lib/library";
import { promoPrice } from "@/lib/trial";
import { ANIMATED_TECHNIQUES, COMPLETO, ENTRENO, SIGNUP } from "./content";

// 2 ene 2027: toda la oferta junta en un solo bloque (antes estaba repetida en cuatro). Solo lo que la app hace hoy.
// `food`: después de la prueba viene en Entreno + Nutrición, y se dice.
export const INCLUYE: { t: string; food?: boolean }[] = [
  { t: "Tu plan según tu edad, tu peso, tu meta y tus días" },
  { t: "Cuánto peso usar en cada serie, y cuándo subir" },
  { t: `${ANIMATED_TECHNIQUES} técnicas animadas y ${LIB_COUNT.toLocaleString("es-419")} ejercicios explicados` },
  { t: "Coach Banana para tus dudas, a cualquier hora" },
  { t: "Tu primer entreno guiado, aunque empieces de cero" },
  { t: "Entrenos exprés de 10 minutos para días apretados" },
  { t: "Tu fuerza, tu peso, tus medidas y tus fotos" },
  { t: "GPS para correr, retos, niveles y comunidad" },
  { t: "Las calorías de tu plato con una foto", food: true },
  { t: "Tu meta de calorías y proteína, y recetas latinas", food: true },
];

/** Todo lo que entra en los 7 días y lo que se paga, cuándo y cuánto. */
export function Incluye() {
  const card = cardRequiredNow();
  const pay: [string, string, string][] = [
    ["Hoy", "$0", "Entras a todo"],
    [`Día ${NOTICE_DAY}`, "Te avisamos", "Por correo, con la fecha y el monto"],
    [`Día ${CHARGE_DAY}`, money(promoPrice(ENTRENO.id)), `Tu primer mes de ${ENTRENO.name}. Luego ${money(ENTRENO.price.mes)} al mes`],
  ];
  return (
    <section id="que-incluye" aria-labelledby="que-incluye-t" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6 sm:pt-24">
      <div className="rounded-[2.25rem] bg-banana p-6 sm:p-12">
        <h2 id="que-incluye-t" className="max-w-3xl text-4xl font-extrabold tracking-[-0.03em] text-ink text-balance sm:text-5xl lg:text-6xl"><Tp>{`Todo esto es tuyo ${TRIAL_DAYS} días. Hoy pagas $0.`}</Tp></h2>
        <ul className="mt-7 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {INCLUYE.map(({ t, food }) => (
            <li key={t} className="flex items-start gap-3 text-[17px] font-bold leading-snug text-ink">
              <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-ink text-banana"><Check weight="bold" className="size-3.5" /></span>
              <span className="text-pretty">{t}{food && <><span aria-hidden>*</span><span className="sr-only"> (después, en {COMPLETO.name})</span></>}</span>
            </li>
          ))}
        </ul>
        {card && (
          <ol aria-label="Qué pagas y cuándo" className="mt-8 grid gap-px overflow-hidden rounded-[1.5rem] bg-ink/10 sm:grid-cols-3">
            {pay.map(([when, big, d]) => (
              <li key={when} className="flex items-center gap-4 bg-white p-4 sm:block sm:p-5">
                <span className="w-14 shrink-0 text-sm font-bold text-muted">{when}</span>
                <span className="min-w-0"><span className="block text-2xl font-extrabold leading-tight tabular-nums text-ink">{big}</span><span className="block text-sm text-muted text-pretty">{d}</span></span>
              </li>
            ))}
          </ol>
        )}
        <Link href={SIGNUP} data-cta="que-incluye" className="pressable mt-6 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-8 text-base font-extrabold text-banana shadow-lift hover:bg-black sm:w-auto">Empezar {TRIAL_DAYS} días gratis <ArrowRight weight="bold" aria-hidden className="size-5" /></Link>
        <p className="mt-4 text-sm text-ink/80 text-pretty">*Después de la prueba viene en {COMPLETO.name}: {money(promoPrice(COMPLETO.id))} tu primer mes, luego {money(COMPLETO.price.mes)} al mes. {card ? "Si cancelas antes del día " + CHARGE_DAY + ", no pagas nada. " : ""}El descuento del primer mes es una vez por cuenta y no aplica al plan anual.</p>
      </div>
    </section>
  );
}
