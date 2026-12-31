import { isNativeRequest } from "@/lib/platform-server";
import Link from "next/link";
import { Gift } from "@/components/icons";
import { getViewer } from "@/lib/supabase/server";
import { getSeasonsView } from "@/lib/seasons-server";
import { SPORTS, longDate, seasonWeek } from "@/lib/seasons";
import { MODE_PRICE_MINOR, modeLive, modeSlug, modeWeek } from "@/lib/modo-deporte";
import { usd2 } from "@/lib/num";
import { ModeActivate } from "@/components/temporadas/mode-activate";
import { ModeAction } from "@/components/temporadas/mode-manage";
import { redirect } from "next/navigation";
import { HowToButton, PageTour } from "@/components/primeros-pasos/page-tour";
import { getLearnState } from "@/lib/primeros-pasos-server";

export const metadata = { title: "Modo deporte" };

// 19 dic 2026: las temporadas dejaron de tener fechas. El Modo deporte se suma al plan cuando la persona quiera, por un extra
// mensual, y su rutina gira alrededor del deporte en ciclos de 8 semanas. La Temporada 1 comprada sigue hasta su final.
export default async function Temporadas({ searchParams }: { searchParams: Promise<{ pago?: string }> }) {
  const v = await getViewer();
  if (!v) redirect("/entrar?next=/app/temporadas");
  const [view, sp, learn] = await Promise.all([getSeasonsView(v), searchParams, getLearnState(v)]);
  const price = usd2(MODE_PRICE_MINOR / 100);
  const mode = view.mode;
  const live = modeLive(mode);
  // En la app no se vende: solo la abre quien ya tiene un Modo deporte o una temporada.
  const native = await isNativeRequest();
  if (native && !live && !view.mine.length) redirect("/app");
  const gift = live && mode?.source === "regalo";
  const cur = live && mode?.sport ? mode : null;
  const wk = cur?.startedOn ? modeWeek(cur.startedOn, view.today) : null;
  return (
    <div className="space-y-4 animate-rise">
      <PageTour tour="deporte" serverKeys={learn.keys} steps={[
        { target: "deporte-elegir", title: "Elige tu deporte", body: "Quema, Running, Raquetas o Cross Training. Tus 8 semanas empiezan el día que lo activas." },
        { target: "deporte-incluye", title: "Ciclo tras ciclo", body: "Al terminar las 8 semanas empiezas el ciclo siguiente cuando quieras, y cambiar de deporte no cuesta nada." },
      ]} />
      <div className="-mb-3 flex justify-end"><HowToButton tour="deporte" /></div>
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-widest text-banana-ink">Modo deporte</p>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink text-balance">Entrena para tu deporte</h1>
        <p className="text-body text-pretty">Tu rutina gira alrededor de tu deporte en ciclos de 8 semanas que empiezan el día que tú quieras. {gift ? "Lo tienes de regalo." : native ? "" : `${price} USD al mes además de tu plan. Cancelas cuando quieras.`}</p>
      </header>
      {!native && sp.pago === "vencido" && <p role="alert" className="rounded-2xl bg-banana-soft p-3 text-sm font-semibold text-ink">Ese enlace de pago venció. Vuelve a intentarlo desde tu deporte.</p>}
      {gift && !mode?.sport && <p className="flex items-center gap-2 rounded-2xl bg-banana-soft p-3 text-sm font-semibold text-ink"><Gift weight="duotone" className="size-5 shrink-0" aria-hidden />Por ser de los primeros en Banana Burn, tu Modo deporte es de regalo. Elige tu deporte.</p>}

      {cur && wk && (
        <section className="card space-y-3 p-4 sm:p-5" style={{ ["--sport" as string]: SPORTS[cur.sport!].accent }} aria-labelledby="mi-modo">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="mi-modo" className="text-xl font-extrabold text-ink">Tu {SPORTS[cur.sport!].mode}</h2>
            <span className="chip h-7 bg-[var(--sport)] text-white">{wk.ended ? `Ciclo ${cur.cycle} terminado` : `Semana ${wk.week} de 8${cur.cycle > 1 ? `, ciclo ${cur.cycle}` : ""}`}</span>
          </div>
          {wk.ended ? <ModeAction action="ciclo" variant="primary" label={`Empezar mi ciclo ${cur.cycle + 1}`} />
            : <Link href={`/app/temporadas/${modeSlug(cur.sport!)}`} className="btn-primary w-full h-12">Ver mi semana</Link>}
          <p className="text-xs text-muted text-pretty">
            {cur.source === "regalo" ? "De regalo, sin cobro."
              : mode!.status === "past_due" ? `Tu banco rechazó el último cobro. Lo reintentamos mañana${native ? "." : "; revisa tu tarjeta en Mi plan."}`
              : cur.cancelAtPeriodEnd ? `Cancelado: sigue activo hasta el ${longDate(cur.periodEnd!.slice(0, 10))}.`
              : `Se renueva el ${longDate(cur.periodEnd!.slice(0, 10))}${native ? "" : ` por ${price} USD`}.`}
          </p>
          {cur.source === "stripe" && (cur.cancelAtPeriodEnd
            ? (native ? null : <ModeAction action="seguir" />)
            : <ModeAction action="cancelar" confirm={`Tu Modo deporte sigue activo hasta el ${longDate(cur.periodEnd!.slice(0, 10))} y después tu rutina vuelve a la de siempre. No se cobra de nuevo.`} />)}
        </section>
      )}

      {view.mine.length > 0 && (
        <section className="card space-y-2 p-4" aria-labelledby="mi-temporada">
          <h2 id="mi-temporada" className="font-extrabold text-ink">Tu Temporada 1</h2>
          {view.mine.map((s) => <Link key={s.slug} href={`/app/temporadas/${s.slug}`} className="tap flex min-h-12 items-center justify-between rounded-2xl bg-cream px-4 text-sm font-bold text-ink">{s.title}<span className="text-muted">Semana {Math.min(8, seasonWeek(s, view.today))} de 8</span></Link>)}
        </section>
      )}

      <ul data-tour="deporte-elegir" className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
        {view.seasons.filter((s) => !native || live || cur?.sport === s.sport).map((s) => {
          const info = SPORTS[s.sport];
          const mine = cur?.sport === s.sport;
          return (
            <li key={s.sport} className="card space-y-3 p-4 sm:p-5" style={{ ["--sport" as string]: info.accent }}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold tracking-tight text-ink">{info.name}</h2>
                {mine ? <span className="chip h-7 bg-peel/10 text-peel">Tu modo</span> : !live && <span className="font-extrabold text-ink tabular-nums">+{price}/mes</span>}
              </div>
              <p className="text-sm text-body text-pretty">{info.tagline}</p>
              {mine ? <Link href={`/app/temporadas/${s.slug}`} className="btn-primary min-h-12 w-full">Ver mi modo</Link>
                : live ? <ModeActivate sport={s.sport} name={info.name} mode={info.mode} free price={price} />
                : view.paid ? <ModeActivate sport={s.sport} name={info.name} mode={info.mode} free={false} price={price} />
                : <Link href="/app/suscripcion" className="btn-primary min-h-12 w-full">Activa tu plan para sumarlo</Link>}
              <Link href={`/app/temporadas/${s.slug}`} className="tap inline-flex text-sm font-semibold text-ink underline underline-offset-4">Ver qué incluye y las 8 semanas</Link>
            </li>
          );
        })}
      </ul>
      {live && <p className="text-xs text-muted">Cambiar de deporte no cuesta nada: tu ciclo de 8 semanas empieza de nuevo ese día.</p>}
      <section data-tour="deporte-incluye" className="card space-y-3 p-5" aria-labelledby="incluye">
        <h2 id="incluye" className="text-xl font-extrabold text-ink">8 semanas con tu nombre, una y otra vez</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-body">
          <li>Un cuestionario arma tu semana: tus días, tu tiempo, tu equipo y tus molestias.</li>
          <li>De 2 a 4 sesiones por semana de 30, 45 o 60 minutos, en casa o gimnasio.</li>
          <li>Prueba en la semana 1 y la misma prueba en la semana 8, para ver cuánto avanzaste.</li>
          <li>Al terminar las 8 semanas empiezas tu ciclo siguiente cuando quieras.</li>
          <li>Tu coach, consejos y comida cambian con tu deporte.</li>
        </ul>
        {!native && <p className="text-xs text-muted">Se suma a tu plan mensual o anual por {price} USD al mes. Se cobra con la tarjeta de tu plan y lo cancelas cuando quieras: sigue activo hasta el fin del mes pagado.</p>}
      </section>
    </div>
  );
}
