import Link from "next/link";
import { redirect } from "next/navigation";
import { NoDisponible } from "@/components/no-disponible";
import { ArrowLeft } from "@/components/icons";
import { getViewer } from "@/lib/supabase/server";
import { getRun, listRuns } from "@/lib/runs-server";
import { getRunningSeason } from "@/lib/running-server";
import { newBests } from "@/lib/run-fitness";
import { ShareRunToCommunity } from "@/components/correr/run-social";
import { fmtDuration, fmtPace, type Split } from "@/lib/runs";
import { DEFAULT_LOCALE } from "@/lib/i18n/locale";
import { getPrefs } from "@/lib/i18n/server";
import { runLang, type RunLang } from "@/lib/i18n/run-lang";
import { RunMap } from "@/components/correr/run-map";
import { RunShare, RunDelete } from "@/components/correr/run-actions";

/** En inglés no es "race" (la carrera objetivo): es una salida a correr ya registrada. */
export const generateMetadata = async () => { const { locale } = await getPrefs(); return { title: locale === DEFAULT_LOCALE ? "Tu carrera" : "Your run" }; };

function PaceChart({ splits, L }: { splits: Split[]; L: RunLang }) {
  const full = splits.map((s, i) => ({ km: s.km, pace: Number.isInteger(s.km) ? s.seconds : Math.round(s.seconds / (s.km - (splits[i - 1]?.km ?? 0))) }));
  if (full.length < 2) return null;
  const lo = Math.min(...full.map((s) => s.pace)) - 15, hi = Math.max(...full.map((s) => s.pace)) + 15;
  const W = 320, H = 120;
  const x = (i: number) => 16 + (i / (full.length - 1)) * (W - 32);
  const y = (p: number) => 10 + ((p - lo) / (hi - lo)) * (H - 30);
  return (
    <figure className="card p-5 space-y-2">
      <figcaption className="text-xl font-extrabold text-ink">{L.u("Ritmo por kilómetro", "Ritmo por milla")}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${L.u("Ritmo por kilómetro", "Ritmo por milla")}: ${full.map((s) => `${L.u("km {n}", "milla {n}", { n: s.km })}, ${fmtPace(s.pace)}`).join("; ")}`}>
        <polyline points={full.map((s, i) => `${x(i)},${y(s.pace)}`).join(" ")} fill="none" style={{ stroke: "var(--run)" }} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        {full.map((s, i) => <g key={s.km}><circle cx={x(i)} cy={y(s.pace)} r={4} style={{ fill: "var(--run)" }} /><text x={x(i)} y={H - 4} textAnchor="middle" fontSize="10" fill="#6B6B6B">{s.km}</text></g>)}
      </svg>
      <p className="text-xs text-muted">{L.t("Más arriba es más rápido.")}</p>
    </figure>
  );
}

export default async function Carrera({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await getViewer();
  if (!v) redirect(`/entrar?next=/app/correr/${id}`);
  const r = await getRun(v, id);
  const { locale, units } = await getPrefs();
  const L = runLang(locale, units), { t } = L;
  if (!r) return <NoDisponible />;
  // Marcas nuevas de esta carrera (Temporada Running): contra las carreras anteriores.
  const [rs, all] = await Promise.all([getRunningSeason(v), listRuns(v, 400)]);
  const before = all.filter((x) => x.id !== r.id && (x.startedAt < r.startedAt));
  const prs = rs.owned ? newBests(before, r) : [];
  const PR_LABEL = { km1: "Mejor 1 km", km5: "Mejores 5 km", km10: "Mejores 10 km", km21: "Mejores 21 km", longest: "Tu carrera más larga" } as const;
  const splits = L.splits(r.splits);
  return (
    <div className="space-y-5 animate-rise">
      <Link href="/app/correr" className="tap inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Correr")}</Link>
      <header><h1 className="text-3xl font-extrabold tracking-tight text-ink">{L.dist(r.distanceM)} {L.unit}</h1><p className="text-muted">{L.date(r.day)}</p></header>
      {prs.length > 0 && <section className="card border-2 border-[var(--run)] p-4" aria-label={t("Marcas nuevas")}><p className="font-extrabold text-ink">{t("Nueva marca personal")}</p><ul className="mt-2 flex flex-wrap gap-2">{prs.map((k) => <li key={k} className="chip h-8 bg-[var(--run)] text-sm font-bold text-white">{t(PR_LABEL[k])}</li>)}</ul></section>}
      <section className="card grid grid-cols-3 gap-3 p-5 text-center">
        <div><p className="text-xs font-bold uppercase tracking-[.12em] text-muted">{t("Tiempo")}</p><p className="text-2xl font-extrabold tabular-nums text-ink">{fmtDuration(r.movingS)}</p></div>
        <div><p className="text-xs font-bold uppercase tracking-[.12em] text-muted">{t("Ritmo")}</p><p className="text-2xl font-extrabold tabular-nums text-ink">{L.pace(r.paceSKm)}</p></div>
        <div><p className="text-xs font-bold uppercase tracking-[.12em] text-muted">{L.u("Km", "Millas")}</p><p className="text-2xl font-extrabold tabular-nums text-ink">{L.dist(r.distanceM)}</p></div>
      </section>
      <RunMap track={r.track} />
      <p className="text-xs text-muted">{L.u("Por tu privacidad, el mapa no muestra los primeros ni los últimos 200 m. Solo tú ves tus carreras.", "Por tu privacidad, el mapa no muestra los primeros ni los últimos 650 pies. Solo tú ves tus carreras.")}</p>
      {splits.length > 0 && (
        <ol className="card divide-y divide-line p-0" aria-label={t("Parciales")}>
          {splits.map((s) => <li key={s.km} className="flex justify-between px-5 py-2.5 text-sm"><span className="font-bold text-ink">{Number.isInteger(s.km) ? L.text(`Km ${s.km}`) : L.u("Últimos {n} m", "Últimas {n} mi", { n: L.miles ? (s.km % 1).toFixed(2) : Math.round((s.km % 1) * 1000) })}</span><span className="tabular-nums text-body">{Number.isInteger(s.km) ? `${fmtPace(s.seconds)}/${L.unit}` : fmtDuration(s.seconds)}</span></li>)}
        </ol>
      )}
      <PaceChart splits={splits} L={L} />
      <RunShare km={L.dist(r.distanceM)} time={fmtDuration(r.movingS)} pace={L.pace(r.paceSKm)} day={L.date(r.day)} splits={splits.filter((s) => Number.isInteger(s.km)).map((s) => s.seconds)} />
      <ShareRunToCommunity km={L.dist(r.distanceM)} time={fmtDuration(r.movingS)} pace={L.pace(r.paceSKm)} />
      <RunDelete id={r.id} />
    </div>
  );
}
