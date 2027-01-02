// Km por semana (últimas 8): en Correr y en Progreso.
import { dayIn } from "@/lib/i18n/plan-text";
import { getPrefs } from "@/lib/i18n/server";
import { tr } from "@/lib/i18n/t";

export async function WeeklyKm({ weeks, title: title0 }: { weeks: { weekStart: string; km: number }[]; title?: string }) {
  const { locale } = await getPrefs();
  const t = tr(locale);
  const title = title0 ?? t("Km por semana");
  const max = Math.max(1, ...weeks.map((w) => w.km));
  const now = weeks[weeks.length - 1];
  return (
    <section className="card p-5 space-y-3" aria-labelledby="km-sem">
      <div className="flex items-baseline justify-between gap-3"><h2 id="km-sem" className="text-xl font-extrabold text-ink">{title}</h2><p className="text-sm font-semibold text-muted tabular-nums">{t("Esta semana: {km} km", { km: now?.km ?? 0 })}</p></div>
      <ol className="grid grid-cols-8 items-end gap-2 h-32" aria-label={title}>
        {weeks.map((w, i) => (
          <li key={w.weekStart} className="flex h-full flex-col items-center justify-end gap-1" aria-label={t("Semana del {d}: {km} km", { d: dayIn(w.weekStart + "T12:00:00", locale), km: w.km })}>
            <span className="text-[11px] tabular-nums text-muted">{w.km ? w.km : ""}</span>
            <span className={`w-full rounded-t-md ${i === weeks.length - 1 ? "bg-[var(--run)]" : "bg-ink/80"}`} style={{ height: `${Math.max(w.km ? 6 : 2, (w.km / max) * 88)}px` }} />
            <span className="text-[11px] text-muted">{Number(w.weekStart.slice(8))}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
