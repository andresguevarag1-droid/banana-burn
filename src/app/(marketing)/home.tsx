import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowCounterClockwise, ArrowRight, Barbell, Buildings, ShieldCheck, Check, CreditCard, House, Lock, Scroll, Syringe, Timer,
} from "@/components/icons";
import { Phone } from "@/components/phone";
import { Pricing } from "@/components/pricing";
import { PLANS, annualSavingPct, usd } from "@/lib/plans";
import { TRIAL_DAYS } from "@/lib/copy";
import { Faq } from "./parts";
import { Dolores } from "./dolores";
import { FotoSection } from "./foto-section";
import { StickyCta } from "./sticky-cta";
import { InstallSection } from "./install-section";
import { OfferBand } from "./new-sections";
import { Showcase } from "./showcase";
import { AppTour } from "./app-tour";
import { HeroPlayer } from "./hero-player";
import { appJsonLd, faqJsonLd, ldScript, orgJsonLd, social } from "./seo";
import { FaqCta, FROM, SIGNUP, homeFaq } from "./content";
import { EJEMPLO_FOTO, ejemploTotal } from "@/lib/foto-ejemplo";
import { offer } from "@/lib/offer";
import { cardRequiredNow, payNowNow } from "@/lib/card-required";
import { GUARANTEE_DAYS } from "@/lib/garantia";
import { PROMO_PCT, promoPrice } from "@/lib/trial";
import { GENERAL_VARIANT, HERO_VARIANTS, type HeroVariantKey } from "@/lib/landing-variants";
import { VariantView } from "./variant-view";
import { cardTrust } from "@/lib/card-trust";
import { SecurePay, TrialTimeline, UnderCta } from "@/components/card-trust";
import { Tp } from "@/components/tp";
import { Comparison, ValueStack } from "./valor";
import { YoutubeSection } from "./youtube-videos";

// Cuerpo de la portada (page.tsx) y de sus variantes por anuncio (anuncio/[variante]/page.tsx, #285): solo cambia el hero.

const SAVE = Math.max(...PLANS.map(annualSavingPct));
/** #357: desde el 1 dic se paga al registrarse: el plan se arma gratis, pero el botón ya no promete "gratis". */
const cta = () => (payNowNow() ? "Crear mi plan" : "Crear mi plan gratis");

const TITLE = "Banana Burn: tu entrenador personal y rutina de gym en el celular";
/** Descripción según la fecha (offer.ts): la prueba nunca pide tarjeta; dejarla lista da 50 % del primer mes. */
const description = () => `Rutina de gym o de casa hecha para ti, para bajar grasa y ganar músculo: qué ejercicio hacer hoy, con cuánto peso y cuántas repeticiones, con cada ejercicio animado. ${offer().seo}`;

export function homeMetadata(): Metadata {
  const d = description();
  return {
    title: { absolute: TITLE },
    description: d,
    ...social({ title: TITLE, description: d, path: "/", og: { t: "Llega al gym sabiendo exactamente qué hacer.", s: "Tu entrenador personal en el celular: qué hacer, con cuánto peso y cuántas repeticiones.", v: "gym" } }),
  };
}

const UGC_BASE = "https://d8j0ntlcm91z4.cloudfront.net/user_3KlOTMXim7g88SAyF4A03SG6JZ6/";
/** Coach Banana en distintas poses (fondo transparente). */
const POSE = {
  flex: `${UGC_BASE}hf_20261023_061301_ed14348a-1464-482d-8fee-fbe951fd4d44.png`,
  bascula: `${UGC_BASE}hf_20261023_061356_83ad4af0-f8c7-4a04-8ff6-090e8e2dd637.png`,
  barra: `${UGC_BASE}hf_20261023_061358_9ff0ae8e-4afd-4a93-bb85-4207b5a2c361.png`,
  senala: `${UGC_BASE}hf_20261023_061359_e2ce4b14-b277-48d0-9b21-a0ead0d7a0c3.png`,
  entrenador: `${UGC_BASE}hf_20261023_061409_d0198d87-fa4d-4ff8-aaec-e30ab735a6e0.png`,
  salta: `${UGC_BASE}hf_20261023_061411_c121bf5f-06b1-4af8-95a3-2854fcde1109.png`,
  saluda: `${UGC_BASE}hf_20261023_061412_513c4e96-cb2a-46a6-ad65-6065ac48bb64.png`,
};



/** Lo que hace la app, entendido en 5 segundos. */
/** #269: desde el 23 de noviembre de 2026 la tarjeta se deja al registrarse: sin "Sin tarjeta". Se calcula en cada render. */
const heroTrust = (now = new Date()) => payNowNow(now)
  ? [`Garantía de ${GUARANTEE_DAYS} días`, `Primer mes al ${PROMO_PCT} %`, "Cancelas cuando quieras", "Te enseñamos desde cero"]
  : [`${TRIAL_DAYS} días gratis`, cardRequiredNow(now) ? "Hoy no se cobra nada" : "Sin tarjeta", "Cancelas cuando quieras", "Te enseñamos desde cero"];

const steps = (): [string, string][] => [
  ["Cuéntanos de ti", "Tu meta, tu nivel, tus días, dónde entrenas y lo que te ha frenado antes. Con cada respuesta tu plan se arma más a tu medida, y lo ves antes de pagar."],
  payNowNow() ? ["Activa tu primer mes", `${usd(promoPrice("entreno"))} con garantía de 7 días: si no es para ti, te devolvemos el 100 %. Cancelas cuando quieras desde Mi plan.`] : [`Empieza ${TRIAL_DAYS} días gratis`, `Dejas tu tarjeta y hoy no se cobra nada. Te avisamos 2 días antes: el día ${TRIAL_DAYS + 1} se cobra tu primer mes, desde ${usd(promoPrice("entreno"))}. Si cancelas antes, no pagas.`],
  ["Entrena hoy mismo", "La app te dice cada ejercicio, el peso y las repeticiones. Cuando completas tus series, la próxima vez el peso sube solo."],
];

const FOR_WHO: { icon: typeof Syringe; t: string; d: string }[] = [
  { icon: Barbell, t: "Nunca has entrenado", d: "No sabes qué hacer en el gym ni cuánto peso usar. Te lo enseñamos paso a paso." },
  { icon: Timer, t: "Tienes poco tiempo", d: "Sesiones de 15 a 60 minutos, y entrenos exprés de 10 minutos para los días apretados." },
  { icon: House, t: "Entrenas en casa o en el gym", d: "El plan usa lo que tienes: gym, mancuernas, bandas o sin equipo." },
  { icon: Buildings, t: "Tienes gym en tu condominio", d: "Lo pagas en el mantenimiento y casi nunca bajas. Te decimos qué hacer con lo que hay ahí." },
];

const risk = (): [typeof Lock, string][] => [
  [CreditCard, offer().riskLine],
  [ArrowCounterClockwise, "Cancelas cuando quieras"],
  [Scroll, "8 días hábiles de retracto al pagar"],
  [Lock, "Pago seguro con tarjeta"],
];

const H2 = "text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-[-0.03em] text-ink text-balance";
const LEAD = "mt-5 text-lg sm:text-xl text-muted leading-relaxed text-pretty max-w-[58ch]";

export function Landing({ variant }: { variant?: HeroVariantKey }) {
  const o = offer();
  const faqItems = homeFaq();
  const v = variant ? HERO_VARIANTS[variant] : null;
  // #323: desde CARD_REQUIRED_FROM, cómo funciona la prueba y el pago seguro. En la portada va después de los 3 pasos; en el
  // anuncio, antes del último botón.
  const trust = cardTrust();
  const trial = trust && (
    <section className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 sm:pt-24">
      <TrialTimeline trust={trust} id={v ? "tu-prueba-anuncio" : "tu-prueba"} />
      <SecurePay trust={trust} className="mt-4" />
    </section>
  );
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ldScript(appJsonLd())} />
      <script type="application/ld+json" dangerouslySetInnerHTML={ldScript(orgJsonLd())} />
      <script type="application/ld+json" dangerouslySetInnerHTML={ldScript(faqJsonLd(faqItems))} />
      <VariantView variant={variant ?? GENERAL_VARIANT} />

      {/* 1. HERO: en 5 segundos, qué es, para quién y qué hacer. Un solo botón principal; la ayuda de instalación va más abajo. */}
      <section id="hero" className="relative overflow-hidden bg-banana">
        <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-[28rem] rounded-full bg-white/25 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 pb-12 pt-6 sm:px-6 sm:pt-12 lg:grid-cols-[1.15fr_1fr] lg:gap-6 lg:pb-20 lg:pt-16">
          <div className="animate-rise">
            {/* Con variante, el hero repite el anuncio. 13 dic: la portada general habla a quien quiere empezar (los anuncios de retos), no solo a GLP-1. */}
            {!v && (
              <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-bold text-banana sm:text-sm">
                <Barbell weight="duotone" aria-hidden className="size-4" />Tu plan según tu nivel
              </p>
            )}
            <h1 className="text-[2.5rem] leading-[1.03] sm:text-6xl lg:text-[4.25rem] font-extrabold tracking-[-0.04em] text-ink text-balance"><Tp>
              {v ? v.title : "Llega al gym sabiendo exactamente qué hacer."}
            </Tp></h1>
            <p className="mt-4 max-w-[34rem] text-[17px] sm:text-xl leading-relaxed text-ink/85 text-pretty">
              {v ? v.sub : <><b className="text-ink">Tu entrenador personal en el celular.</b> Te dice qué hacer hoy, con cuánto peso y cuántas repeticiones, y cómo se hace cada ejercicio, aunque nunca hayas entrenado. Y con una foto de tu plato, sus calorías. Todo en una sola app.</>}
            </p>
            <div data-sticky-anchor className="mt-6">
              <Link href={SIGNUP} data-cta="hero" className="pressable inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-8 text-base font-extrabold text-banana shadow-lift hover:bg-black sm:w-auto">{cta()} <ArrowRight weight="bold" className="size-5" /></Link>
            </div>
            <ul aria-label="Condiciones" className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-sm font-bold text-ink">
              {heroTrust().map((t) => <li key={t} className="flex items-center gap-1.5"><Check weight="bold" aria-hidden className="size-4 shrink-0" />{t}</li>)}
            </ul>
            <p className="mt-3 text-sm text-ink/75">{o.from(FROM)} ¿Ya tienes cuenta? <Link href="/entrar" data-cta="hero-entrar" className="tap inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4">Entrar</Link></p>
          </div>

          <div className="relative isolate mx-auto h-[460px] w-full max-w-[470px] sm:h-[640px]">
            <Phone src="/landing/hoy-dic.webp" alt="" sizes="220px" className="absolute left-0 top-10 hidden w-[210px] -rotate-6 opacity-95 sm:block" />
            {/* El teléfono se dibuja siempre a 300 px (como en escritorio) y se escala en el celular: así nada se aprieta ni se corta. */}
            <div className="absolute left-1/2 top-0 -translate-x-1/2 sm:left-auto sm:right-0 sm:translate-x-0">
              {v
                ? <Phone src={v.shot} alt={v.alt} sizes="300px" priority className="w-[300px] origin-top scale-[.76] sm:scale-100" />
                : <HeroPlayer className="w-[300px] origin-top scale-[.76] sm:scale-100" />}
            </div>
            <div className="absolute -bottom-2 -left-2 w-[135px] sm:w-[230px]">
              <Image src={POSE.flex} alt="Coach Banana, el entrenador de Banana Burn" width={460} height={460} sizes="(min-width: 640px) 230px, 135px" className="drop-shadow-xl" />
            </div>
            <a href="#foto-comida" data-cta="hero-foto" className="pressable absolute bottom-10 right-0 flex items-center gap-2.5 rounded-2xl bg-white p-2 pr-3.5 text-ink shadow-lift sm:-right-4">
              <span className="relative size-14 shrink-0 overflow-hidden rounded-xl"><Image src={EJEMPLO_FOTO} alt="" fill sizes="56px" className="object-cover" /></span>
              <span><span className="block text-xs font-bold text-muted">Foto de tu comida</span><span className="block text-xl font-extrabold leading-tight tabular-nums">{ejemploTotal(1).kcal} kcal</span></span>
            </a>
          </div>
        </div>
      </section>

      {/* 1b. 29 dic: FOTO DE TU COMIDA, el gancho más fuerte, en el primer deslizamiento y para tocar */}
      <FotoSection />

      {/* 1c. 30 dic: el concepto y los dolores que quita */}
      {!payNowNow() && <Dolores />}

      {/* 2. PARA TI SI: que la persona se reconozca de inmediato */}
      <section aria-labelledby="para-quien" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 sm:pt-24">
        <h2 id="para-quien" className={`${H2} max-w-3xl`}>Es para ti si…</h2>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FOR_WHO.map(({ icon: I, t, d }) => (
            <li key={t} className="flex gap-4 rounded-[1.5rem] border border-line bg-white p-5 lg:flex-col">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-banana text-ink"><I weight="duotone" aria-hidden className="size-6" /></span>
              <div>
                <h3 className="text-lg font-extrabold text-ink text-balance">{t}</h3>
                <p className="mt-1 leading-relaxed text-muted text-pretty">{d}</p>
              </div>
            </li>
          ))}
        </ul>
        {/* 15 dic: GLP-1 se queda, en una franja sutil: es el tema del momento y casi nadie le habla a esa persona. */}
        <Link href="/glp1" data-cta="para-ti-glp1" className="pressable mt-3 flex items-center gap-4 rounded-[1.5rem] bg-ink p-5 text-white sm:p-6">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-banana text-ink"><ShieldCheck weight="duotone" aria-hidden className="size-6" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-extrabold text-balance">¿Estás bajando con Ozempic, Wegovy o Mounjaro?</span>
            <span className="mt-1 block leading-relaxed text-white/75 text-pretty">Banana Shield cuida tu músculo mientras bajas: fuerza primero, más proteína y un modo suave para los días difíciles. Siempre con la guía de tu médico.</span>
          </span>
          <ArrowRight weight="bold" aria-hidden className="size-5 shrink-0 text-banana" />
        </Link>
      </section>

      {/* 3. CÓMO FUNCIONA: 3 pasos */}
      <section id="como-funciona" aria-labelledby="como-t" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6 sm:pt-24">
        <div className="flex items-end justify-between gap-4">
          <h2 id="como-t" className={`${H2} max-w-3xl`}><Tp>Así de fácil funciona.</Tp></h2>
          <Image src={POSE.saluda} alt="Coach Banana saludando con el celular en la mano" width={360} height={360} sizes="(min-width: 640px) 176px, 96px" className="-mb-4 w-24 shrink-0 sm:w-44" />
        </div>
        <ol className="mt-8 grid gap-3 lg:grid-cols-3">
          {steps().map(([t, d], i) => (
            <li key={t} className="flex gap-4 rounded-[1.5rem] bg-cream p-5 sm:p-6 lg:flex-col">
              <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-lg font-extrabold tabular-nums text-banana">{i + 1}</span>
              <div>
                <h3 className="text-lg font-extrabold text-ink text-balance">{t}</h3>
                <p className="mt-1 leading-relaxed text-muted text-pretty">{d}</p>
              </div>
            </li>
          ))}
        </ol>
        <Link href={SIGNUP} data-cta="pasos" className="pressable mt-6 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-8 text-base font-extrabold text-banana shadow-lift hover:bg-black sm:w-auto">{cta()} <ArrowRight weight="bold" className="size-5" /></Link>
        {trust && <UnderCta trust={trust} className="mt-2" />}
      </section>

      {!v && trial}


      {/* 5. LA APP POR DENTRO: recorrido con capturas reales y técnica animada */}
      <section id="por-dentro" aria-labelledby="por-dentro-t" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6 sm:pt-24">
        <h2 id="por-dentro-t" className={`${H2} max-w-3xl`}><Tp>Mira Banana Burn por dentro.</Tp></h2>
        <p className={LEAD}>Todo lo que haría un entrenador personal, en tu bolsillo. Toca cada pantalla.</p>
        <AppTour />
        <p className="mt-3 text-sm text-muted">Capturas reales de la app en modo demostración, con datos de ejemplo.</p>
      </section>

      {/* 2c. 15 dic: por qué le gana a lo de siempre (entrenador, rutinas de internet, gym sin plan) */}
      <Comparison />

      {/* 2b. LO MEJOR: lo que hace distinto a Banana Burn, en los primeros dos deslizamientos */}
      <Showcase />

      {/* 15 dic: todo lo que entra por el primer mes, solo mientras se paga al registrarse (primer mes al 50 %) */}
      {payNowNow() && <ValueStack />}

      {!payNowNow() && <OfferBand />}

      {/* 10. PRECIOS */}
      <section id="precios" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6 sm:pt-24">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <h2 className={H2}><Tp>Menos que una sesión con un entrenador.</Tp></h2>
          <p className="mt-4 text-lg text-muted text-pretty">{o.pricingIntro(SAVE)}</p>
        </div>
        <Pricing initialBilling="mes" recommended="entreno" trialGuarantee={o.guarantee} />
      </section>

      {/* 9. FUNDADOR: historia real, sin testimonios inventados */}
      <section className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 sm:pt-24">
        <div className="grid items-center gap-6 rounded-[2rem] bg-cream p-6 sm:p-12 lg:grid-cols-[1.6fr_1fr] lg:gap-14">
          <div>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink text-balance"><Tp>La hice porque yo la necesitaba.</Tp></h2>
            <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-ink/80 text-pretty">Soy Andrés, el fundador, y soy el usuario número 1. Mi meta: de 94 a 85 kg antes del 31 de diciembre, sin perder músculo. Ninguna app me decía qué hacer hoy en el gym, en español y con la comida que como todos los días.</p>
            <p className="mt-3 max-w-[60ch] leading-relaxed text-ink/80 text-pretty">Lo que me escribas a <a href="mailto:hola@bananaburn.app" className="tap font-bold text-ink underline underline-offset-2">hola@bananaburn.app</a> me llega directo.</p>
            {trust && <p className="mt-3 max-w-[60ch] text-sm font-semibold text-ink text-pretty">{v ? trust.companyShort : trust.company}</p>}
          </div>
          <div className="relative mx-auto hidden aspect-square w-full max-w-[260px] rounded-[1.75rem] bg-banana lg:block">
            <div className="absolute inset-[7%]">
              <Image src="/brand/mascota-sola.webp" alt="Coach Banana, el mono de Banana Burn" fill sizes="240px" className="object-contain" />
            </div>
          </div>
        </div>
      </section>

      {/* 15 dic: videos del canal de YouTube, después del fundador: confianza con historia, sin sacar a nadie antes de los precios */}
      <YoutubeSection />

      <Faq id="faq" items={faqItems} aside={<FaqCta cta="faq" />} />

      {v && trial}

      {/* 11. EXTRAS: temporadas deportivas y GPS (secundario para quien llega de un anuncio) */}

      <InstallSection />

      {/* 12. CTA FINAL con el mono */}
      <section data-sticky-hide className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 sm:pt-24">
        <div className="relative overflow-hidden rounded-[2.25rem] bg-banana px-6 pb-6 pt-12 text-center sm:px-16 sm:pb-8 sm:pt-16">
          <h2 className={`${H2} mx-auto max-w-3xl`}><Tp>Tu cuerpo nuevo empieza con el primer entreno.</Tp></h2>
          <Link href={SIGNUP} data-cta="final" className="pressable mt-8 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-8 text-base font-extrabold text-banana shadow-lift hover:bg-black sm:w-auto">{cta()} <ArrowRight weight="bold" className="size-5" /></Link>
          <p className="mt-4 text-sm font-semibold text-ink/80">{trust ? trust.underCta : o.note} {o.from(FROM)}</p>
          {trust && <SecurePay trust={trust} className="mx-auto mt-4 max-w-xl" />}
          <ul className="mx-auto mt-6 grid w-fit max-w-3xl grid-cols-1 gap-x-6 gap-y-2 text-left text-sm font-semibold text-ink sm:grid-cols-2">
            {risk().map(([I, t]) => <li key={t} className="flex items-center gap-2"><I weight="duotone" aria-hidden className="size-5 shrink-0" />{t}</li>)}
          </ul>
          <Image src={POSE.salta} alt="" width={420} height={420} sizes="(min-width: 640px) 240px, 176px" className="mx-auto mt-6 w-36 sm:w-60" />
        </div>
      </section>

      <StickyCta note={trust ? trust.underCta : o.note}><Link href={SIGNUP} data-cta="sticky" className="btn-primary h-12 shrink-0 px-5">{cta()} <ArrowRight className="size-4" /></Link></StickyCta>
    </>
  );
}
