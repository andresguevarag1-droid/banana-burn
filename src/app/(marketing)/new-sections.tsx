// Secciones nuevas de la landing (oct 2026): aprender desde cero, Coach Platanita, Temporadas, GPS para correr y la
// oferta del primer mes. Todas muestran capturas REALES de la app (modo demostración). Las que dependen de una función
// que todavía no está publicada se muestran solo cuando su captura existe en public/landing: sin captura, no se dibuja
// nada (nunca un espacio vacío ni una promesa de algo que aún no existe).
import fs from "node:fs";
import { payNowNow } from "@/lib/card-required";
import { GUARANTEE_DAYS } from "@/lib/garantia";
import path from "node:path";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, GraduationCap, Medal, PersonSimpleRun } from "@/components/icons";
import { Phone } from "@/components/phone";
import { COACHES } from "@/lib/coaches";
import { PROMO_PCT, promoPrice } from "@/lib/trial";
import { PLANS } from "@/lib/plans";
import { TRIAL_DAYS, money } from "@/lib/copy";
import { cardRequiredNow } from "@/lib/card-required";
import { SIGNUP } from "./content";
import { SEASON_PRICE_MINOR, SPORTS, SPORT_IDS, T1_START, longDate } from "@/lib/seasons";

const H2 = "text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-[-0.03em] text-ink text-balance";
const LEAD = "mt-5 text-lg sm:text-xl text-muted leading-relaxed text-pretty max-w-[58ch]";

/** ¿Existe la captura? Se revisa al generar la página (la landing es estática). */
export function shot(name: string): string | null {
  try { return fs.existsSync(path.join(process.cwd(), "public", "landing", `${name}.webp`)) ? `/landing/${name}.webp` : null; } catch { return null; }
}

function Points({ items, dark = false, dot = "bg-banana text-ink" }: { items: string[]; dark?: boolean; dot?: string }) {
  return (
    <ul className="mt-6 grid gap-2.5">
      {items.map((t) => (
        <li key={t} className={`flex items-start gap-3 text-[17px] font-semibold ${dark ? "text-white" : "text-ink"}`}>
          <span aria-hidden className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${dot}`}><Check weight="bold" className="size-3.5" /></span>{t}
        </li>
      ))}
    </ul>
  );
}

/** Te enseñamos a entrenar desde cero: el primer entreno guiado y el mini curso. Requiere aprende.webp. */
export function LearnSection() {
  const src = shot("aprende");
  if (!src) return null;
  const plan = shot("plan-ejercicio");
  const second = plan ?? shot("primeros-pasos");
  return (
    <section aria-labelledby="aprende-t" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 sm:pt-24">
      <div className="grid items-center gap-10 lg:grid-cols-[1fr_1fr] lg:gap-14">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-banana px-3.5 py-1.5 text-sm font-extrabold text-ink"><GraduationCap weight="duotone" aria-hidden className="size-4" />Aunque nunca hayas entrenado</p>
          <h2 id="aprende-t" className={`${H2} mt-5`}>Te enseñamos a entrenar desde cero.</h2>
          <p className={LEAD}>Al entrar, Tus primeros pasos te lleva a cada pantalla con un toque, y tu primer entreno es guiado. Antes de cada ejercicio ves tu plan: cuántas series, cuántas repeticiones, dónde lo vas a sentir y cómo hacerlo en 3 pasos. En Aprende a entrenar tienes 10 lecciones de 30 segundos, sin palabras raras.</p>
          <Points items={["Tu plan de cada ejercicio antes de empezar", "Cuánto peso usar y cuánto descansar", "Cómo ver la técnica de cada ejercicio", "Cómo te hace progresar la app"]} />
        </div>
        <div className="relative mx-auto flex w-full max-w-[460px] justify-center gap-4">
          <Phone src={src} alt="Pantalla de Aprende a entrenar en Banana Burn" sizes="240px" className="w-[210px] sm:w-[250px]" />
          {second && <Phone src={second} alt={plan ? "Tu plan en este ejercicio: 3 series, 8 a 10 repeticiones por lado, dónde se siente y cómo hacerlo en 3 pasos" : "Tus primeros pasos en Banana Burn: una lista que te lleva a cada pantalla"} sizes="200px" className="mt-14 hidden w-[200px] sm:block" />}
        </div>
      </div>
    </section>
  );
}

/** Para ellas: programas con Coach Platanita (Pilates en casa 30 días, Banana Girl). Ya publicado. */
export function PlatanitaSection() {
  const a = shot("platanita-entreno");
  const b = shot("platanita-programa");
  if (!a) return null;
  const pl = COACHES.platanita;
  // Donde Platanita es la protagonista, la experiencia se vuelve rosada (decisión del dueño, oct 2026). Variables locales
  // por ahora; los tokens compartidos --color-plat* llegan con el tema rosado de la app.
  const pink = { "--plat": "#FF8FC8", "--plat-soft": "#FFE6F2", "--plat-tint": "#FFF4F9", "--plat-ink": "#B0175E" } as React.CSSProperties;
  return (
    <section aria-labelledby="platanita-t" className="pt-16 sm:pt-24" style={pink}>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid items-center gap-10 overflow-hidden rounded-[2.25rem] bg-[var(--plat)] p-7 sm:p-12 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
          <div>
            <p className="w-fit rounded-full bg-[var(--plat-ink)] px-3.5 py-1.5 text-sm font-extrabold text-white">Para ellas</p>
            <h2 id="platanita-t" className={`${H2} mt-5`}>Conoce a Coach Platanita.</h2>
            <p className={`${LEAD} !text-ink/85`}>En los programas para chicas te acompaña Coach Platanita: te da la bienvenida, te enseña cada ejercicio y te responde en el chat. Glúteos, abdomen, postura y Pilates en casa con poco equipo.</p>
            <Points dot="bg-[var(--plat-ink)] text-white" items={["Pilates en casa en 30 días", "Glúteos y espalda esculpidos", "Ejercicios con técnica guiada por ella"]} />
            <div className="mt-6 flex items-center gap-3 rounded-[1.5rem] bg-[var(--plat-tint)] p-3">
              <Image src={pl.avatar} alt="Coach Platanita" width={64} height={64} sizes="64px" className="size-16 rounded-2xl bg-[var(--plat-soft)] object-cover" />
              <p className="text-sm font-semibold text-ink/80 text-pretty">Coach Platanita aparece cuando eliges un programa para chicas.</p>
            </div>
          </div>
          <div className="relative mx-auto flex w-full max-w-[460px] justify-center gap-4">
            <Phone src={a} alt="Entreno en rosado con Coach Platanita: serie 1 de 3, 10 a 12 repeticiones con 15 kg" sizes="240px" className="w-[200px] sm:w-[250px]" />
            {b && <Phone src={b} alt="Chat con Coach Platanita en Banana Burn" sizes="200px" className="mt-14 hidden w-[200px] sm:block" />}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Temporadas deportivas (Running, Raquetas, Cross Training). Requiere temporadas.webp. */
export function SeasonsSection() {
  const src = shot("temporadas");
  if (!src) return null;
  const SPORTS_LIST: [string, string, string][] = SPORT_IDS.map((id) => [SPORTS[id].name, money(SEASON_PRICE_MINOR[id] / 100), SPORTS[id].tagline]);
  return (
    <section aria-labelledby="temporadas-t" className="pt-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="relative overflow-hidden rounded-[2.25rem] bg-ink p-7 text-white sm:p-12 lg:p-16">
          <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-banana px-3.5 py-1.5 text-sm font-extrabold text-ink"><Medal weight="duotone" aria-hidden className="size-4" />Nuevo: Temporadas</p>
              <h2 id="temporadas-t" className="mt-5 text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-[-0.03em] text-balance">Entrena para <span className="text-banana">tu deporte</span>.</h2>
              <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-white/80 text-pretty">8 semanas en las que toda la app se enfoca en tu deporte: tus entrenamientos, tus consejos y tu coach con su ropa de deporte. Cada temporada llega mejorada con lo que más gustó en la anterior.</p>
              <ul className="mt-8 grid gap-3">
                {SPORTS_LIST.map(([t, p, d]) => (
                  <li key={t} className="flex items-start justify-between gap-4 rounded-[1.25rem] bg-white/[.06] p-4">
                    <span><span className="block text-lg font-extrabold">{t}</span><span className="block text-sm text-white/70 text-pretty">{d}</span></span>
                    <span className="shrink-0 text-right"><span className="block text-xl font-extrabold tabular-nums text-banana">{p}</span><span className="block text-xs text-white/60">pago único</span></span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-sm font-semibold text-banana">Los planes anuales incluyen 1 temporada gratis. Temporada 1: desde el {longDate(T1_START)}.</p>
              <Link href="/temporadas" data-cta="temporadas" className="tap mt-5 inline-flex items-center gap-2 font-bold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white">Ver las temporadas <ArrowRight weight="bold" className="size-4" /></Link>
            </div>
            <div className="relative mx-auto flex w-full max-w-[460px] justify-center gap-4">
              <Phone src={src} alt="Temporadas deportivas en Banana Burn" sizes="240px" className="w-[230px] sm:w-[250px]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Banana Run: GPS, plan de carrera y modo carrera. Requiere running-hub.webp (o correr.webp). */
export function RunSection() {
  const src = shot("running-hub") ?? shot("correr");
  const second = shot("running-guiada");
  if (!src) return null;
  return (
    <section aria-labelledby="correr-t" className="mx-auto max-w-6xl px-4 pt-24 sm:px-6">
      <div className="grid items-center gap-10 lg:grid-cols-[1fr_1fr] lg:gap-14">
        <div className="order-2 lg:order-1 mx-auto flex w-full max-w-[480px] items-end justify-center gap-4">
          <Phone src={src} alt="Banana Run: empieza tu carrera con GPS" sizes="250px" className="w-[220px] sm:w-[240px]" />
          {second && <Phone src={second} alt="Modo carrera: tu ritmo contra el objetivo, km por km" sizes="200px" className="mb-10 hidden w-[190px] sm:block" />}
        </div>
        <div className="order-1 lg:order-2">
          <p className="inline-flex items-center gap-2 rounded-full bg-banana px-3.5 py-1.5 text-sm font-extrabold text-ink"><PersonSimpleRun weight="duotone" aria-hidden className="size-4" />Banana Run</p>
          <h2 id="correr-t" className={`${H2} mt-5`}>Corre más rápido y sin lesiones.</h2>
          <p className={LEAD}>Registra tus carreras con el GPS de tu teléfono. Con la Temporada Running: tu plan de carrera semana a semana, tus ritmos, sesiones guiadas con voz y tu tabla de ritmos para el día de la carrera.</p>
          <ul className="mt-6 space-y-2 text-ink">{["Para 5K, 10K, 21K, 42K o trail", "Se acomoda a tu club o tu entrenador", "Fuerza en casa o en el gimnasio que no choca con tus carreras"].map((x) => <li key={x} className="flex gap-2"><Check weight="bold" className="mt-1 size-4 shrink-0" />{x}</li>)}</ul>
          <Link href="/running" data-cta="running" className="tap mt-6 inline-flex items-center gap-2 font-bold text-ink underline decoration-line decoration-2 underline-offset-4 hover:decoration-ink">Conoce Banana Run <ArrowRight weight="bold" className="size-4" /></Link>
        </div>
      </div>
    </section>
  );
}

/** Oferta del primer mes: 50 % menos si dejas tu tarjeta lista. Condiciones dichas claras, sin urgencia falsa. */
export function OfferBand() {
  const src = shot("oferta");
  const [entreno, completo] = PLANS;
  return (
    <section aria-labelledby="oferta-t" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 sm:pt-24">
      <div className="grid items-center gap-8 rounded-[2.25rem] bg-banana p-7 sm:p-12 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <h2 id="oferta-t" className="text-4xl sm:text-5xl font-extrabold tracking-[-0.03em] text-ink text-balance">Tu primer mes a mitad de precio.</h2>
          <p className="mt-4 max-w-[56ch] text-lg leading-relaxed text-ink/85 text-pretty">{payNowNow() /* #357 */ ? <>Empiezas hoy con tu primer mes del plan mensual al {PROMO_PCT} % (o el año) y entrenas ese mismo día. Garantía de {GUARANTEE_DAYS} días: si no es para ti, te devolvemos el 100 %.</> : cardRequiredNow() /* #269 */ ? <>Pruebas {TRIAL_DAYS} días gratis. Dejas tu tarjeta al registrarte y tu primer mes del plan mensual cuesta {PROMO_PCT} % menos. Hoy no se cobra nada y te avisamos 2 días antes.</> : <>Pruebas gratis, con o sin tarjeta. Si dejas tu tarjeta lista antes de tu primer cobro, tu primer mes del plan mensual cuesta {PROMO_PCT} % menos. Ese día no se cobra nada y te avisamos 2 días antes.</>}</p>
          <dl className="mt-6 grid grid-cols-2 gap-3 max-w-md">
            {[[entreno.name, entreno.price.mes, promoPrice("entreno")], [completo.name, completo.price.mes, promoPrice("completo")]].map(([n, full, half]) => (
              <div key={String(n)} className="rounded-2xl bg-white/70 p-4">
                <dt className="text-sm font-bold text-ink">{n}</dt>
                <dd className="mt-1"><s className="text-sm text-ink/60">{money(Number(full))}</s> <span className="text-2xl font-extrabold tabular-nums text-ink">{money(Number(half))}</span><span className="block text-xs font-semibold text-ink/70">tu primer mes</span></dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-ink/75">Una vez por cuenta. El plan anual no tiene este descuento. Cancelas cuando quieras desde Mi plan.</p>
          <Link href={SIGNUP} data-cta="oferta" className="pressable mt-6 inline-flex h-14 items-center gap-2 rounded-full bg-ink px-8 text-base font-extrabold text-banana shadow-lift hover:bg-black">{payNowNow() ? "Empezar hoy" : "Empezar gratis"} <ArrowRight weight="bold" className="size-5" /></Link>
        </div>
        {src && <div className="mx-auto hidden w-full max-w-[260px] lg:block"><Phone src={src} alt="Oferta del primer mes con 50 % de descuento en Mi plan" sizes="260px" /></div>}
      </div>
    </section>
  );
}

/**
 * Extras para el inicio: temporadas deportivas y GPS para correr en un bloque corto. Quien llega de un anuncio viene por
 * lo principal (aprender a entrenar sin perder músculo); el detalle completo vive en /temporadas.
 */
export function ExtrasSection() {
  const seasons = shot("temporadas");
  const run = shot("correr");
  if (!seasons && !run) return null;
  const list = SPORT_IDS.map((id) => `${SPORTS[id].name} ${money(SEASON_PRICE_MINOR[id] / 100)}`);
  return (
    <section aria-labelledby="extras-t" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 sm:pt-24">
      <h2 id="extras-t" className="text-3xl sm:text-4xl font-extrabold tracking-[-0.03em] text-ink text-balance">Y si haces deporte, también te acompaña.</h2>
      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        {seasons && (
          <Link href="/temporadas" data-cta="temporadas" className="group flex gap-4 rounded-[1.75rem] bg-ink p-6 text-white transition-shadow duration-200 hover:shadow-lift">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-banana text-ink"><Medal weight="duotone" aria-hidden className="size-7" /></span>
            <span>
              <span className="block text-xl font-extrabold">Temporadas deportivas</span>
              <span className="mt-1 block text-white/75 text-pretty">8 semanas enfocadas en tu deporte, desde el {longDate(T1_START)}. Pago único: {list.join(", ")}. El plan anual incluye 1 gratis.</span>
              <span className="mt-2 inline-flex items-center gap-1.5 font-bold text-banana">Ver las temporadas <ArrowRight weight="bold" className="size-4 transition-transform duration-200 group-hover:translate-x-1" /></span>
            </span>
          </Link>
        )}
        {run && (
          <div className="flex gap-4 rounded-[1.75rem] bg-cream p-6">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-banana text-ink"><PersonSimpleRun weight="duotone" aria-hidden className="size-7" /></span>
            <span>
              <span className="block text-xl font-extrabold text-ink">GPS para tus carreras</span>
              <span className="mt-1 block text-muted text-pretty">Distancia, tiempo y ritmo por kilómetro, con la app abierta y la pantalla encendida. Tus carreras son privadas.</span>
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
