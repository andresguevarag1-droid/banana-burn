// "Tu nivel" en Hoy (14 dic): el nivel deja de ser una línea al fondo de "Tu semana" y pasa a tener su propia tarjeta,
// con cuánto falta para el siguiente y las formas de subir hoy, cada una con su botón y marcada cuando ya la hiciste.
import Link from "next/link";
import { ArrowRight, BananaFlame, Barbell, BowlFood, CalendarCheck, CheckCircle, Scales } from "@/components/icons";
import { rich } from "@/lib/i18n/rich";
import { ProgressBar } from "@/components/progress-bar";
import { LevelBadge } from "@/components/levels/level-badge";
import { CHECKIN_XP, MEAL_XP, MEAL_XP_DAILY_MAX, SET_XP, WEIGH_XP } from "@/lib/gamify";
import type { XpSummary } from "@/lib/xp-server";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locale";
import { tr } from "@/lib/i18n/t";

const n = (x: number) => x.toLocaleString("es-419");

export function LevelHoy({ s, training, nutrition, sex = null, locale = DEFAULT_LOCALE }: { s: XpSummary; training: boolean; nutrition: boolean; sex?: string | null; locale?: Locale }) {
  const tx = tr(locale);
  const ways = [
    ...(training ? [{ href: "/app/entreno", label: tx("Entrenar"), xp: tx("+{xp} XP por serie", { xp: SET_XP }), done: s.sources.workout, icon: Barbell }] : []),
    { href: "/app#registro", label: tx("Registro del día"), xp: `+${CHECKIN_XP} XP`, done: s.sources.checkin, icon: CalendarCheck },
    { href: "/app/progreso", label: tx("Pesarte"), xp: `+${WEIGH_XP} XP`, done: s.sources.weigh, icon: Scales },
    ...(nutrition ? [{ href: "/app/nutricion", label: tx("Registrar comida"), xp: `+${MEAL_XP} XP`, done: s.sources.meals >= MEAL_XP_DAILY_MAX, icon: BowlFood }] : []),
  ];
  const left = ways.filter((w) => !w.done).length;
  const risk = s.streak.days > 0 && !s.streak.todayDone;
  return (
    <section className="overflow-hidden rounded-[1.75rem] bg-banana shadow-soft" aria-labelledby="nivel-hoy-t">
      <div className="flex items-center gap-4 p-4 sm:p-5">
        <Link href="/app/niveles" className="pressable shrink-0 rounded-2xl" aria-label={tx("Ver mis niveles")}><LevelBadge idx={s.level.idx} size="lg" sex={sex} /></Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-ink">{tx("Tu nivel")}</p>
          <h2 id="nivel-hoy-t" className="truncate text-2xl font-extrabold leading-tight tracking-tight text-ink">{tx(s.level.n)}</h2>
          <ProgressBar value={s.level.progress} min={0.04} className="mt-2 h-2.5" fill="bg-ink" track="bg-ink/15" label={`${n(s.total)} XP`} />
          <p className="mt-1.5 text-sm text-body">{s.next ? rich(tx("Te faltan {xp} para {name}"), { xp: <b className="tabular-nums text-ink">{n(s.next.xpLeft)} XP</b>, name: tx(s.next.name) }) : tx("Nivel máximo alcanzado")}</p>
        </div>
      </div>
      <div className="rounded-t-[1.5rem] bg-white p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-extrabold text-ink">{left ? tx("Cómo subir hoy") : tx("Hoy ya sumaste todo")}</h3>
          <span className="text-xs font-bold tabular-nums text-peel">{tx("+{xp} XP hoy", { xp: n(s.today.xp) })}</span>
        </div>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {ways.map((w) => (
            <li key={w.label}>
              <Link href={w.href} className={`pressable flex min-h-12 items-center gap-3 rounded-2xl border px-3 py-2 ${w.done ? "border-peel/30 bg-peel/5" : "border-line bg-cream hover:border-ink/30"}`}>
                <span className={`grid size-8 shrink-0 place-items-center rounded-xl ${w.done ? "text-peel" : "bg-banana-soft text-banana-ink"}`}>{w.done ? <CheckCircle weight="fill" className="size-5" /> : <w.icon weight="duotone" className="size-4" />}</span>
                <span className="min-w-0 flex-1 text-sm font-bold text-ink">{w.label}</span>
                <span className={`shrink-0 text-xs font-bold tabular-nums ${w.done ? "text-peel" : "text-banana-ink"}`}>{w.done ? tx("Hecho") : w.xp}</span>
              </Link>
            </li>
          ))}
        </ul>
        {risk ? (
          <p className="mt-3 flex items-start gap-2 text-sm text-body"><BananaFlame weight="duotone" className="mt-0.5 size-5 shrink-0 text-ember-ink" /><span>{rich(tx("Tu racha de {days} se corta a medianoche. Cualquiera de estas la mantiene."), { days: <b className="text-ember-ink">{tx(s.streak.days === 1 ? "1 día" : "{n} días", { n: s.streak.days })}</b> })}</span></p>
        ) : null}
        <Link href="/app/niveles" className="tap mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-bold text-muted hover:text-ink">{tx("Ver niveles y recompensas")} <ArrowRight weight="bold" className="size-3.5" /></Link>
      </div>
    </section>
  );
}
