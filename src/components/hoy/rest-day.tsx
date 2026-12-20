// Día de descanso en Hoy (19 dic 2026): Coach Banana dice cómo va la semana, qué hacer hoy para recuperarse (con los
// números reales de la persona) y, si tiene ganas, cómo adelantar la próxima sesión sabiendo qué día le queda libre.
// Servidor. La lógica de la semana sale de smart-week.ts.
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bed, Footprints, Lightning, PersonArmsSpread, TreePalm } from "@/components/icons";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locale";
import { tr } from "@/lib/i18n/t";
import { fmtNumber } from "@/lib/i18n/format";

export type RestDayInfo = {
  /** "ganado": ya cumplió las sesiones de la semana. */
  earned: boolean;
  done: number;
  total: number;
  /** La sesión que puede adelantar hoy, sus minutos y el día que le queda libre (null: cierra la semana). */
  advance: { name: string; mins: number; freedDay: string | null } | null;
  steps: { now: number; goal: number };
  /** Músculos que trabajó ayer (para estirar), o vacío si ayer también descansó. */
  stretch: string[];
  /** Meta de proteína del día, solo con nutrición. */
  protein: number | null;
  tomorrow: string | null;
};

export function RestDay({ dayName, info, locale = DEFAULT_LOCALE }: { dayName: string; info: RestDayInfo; locale?: Locale }) {
  const tx = tr(locale);
  const nf = (n: number) => fmtNumber(Math.round(n), locale);
  const coach = info.earned
    ? tx("Cumpliste tus {n} entrenos de la semana. Hoy descansas con todo merecido.", { n: info.total })
    : info.total > 0
      ? tx("Llevas {done} de {total} entrenos esta semana. Hoy tu músculo se recupera: así es como crece.", { done: info.done, total: info.total })
      : tx("Hoy tu músculo se recupera: así es como crece.");
  const stepsLeft = Math.max(0, info.steps.goal - info.steps.now);
  const recs = [
    {
      I: Footprints,
      title: tx("Camina"),
      body: stepsLeft > 0
        ? tx("Meta de hoy: {goal} pasos. Llevas {now}: te faltan {left}.", { goal: nf(info.steps.goal), now: nf(info.steps.now), left: nf(stepsLeft) })
        : tx("Ya llegaste a tus {goal} pasos de hoy.", { goal: nf(info.steps.goal) }),
    },
    {
      I: PersonArmsSpread,
      title: info.stretch.length ? tx("Estira {muscles}", { muscles: info.stretch.map((m) => tx(m).toLowerCase()).join(", ") }) : tx("Estira caderas y espalda"),
      body: info.stretch.length ? tx("10 minutos para lo que trabajaste ayer: tu cuerpo llega más suelto al próximo entreno.") : tx("10 minutos para soltar el cuerpo después de tantas horas sin moverte."),
    },
    {
      I: Bed,
      title: tx("Recupérate"),
      body: info.protein ? tx("Duerme de 7 a 9 horas y llega a tus {p} g de proteína: así se repara el músculo.", { p: nf(info.protein) }) : tx("Duerme de 7 a 9 horas y toma agua durante el día: así se repara el músculo."),
    },
  ];
  return (
    <section aria-labelledby="hoy-entreno" className="card relative overflow-hidden p-5 sm:p-6">
      <div className="flex items-center gap-3.5">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-banana-soft text-banana-ink"><TreePalm weight="duotone" className="size-8" /></span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-muted first-letter:uppercase">{tx("Hoy {day}", { day: dayName })}</p>
          <h2 id="hoy-entreno" className="text-[26px] font-extrabold leading-tight tracking-tight text-ink">{tx(info.earned ? "Descanso ganado" : "Descanso activo")}</h2>
        </div>
      </div>

      <div className="mt-4 flex items-start gap-3 rounded-2xl bg-ink p-3 pr-4 text-white">
        <span aria-hidden className="relative size-11 shrink-0 overflow-hidden rounded-xl bg-banana">
          <Image src="/brand/mascota-sola.webp" alt="" fill sizes="128px" className="origin-[52%_4%] scale-[2.5] object-cover" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-[.12em] text-banana">Coach Banana</p>
          <p className="text-[15px] font-bold leading-snug text-pretty">{coach}</p>
        </div>
      </div>

      <h3 data-tour="hoy-para-hoy" className="mt-5 text-base font-extrabold text-ink">{tx("Para hoy")}</h3>
      <ul className="mt-2 grid gap-2 sm:grid-cols-3">
        {recs.map(({ I, title, body }) => (
          <li key={title} className="flex items-start gap-2.5 rounded-2xl bg-cream p-3">
            <I weight="duotone" className="mt-0.5 size-5 shrink-0 text-banana-ink" aria-hidden />
            <span className="min-w-0"><span className="block text-sm font-extrabold text-ink first-letter:uppercase">{title}</span><span className="block text-sm text-body text-pretty">{body}</span></span>
          </li>
        ))}
      </ul>

      {info.advance ? (
        <div data-tour="hoy-adelantar" className="mt-4 rounded-2xl border border-line p-4">
          <p className="font-extrabold text-ink">{tx("¿Con ganas de entrenar hoy?")}</p>
          <p className="mt-1 text-sm text-body text-pretty">
            {info.advance.freedDay
              ? tx("Puedes adelantar {name} ({mins} min). Tu semana se corre un día y el {day} te queda libre.", { name: tx(info.advance.name), mins: info.advance.mins, day: info.advance.freedDay })
              : tx("Puedes hacer {name} ({mins} min), la sesión que te queda pendiente, y cerrar la semana completa.", { name: tx(info.advance.name), mins: info.advance.mins })}
          </p>
          <Link href="/app/entreno" data-cta="hoy-adelantar" className="btn-primary mt-3 h-12 w-full sm:w-auto sm:px-6">{tx("Entrenar hoy")}<ArrowRight weight="bold" className="size-4" aria-hidden /></Link>
        </div>
      ) : info.earned ? (
        <div className="mt-4 rounded-2xl border border-line p-4">
          <p className="font-extrabold text-ink">{tx("¿Igual quieres moverte?")}</p>
          <p className="mt-1 text-sm text-body text-pretty">{tx("Un exprés de 10 minutos, sin equipo, suma a tu racha sin cansarte para tu próximo entreno.")}</p>
          <Link href="/app/entreno?expres=10" data-cta="hoy-expres-descanso" className="btn-ghost mt-3 h-12 w-full sm:w-auto sm:px-6"><Lightning weight="duotone" className="size-4" aria-hidden />{tx("Hacer 10 minutos")}</Link>
        </div>
      ) : null}

      {info.tomorrow && <p className="mt-3 rounded-2xl bg-cream px-3 py-2.5 text-sm text-ink"><b>{tx("Mañana te espera:")}</b> {tx(info.tomorrow)}</p>}
    </section>
  );
}
