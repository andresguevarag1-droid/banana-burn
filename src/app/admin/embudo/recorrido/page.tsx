// Recorrido de cada persona: lista de visitas y, al abrir una, todo lo que hizo en orden. Solo lectura.
import Link from "next/link";
import { requireSection } from "@/lib/admin-auth";
import { canSee } from "@/lib/admin-perms";
import { isUuid } from "@/lib/admin-validate";
import { adminClient } from "@/lib/supabase/admin";
import { DemoNotice, Empty, Kpi, Notice, PageHeader, SubTabs, Table, Td, Th, fmtDateTime, fmtNum, link, panel, trHover } from "@/components/admin/ui";
import { ID, STAGE_NAMES, eventLabel, secsText, type Visit } from "@/lib/recorrido";
import { loadRecorridos, type Recorridos } from "@/lib/recorrido-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recorrido" };
const PATH = "/admin/embudo/recorrido", SHOW = 150;
const hour = (iso: string) => new Date(iso).toLocaleTimeString("es-419", { hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: "America/Costa_Rica" });

export default async function Recorrido({ searchParams }: { searchParams: Promise<{ dias?: string; u?: string; n?: string; paso?: string }> }) {
  const v = await requireSection("embudo");
  const sp = await searchParams;
  const days = sp.dias === "1" ? 1 : sp.dias === "30" ? 30 : 7;
  const user = isUuid(sp.u ?? "") ? sp.u : undefined, vid = ID.test(sp.n ?? "") ? sp.n : undefined;
  const names = canSee(v.role, "usuarios");
  const admin = v.demo ? null : adminClient();
  const data: Recorridos | null = admin ? await loadRecorridos(admin, { days: user || vid ? 90 : days, user, vid }).catch(() => null) : null;
  const who = (x: Visit) => (x.userId ? (names ? data?.who.get(x.userId)?.name ?? "Con cuenta" : "Con cuenta") : "Sin cuenta");
  const source = (x: Visit) => [x.source.src, x.source.camp].filter(Boolean).join(", ") || "Directo";

  if (user || vid) {
    const vs = data?.visits ?? [];
    return (
      <div className="space-y-6">
        <PageHeader title={vs[0] ? who(vs[0]) : "Recorrido"} back={{ href: PATH, label: "Recorridos" }} desc="Todo lo que hizo, visita por visita, en hora de Costa Rica. La más reciente primero." />
        {!data && !v.demo && <Notice tone="warn" title="No pudimos leer el recorrido">Recarga en un momento.</Notice>}
        {data && !vs.length && <Empty title="Todavía no hay visitas registradas">El recorrido se guarda desde el 26 de diciembre de 2026.</Empty>}
        {vs.map((x) => (
          <section key={x.sid} className={`${panel} p-4`} aria-label={`Visita del ${fmtDateTime(x.start)}`}>
            <h2 className="font-bold text-ink">{fmtDateTime(x.start)}</h2>
            <p className="text-sm text-muted">Llegó por: {source(x)}. Tiempo a la vista: {secsText(x.secs)}. Llegó hasta: {x.reached}.</p>
            <ol className="mt-3 space-y-1.5 border-l-2 border-line pl-4 text-sm">
              {x.events.map((e) => { const t = eventLabel(e); return t && <li key={e.id} className="flex gap-3"><span className="w-24 shrink-0 text-muted tabular-nums">{hour(e.created_at)}</span><span className="min-w-0 break-words text-ink">{t}</span></li>; })}
            </ol>
          </section>
        ))}
      </div>
    );
  }
  const all = data?.visits ?? [], stage = STAGE_NAMES.includes(sp.paso ?? "") ? sp.paso : undefined, list = stage ? all.filter((x) => x.reached === stage) : all;
  const secs = all.map((x) => x.secs).sort((a, b) => a - b);
  return (
    <div className="space-y-6">
      <PageHeader title="Recorrido de cada persona" back={{ href: "/admin/embudo", label: "Embudo" }} desc="Cada visita desde que entra hasta que se va: pantallas, tiempo, toques y hasta dónde llegó. Sin el equipo. Abre una para verla paso a paso." />
      {v.demo && <DemoNotice />}
      <SubTabs label="Periodo" items={([[1, "24 horas"], [7, "7 días"], [30, "30 días"]] as const).map(([d, label]) => ({ href: `${PATH}?dias=${d}`, label, current: d === days }))} />
      {!data && !v.demo && <Notice tone="warn" title="No pudimos leer las visitas">Recarga en un momento.</Notice>}
      {data?.capped && <Notice title="Hay más actividad de la que cabe aquí">Elige un periodo más corto para verla completa.</Notice>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Visitas" value={fmtNum(all.length)} />
        <Kpi label="Personas" value={fmtNum(new Set(all.map((x) => x.userId ?? x.vid)).size)} hint="Un navegador sin cuenta cuenta como una" />
        <Kpi label="Tiempo típico" value={secsText(secs[Math.floor(secs.length / 2)] ?? 0)} hint="La mitad se queda menos y la mitad más" />
      </div>
      <nav aria-label="Hasta dónde llegaron" className="flex flex-wrap gap-2 text-sm">
        {[undefined, ...STAGE_NAMES].map((k) => { const n = k ? all.filter((x) => x.reached === k).length : all.length; return (!k || n > 0) && <Link key={k ?? "todas"} href={`${PATH}?dias=${days}${k ? `&paso=${encodeURIComponent(k)}` : ""}`} aria-current={k === stage || undefined} className={`inline-flex min-h-10 items-center rounded-full border px-3 font-semibold ${k === stage ? "border-ink bg-ink text-white" : "border-line bg-white text-ink"}`}>{k ?? "Todas"} {fmtNum(n)}</Link>; })}
      </nav>
      {list.length ? (
        <Table caption="Visitas" captionHidden minWidth={760}>
          <thead><tr><Th>Cuándo</Th><Th>Quién</Th><Th>Llegó por</Th><Th>Llegó hasta</Th><Th>Última pantalla</Th><Th className="text-right">Tiempo</Th></tr></thead>
          <tbody>{list.slice(0, SHOW).map((x) => (
            <tr key={x.sid} className={trHover}>
              <Td><Link href={`${PATH}?${x.userId ? `u=${x.userId}` : `n=${x.vid}`}`} className={link}>{fmtDateTime(x.start)}</Link></Td>
              <Td>{who(x)}</Td><Td>{source(x)}</Td><Td>{x.reached}</Td><Td>{x.last}</Td><Td className="text-right tabular-nums">{secsText(x.secs)}</Td>
            </tr>
          ))}</tbody>
        </Table>
      ) : data && <Empty title="Todavía no hay visitas registradas">El recorrido se guarda desde el 26 de diciembre de 2026.</Empty>}
      {list.length > SHOW && <p className="text-sm text-muted">Se muestran las {SHOW} más recientes de {fmtNum(list.length)}.</p>}
    </div>
  );
}
