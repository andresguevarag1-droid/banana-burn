import Link from "next/link";
import { startCta, todayLine } from "@/lib/offer";
import { ArrowRight, CalendarCheck, CheckCircle, Gift, List, TrendUp } from "@/components/icons";
import { SafeImage } from "@/components/safe-image";
import { Phone } from "@/components/phone";
import { COACHES, seasonCoachId } from "@/lib/coaches";
import { SEASONS_T2, SPORTS, longDate, seasonStatus, seasonWeek, type SportId } from "@/lib/seasons";
import { Faq, Marker } from "../parts";
import { faqJsonLd, ldScript, social } from "../seo";
import { SIGNUP } from "../content";
import { cardRequiredNow } from "@/lib/card-required";

// Página pública de las temporadas. Desde la Temporada 2 (4 de enero de 2027) vienen incluidas en todos los planes
// pagos y suman Quema, para bajar grasa en el gym. Fechas reales; sin contadores ni urgencia falsa.
export const revalidate = 3600;

const TITLE = "Temporada 2: bajar grasa, running, raquetas y cross training";
const DESCRIPTION = "8 semanas con fechas oficiales, del 4 de enero al 28 de febrero de 2027, incluidas en tu plan de Banana Burn: Quema para bajar grasa, Running, Raquetas y Cross Training.";

export const metadata = { title: TITLE, description: DESCRIPTION, ...social({ title: `${TITLE} | Banana Burn`, description: DESCRIPTION, path: "/temporadas", og: { t: "Temporada 2", s: "Incluida en tu plan: Quema, Running, Raquetas y Cross Training." } }) };

const SHOWN: { sport: SportId; sex: string }[] = [{ sport: "quema", sex: "f" }, { sport: "running", sex: "m" }, { sport: "raquetas", sex: "f" }, { sport: "cross", sex: "m" }];
const WHAT: Record<SportId, string[]> = {
  quema: ["Fuerza para bajar grasa sin perder músculo", "Circuito Quema y caminata inclinada al final de cada sesión", "Una meta de pasos diaria que sube poco a poco"],
  running: ["Trabajo de fuerza de piernas y cadera para complementar tus carreras, con split squat, step-up y hip thrust", "Saltos que enseñan a frenar y despegar", "Fuerza organizada alrededor de tus carreras largas y clave"],
  raquetas: ["Trabajo de desplazamientos laterales y frenadas", "Trabajo de rotación del tronco con saltos de freno y cuerdas", "Ejercicios de hombro, codo y muñeca para tu brazo dominante"],
  cross: ["Sentadilla frontal, press de pie y remo renegado", "Técnica de olímpicos con carga ligera y escalas", "Benchmark en las semanas 1 y 8 para medir tu avance"],
};

const SPORT_COPY: Record<SportId, string> = {
  quema: "Para la mayoría: vienes al gym a bajar grasa y quieres un plan que se sostenga.",
  running: "Fuerza y potencia para correr mejor, sin tocar tus días de carrera.",
  raquetas: "Tenis y pádel: piernas, rotación y hombro para complementar tus partidos.",
  cross: "Fuerza, técnica y acondicionamiento, con escalas para cada nivel.",
};

const STEPS = [
  [Gift, "Únete con tu plan", "La temporada viene incluida en todos los planes de Banana Burn. Tocas \"Unirme\" y listo: no pagas nada extra."],
  [List, "Responde el cuestionario", "Tu nivel, tus días, cuánto tiempo tienes, tu equipo y tus molestias. En Quema, también tus pasos de hoy."],
  [CalendarCheck, "Recibe tu semana", "De 2 a 4 sesiones de 30, 45 o 60 minutos, en gimnasio o en casa, acomodadas a tu deporte o a tu agenda."],
  [TrendUp, "Entrena 8 semanas y compara", "Prueba de inicio en la semana 1, descarga en la 4, más ritmo en la 5 a la 7 y la misma prueba en la semana 8, y puedes compartir tu opinión al terminar cada sesión."],
] as const;

const faq = () => {
  const s = SEASONS_T2[0];
  return [
    ["¿Cuándo empieza?", `La Temporada 2 va del ${longDate(s.startsOn)} al ${longDate(s.endsOn)} de 2027. Te puedes unir en cualquier momento: si entras después del inicio, arrancas en la semana del calendario.`],
    ["¿Cuánto cuesta?", "Nada extra. Viene incluida en todos los planes de Banana Burn, mensual o anual, Entreno o Entreno + Nutrición. Solo necesitas tu plan activo."],
    ["¿Qué es Quema?", "La temporada para bajar grasa en el gym sin perder músculo: fuerza 2 a 4 veces por semana, un circuito de alta densidad, minutos de caminata al final y una meta de pasos que sube cada semana."],
    ["¿Reemplaza mis entrenos de deporte?", "No. En Running, Raquetas y Cross tus carreras, partidos o clases siguen igual. La temporada agrega la fuerza y la potencia que te faltan, en los días que te quedan libres."],
    ["¿Puedo tener dos temporadas a la vez?", "No. Una temporada activa por persona, para que tu semana no se sobrecargue. Puedes cambiar de temporada cuando quieras."],
    ["¿Y si tengo una molestia o lesión?", "Marcas la zona en el cuestionario y cambiamos los ejercicios que la cargan. Eso no es un diagnóstico: si hay dolor, consulta a un profesional antes de empezar."],
    ["¿Qué pasa cuando termina?", "Te quedas con tu progreso. Puedes revisar tus entrenos y los cambios de carga que registraste durante la temporada."],
    ["¿Qué pasa con la Temporada 1?", "Quien la tiene la termina el 3 de enero con todo su avance, y puede unirse a la Temporada 2 con su plan."],
  ] as const;
};

export default function TemporadasLanding() {
  const today = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10);
  const FAQ = faq();
  const card = cardRequiredNow();
  const season = SEASONS_T2[0];
  const status = seasonStatus(season, today);
  const week = seasonWeek(season, today);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ldScript(faqJsonLd(FAQ))} />
      <section className="bg-banana">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-10 sm:pt-16 pb-12">
        <p className="chip h-8 w-fit bg-ink text-banana">Temporada 2, incluida en tu plan</p>
        <h1 className="mt-4 max-w-3xl text-[2.4rem] leading-[1.05] sm:text-6xl font-extrabold tracking-[-0.035em] text-ink text-balance">8 semanas para <Marker>bajar grasa</Marker> o rendir en tu deporte</h1>
        <p className="mt-5 max-w-2xl text-lg sm:text-xl text-body leading-relaxed text-pretty">Quema, Running, Raquetas o Cross Training. Un plan de 8 semanas con fechas oficiales, prueba de inicio y prueba final, que viene incluido en tu plan de Banana Burn.</p>
        <p className="mt-5 font-bold text-ink">Del <time dateTime={season.startsOn}>{longDate(season.startsOn)}</time> al <time dateTime={season.endsOn}>{longDate(season.endsOn)}</time> de 2027.</p>
        <p className="mt-2 text-sm text-body">{status === "activa" ? `Va en la semana ${week} de 8. Si te unes hoy, arrancas en esa semana.` : status === "terminada" ? "Esta temporada terminó. Te avisamos en la app cuando abra la próxima." : "Te puedes unir desde hoy y durante toda la temporada."}</p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4">
          <Link href={SIGNUP} data-cta="temporadas-hero" className="btn-primary h-14 px-7 text-base w-full sm:w-auto">{startCta()} <ArrowRight className="size-5" /></Link>
          <a href="#deportes" className="tap font-semibold text-ink underline decoration-line decoration-2 underline-offset-4 hover:decoration-ink">Ver las temporadas</a>
        </div>
        {card ? <p className="mt-3 text-sm text-ink">{todayLine()} La temporada viene incluida. Cancelas cuando quieras.</p> : <p className="mt-3 text-sm text-ink">Sin tarjeta. La temporada viene incluida en tu plan. Cancelas cuando quieras.</p>}
        </div>
      </section>

      <section id="deportes" className="mx-auto max-w-6xl px-4 sm:px-6 py-12" aria-labelledby="elige-temporada">
        <h2 id="elige-temporada" className="text-3xl font-extrabold tracking-tight text-ink">Elige tu temporada</h2>
        <p className="mt-3 text-body">Todas vienen incluidas en tu plan: mensual o anual, Entreno o Entreno + Nutrición. No hay pagos extra.</p>
        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {SHOWN.map(({ sport, sex }) => {
          const info = SPORTS[sport];
          const s = SEASONS_T2.find((x) => x.sport === sport)!;
          const coach = COACHES[seasonCoachId(sport, sex)];
          const open = seasonStatus(s, today) !== "terminada";
          return (
            <article key={sport} className="card overflow-hidden flex flex-col">
              <div className="relative aspect-[4/3]" style={{ backgroundColor: info.accentSoft }}>
                <SafeImage src={coach.hello} alt={sport === "quema" ? `${coach.name} lista para entrenar` : `${coach.name} con ropa de ${info.name.toLowerCase()}`} fill sizes="(min-width: 1024px) 25vw, (min-width: 768px) 50vw, 100vw" className="object-contain object-bottom p-3 mix-blend-multiply" />
              </div>
              <div className="flex flex-1 flex-col gap-3 p-5">
                <span className="chip h-7 w-fit text-white" style={{ backgroundColor: info.accent }}>{info.mode}</span>
                <h3 className="text-2xl font-extrabold tracking-tight text-ink">{info.name}</h3>
                <p className="text-body text-pretty">{SPORT_COPY[sport]}</p>
                <ul className="space-y-2 text-sm text-body">{WHAT[sport].map((w) => <li key={w} className="flex gap-2"><CheckCircle weight="duotone" className="mt-0.5 size-5 shrink-0" style={{ color: info.accent }} />{w}</li>)}</ul>
                <div className="mt-auto border-t border-line pt-3">
                  <p className="text-xl font-extrabold text-ink">Incluida en tu plan</p>
                  <p className="text-sm text-muted">Del {longDate(s.startsOn)} al {longDate(s.endsOn)}</p>
                  {open && <Link href={`/app/temporadas/${s.slug}`} data-cta={`temporadas-unirme-${sport}`} className="tap mt-3 flex min-h-12 items-center justify-between gap-2 rounded-2xl border border-line px-4 text-sm font-bold text-ink hover:bg-banana-soft">Unirme a {info.name}<ArrowRight aria-hidden className="size-5 shrink-0" /></Link>}
                </div>
              </div>
            </article>
          );
        })}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 sm:px-6 pb-16" aria-labelledby="run-plus">
        <div className="grid items-center gap-8 rounded-[2.25rem] bg-banana-soft p-7 sm:p-12 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <h2 id="run-plus" className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink text-balance">La Temporada Running trae Banana Run completo</h2>
            <p className="mt-4 text-body text-pretty">Además de la fuerza: tu plan de carrera hasta tu 5K, 10K, 21K, 42K o trail, tus ritmos, sesiones guiadas con voz, tabla de ritmos y técnica de carrera.</p>
            <Link href="/running" data-cta="temporadas-running" className="tap mt-6 inline-flex min-h-12 items-center gap-2 font-semibold text-ink underline underline-offset-4">Conoce Banana Run <ArrowRight className="size-4" /></Link>
          </div>
          <div className="mx-auto flex w-full max-w-[420px] justify-center gap-4"><Phone src="/landing/running-plan.webp" alt="Plan de carrera con km por semana y tus ritmos" sizes="200px" className="w-[190px]" /><Phone src="/landing/running-guiada.webp" alt="Modo carrera km por km" sizes="200px" className="mt-10 hidden w-[180px] sm:block" /></div>
        </div>
      </section>

      <section className="bg-cream py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink text-balance">Cómo funciona</h2>
          <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([Icon, t, d], k) => (
              <li key={t} className="card p-5 space-y-2">
                <span className="grid size-11 place-items-center rounded-2xl bg-banana text-ink"><Icon weight="duotone" className="size-6" /></span>
                <h3 className="font-extrabold text-ink">{k + 1}. {t}</h3>
                <p className="text-sm text-body text-pretty">{d}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8 max-w-2xl text-body text-pretty">Tu coach, tus consejos y tu comida cambian con tu temporada. <b className="text-ink">Todo viene incluido en tu plan.</b></p>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 sm:px-6 py-16">
        <Faq items={FAQ} id="faq-temporadas" />
        <div className="mt-8 rounded-3xl bg-banana p-6">
          <h2 className="text-2xl font-extrabold text-ink">Tu plan ya incluye la Temporada 2</h2>
          <Link href={SIGNUP} data-cta="temporadas-final" className="btn-primary mt-5 min-h-12">{startCta()} <ArrowRight aria-hidden className="size-5" /></Link>
          {card ? <p className="mt-3 text-sm text-ink">{todayLine()} Cancelas cuando quieras.</p> : <p className="mt-3 text-sm text-ink">Cancelas cuando quieras.</p>}
        </div>
      </section>
    </>
  );
}
