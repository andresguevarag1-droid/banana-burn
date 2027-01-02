import { isNativeRequest } from "@/lib/platform-server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NoDisponible } from "@/components/no-disponible";
import { ArrowLeft, CalendarCheck, CheckCircle, PencilSimple, ShieldWarning, Timer } from "@/components/icons";
import { getViewer } from "@/lib/supabase/server";
import { getSex } from "@/lib/athlete";
import { getCatalog } from "@/lib/challenges-server";
import { isProgram, usd } from "@/lib/challenges";
import { getProgramStates } from "@/lib/programs-server";
import { getIntake, getSeasonFor, getSeasonsView } from "@/lib/seasons-server";
import { COACHES, seasonCoachId } from "@/lib/coaches";
import { SPORTS, canEnroll, daysToStart, longDate, parseSeasonSlug, planWeek, seasonStatus, seasonWeek } from "@/lib/seasons";
import { SafeImage } from "@/components/safe-image";
import { SeasonBuy } from "@/components/temporadas/season-buy";
import { ModeActivate } from "@/components/temporadas/mode-activate";
import { ModeAction } from "@/components/temporadas/mode-manage";
import { MODE_PRICE_MINOR, modeLive } from "@/lib/modo-deporte";
import { usd2 } from "@/lib/num";
import { SeasonActivate } from "@/components/temporadas/season-activate";
import { WeekSummary } from "@/components/temporadas/week-summary";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ pago?: string; listo?: string }> };

export async function generateMetadata({ params }: P) {
  const { slug } = await params;
  const m = parseSeasonSlug(slug);
  return { title: m ? (m.sport === "quema" ? `Temporada ${m.number}: Quema` : `Temporada de ${SPORTS[m.sport].name}`) : "Temporada" };
}

const PAGO: Record<string, string> = {
  confirmando: "Estamos confirmando tu pago con tu banco. Revisa en unos minutos; no vuelvas a pagar.",
  rechazada: "El pago no se completó. Puedes intentarlo de nuevo con otra tarjeta.",
  error: "No pudimos confirmar tu pago. Si ves el cargo, escríbenos a hola@bananaburn.app.",
};

export default async function Temporada({ params, searchParams }: P) {
  const { slug } = await params;
  const m = parseSeasonSlug(slug);
  if (!m) return <NoDisponible />;
  const v = await getViewer();
  if (!v) redirect(`/entrar?next=/app/temporadas/${slug}`);
  const [s, view, sex, intake, states, catalog, sp] = await Promise.all([getSeasonFor(v, slug), getSeasonsView(v), getSex(v), getIntake(v, slug), getProgramStates(v), getCatalog(v.demo), searchParams]);
  if (!s) return <NoDisponible />;
  const c = catalog.get(slug);
  const meta = c && isProgram(c) ? c.program : null;
  const info = SPORTS[m.sport];
  const coach = COACHES[seasonCoachId(m.sport, sex)];
  const owned = view.owned.has(slug);
  const status = seasonStatus(s, view.today);
  const mine = states.find((x) => x.slug === slug);
  const active = mine?.status === "activo";
  const plan = intake ? planWeek(m.sport, intake.answers) : null;
  // 19 dic: la Temporada 2 es el Modo deporte (sin fechas, extra mensual).
  const isMode = m.number === 2;
  const live = modeLive(view.mode);
  // En la app: solo la suya, o cambiar de deporte sin costo con el modo vigente.
  const native = await isNativeRequest();
  if (native && !owned && !(isMode && live)) redirect("/app/temporadas");
  const price = usd2(MODE_PRICE_MINOR / 100);

  return (
    <div className="space-y-6 animate-rise" style={{ ["--sport" as string]: info.accent, ["--sport-soft" as string]: info.accentSoft }}>
      <Link href="/app/temporadas" className="tap inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition-colors duration-150 hover:text-ink"><ArrowLeft weight="bold" className="size-4" />Modo deporte</Link>
      {!native && sp.pago && PAGO[sp.pago] && <p role="alert" className="rounded-2xl bg-ember/10 p-3 text-sm font-semibold text-ember-ink">{PAGO[sp.pago]}</p>}
      {sp.listo && <p className="flex items-center gap-2 rounded-2xl bg-peel/10 p-3 text-sm font-semibold text-peel"><CheckCircle weight="duotone" className="size-5 shrink-0" />{isMode ? `Tu semana quedó lista. Tu ${info.mode} ya está en marcha.` : `Tu semana quedó lista. Tu temporada empieza el ${longDate(s.startsOn)}.`}</p>}

      <section className="card overflow-hidden md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="relative hidden md:block md:min-h-80 bg-[var(--sport-soft)]">
          <SafeImage src={coach.hello} alt={m.sport === "quema" ? `${coach.name} lista para entrenar` : `${coach.name} con ropa de ${info.name.toLowerCase()}`} fill priority sizes="(min-width: 768px) 45vw, 100vw" className="object-contain object-bottom p-4 mix-blend-multiply" />
        </div>
        <div className="space-y-4 p-5 sm:p-7">
          <span className="chip h-7 w-fit bg-[var(--sport)] text-white">{info.mode}</span>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink text-balance">{s.title}</h1>
          <p className="text-body text-pretty">{info.tagline} {meta?.who}</p>
          {isMode ? (owned ? <>
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><CalendarCheck weight="duotone" className="size-5 text-[var(--sport)]" />Tu ciclo: del {longDate(s.startsOn)} al {longDate(s.endsOn)}</p>
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Timer weight="duotone" className="size-5 text-[var(--sport)]" />{status === "terminada" ? "Terminaste este ciclo de 8 semanas" : `Semana ${seasonWeek(s, view.today)} de 8`}</p>
          </> : <p className="text-sm font-semibold text-ink">{live ? "Cámbiate a este deporte sin costo: tu ciclo de 8 semanas empieza ese día." : `${price} USD al mes además de tu plan. Empieza el día que lo activas y lo cancelas cuando quieras.`}</p>) : <>
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><CalendarCheck weight="duotone" className="size-5 text-[var(--sport)]" />Del {longDate(s.startsOn)} al {longDate(s.endsOn)}</p>
            <p className="text-sm font-semibold text-ink">{`Inscripciones hasta el ${longDate(s.enrollUntil)}.`}</p>
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Timer weight="duotone" className="size-5 text-[var(--sport)]" />{status === "preventa" ? `Empieza en ${daysToStart(s, view.today)} días` : status === "activa" ? `Semana ${seasonWeek(s, view.today)} de 8` : "Esta temporada terminó"}</p>
          </>}

          {owned ? (
            <div className="space-y-3 border-t border-line pt-4">
              {isMode && status === "terminada" ? (
                <ModeAction action="ciclo" variant="primary" label="Empezar mi ciclo siguiente" />
              ) : !intake ? (
                <Link href={`/app/temporadas/${slug}/cuestionario`} className="btn-banana w-full h-14 text-base">Armar mi semana</Link>
              ) : status === "activa" && !active ? (
                <SeasonActivate slug={slug} />
              ) : status === "preventa" ? (
                <p className="rounded-2xl bg-[var(--sport-soft)] p-3 text-sm font-semibold text-ink">Listo. El {longDate(s.startsOn)} tu app se transforma en {info.mode}.</p>
              ) : active ? (
                <Link href="/app/entrenar" className="btn-primary w-full h-12">Ir a mi entreno de hoy</Link>
              ) : null}
              {intake && <Link href={`/app/temporadas/${slug}/cuestionario`} className="tap inline-flex items-center gap-1.5 text-sm font-semibold text-muted underline underline-offset-4"><PencilSimple weight="bold" className="size-4" />Cambiar mis respuestas</Link>}
            </div>
          ) : isMode ? (
            <div className="border-t border-line pt-4">
              {live || view.paid ? <ModeActivate sport={m.sport} name={info.name} mode={info.mode} free={live} price={price} /> : <Link href="/app/suscripcion" className="btn-primary w-full h-12">Activa tu plan para sumarlo</Link>}
            </div>
          ) : canEnroll(s, view.today) ? (
            <div className="border-t border-line pt-4">
              {view.access || v.demo ? <SeasonBuy slug={slug} price={usd(s.priceMinor)} annual={!!view.annual} /> : <Link href="/app/suscripcion" className="btn-primary w-full h-12">Activa tu plan para sumar una temporada</Link>}
            </div>
          ) : (
            <p className="rounded-2xl bg-cream p-3 text-sm text-body">Las inscripciones de la Temporada 1 cerraron. Ahora puedes sumar el <Link href="/app/temporadas" className="underline font-semibold">Modo deporte</Link> cuando quieras.</p>
          )}
        </div>
      </section>

      {plan && (
        <section className="card p-5 space-y-3" aria-labelledby="semana">
          <h2 id="semana" className="text-xl font-extrabold text-ink">Así queda tu semana</h2>
          <WeekSummary sport={m.sport} plan={plan} />
          {plan.warnings.map((w) => <p key={w} className="rounded-2xl bg-ember/10 p-3 text-sm font-semibold text-ember-ink">{w}</p>)}
          {intake && intake.fromWeek > 1 && <p className="text-xs text-muted">Tus cambios rigen desde la semana {intake.fromWeek}.</p>}
        </section>
      )}

      {meta && (
        <section className="grid gap-4 md:grid-cols-2">
          <div className="card p-5 space-y-3">
            <h2 className="text-xl font-extrabold text-ink">{isMode ? "Cada ciclo de 8 semanas" : "Las 8 semanas"}</h2>
            <ol className="space-y-2.5">
              {meta.phases.map((ph, k) => (
                <li key={ph.name} className="flex gap-3"><span className="grid place-items-center size-8 shrink-0 rounded-xl bg-[var(--sport-soft)] text-sm font-extrabold text-ink tabular-nums">{k + 1}</span><span><b className="text-ink">{ph.name}</b> <span className="text-muted">({ph.weeks === 1 ? "1 semana" : `${ph.weeks} semanas`})</span><span className="block text-sm text-body">{ph.focus}</span></span></li>
              ))}
            </ol>
          </div>
          <div className="card p-5 space-y-3">
            <h2 className="text-xl font-extrabold text-ink">Qué incluye</h2>
            <ul className="space-y-2">{meta.outcomes.map((o) => <li key={o} className="flex gap-2 text-body"><CheckCircle weight="duotone" className="mt-0.5 size-5 shrink-0 text-[var(--sport)]" />{o}</li>)}</ul>
            <ul className="space-y-2 border-t border-line pt-3 text-sm text-body">
              <li>{m.sport === "quema" ? "Tu coach, consejos y comida pensados para bajar grasa sin perder músculo." : `Tu coach con ropa de ${info.name.toLowerCase()}, consejos y comida para tu deporte.`}</li>
              <li>2 a 4 sesiones por semana de 30, 45 o 60 minutos, en gimnasio o en casa.</li>
              <li>{m.sport === "quema" ? "Descarga en la semana 4 y prueba de inicio y final para ver tu avance." : "Descarga en la semana 4 y antes de tu competencia."}</li>
            </ul>
          </div>
        </section>
      )}
      {c?.safetyNote && <p className="flex gap-2 text-sm text-muted"><ShieldWarning weight="duotone" className="mt-0.5 size-5 shrink-0" />{c.safetyNote}</p>}
    </div>
  );
}
