// Resumen de running en Hoy: aparece si corriste en las últimas 3 semanas o tienes la Temporada Running.
// km de la semana, mejor ritmo y lo que sigue. Hoy nunca se rompe por esto: si algo falla, no aparece.
import Link from "next/link";
import { ArrowRight, Sneaker } from "@/components/icons";
import type { Viewer } from "@/lib/supabase/server";
import { getRunningView } from "@/lib/running-server";
import { weekRecap } from "@/lib/run-badges";
import { addDays } from "@/lib/run-plan";
import { runLang } from "@/lib/i18n/run-lang";
import { DEFAULT_LOCALE, type Locale, type Units } from "@/lib/i18n/locale";

/** `locale` y `units`: los de la cuenta. */
export async function RunHoy({ v, locale = DEFAULT_LOCALE, units = "metric" }: { v: Viewer; locale?: Locale; units?: Units }) {
  const L = runLang(locale, units), { t } = L;
  try {
    const r = await getRunningView(v);
    const recent = r.runs.some((x) => x.day >= addDays(r.today, -21));
    if (!recent && !r.owned) return null;
    const w = weekRecap(r.runs, r.today);
    const next = r.owned && r.next ? (r.next.status === "hoy" ? t("Hoy: {title}, {detail}", { title: L.text(r.next.title).toLowerCase(), detail: L.text(r.next.detail) }) : t("Siguiente: {title}", { title: L.text(r.next.title).toLowerCase() }))
      : r.daysToRace != null ? t(r.daysToRace === 1 && locale !== DEFAULT_LOCALE ? "Falta 1 día para tu carrera" : "Faltan {n} días para tu carrera", { n: r.daysToRace }) : null;
    return (
      <Link href="/app/correr" className="card flex items-center gap-4 p-4 transition-transform duration-150 active:scale-[.99]" aria-label={t("Banana Run: tu semana de running")}>
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--run)] text-white"><Sneaker weight="duotone" className="size-6" /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold text-ink">{!w.runs ? L.u("Esta semana: {km} km", "Esta semana: {km} mi", { km: L.num(w.km) }) : w.runs === 1 ? L.u("Esta semana: {km} km, 1 carrera", "Esta semana: {km} mi, 1 carrera", { km: L.num(w.km) }) : L.u("Esta semana: {km} km, {n} carreras", "Esta semana: {km} mi, {n} carreras", { km: L.num(w.km), n: w.runs })}</span>
          <span className="block truncate text-sm text-muted">{[w.bestPace ? L.u("Mejor ritmo {pace}/km", "Mejor ritmo {pace}/mi", { pace: L.pace(w.bestPace) }) : null, next].filter(Boolean).join(". ") || t("Sal a correr y registra tu carrera.")}</span>
        </span>
        <ArrowRight className="size-5 shrink-0 text-muted" />
      </Link>
    );
  } catch (e) {
    console.error("[running] hoy", e instanceof Error ? e.name : "error");
    return null;
  }
}
