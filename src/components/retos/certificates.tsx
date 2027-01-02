// Medallas y certificados de retos completados (Retos y Mi perfil). Solo retos realmente completados.
import { translateContent } from "@/lib/i18n/content";
import { dateIn } from "@/lib/i18n/plan-text";
import { getPrefs } from "@/lib/i18n/server";
import { tr } from "@/lib/i18n/t";
import { BananaMedal, BrandIcon } from "@/components/icons";
import type { Challenge } from "@/lib/challenges";
import { ChallengeCover } from "./cover";

/** `span`: duración a mostrar (los programas dicen "8 semanas"; los retos, sus días). */
export async function Certificates({ done, title, empty }: { done: { c: Challenge; at: string; span?: string }[]; title?: string; empty?: string }) {
  const { locale } = await getPrefs();
  const t = tr(locale), tc = (s: string) => translateContent(locale, s);
  return (
    <section className="card p-5" aria-labelledby="certs-t">
      <h2 id="certs-t" className="flex items-center gap-2 font-extrabold text-ink"><BananaMedal className="size-6 text-banana-ink" />{title ?? t("Medallas y certificados")}</h2>
      {done.length ? (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {done.map((d, i) => (
            <li key={`${d.c.id}-${i}`} className="overflow-hidden rounded-2xl border border-banana/50 bg-cream">
              <ChallengeCover c={d.c} className="h-14" chip={false}>
                <span className="absolute left-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-xl bg-white text-banana-ink shadow-soft"><BrandIcon name={d.c.icon} className="size-6" /></span>
              </ChallengeCover>
              <div className="p-3">
                <p className="text-[11px] font-bold uppercase tracking-[.12em] text-banana-ink">{d.c.kind === "programa" ? t("Certificado de programa") : t("Certificado de reto")}</p>
                <p className="font-extrabold leading-tight text-ink">{tc(d.c.badge)}</p>
                <p className="mt-0.5 text-xs text-muted">{t("{title}: {span}, completado el {date}", { title: tc(d.c.title), span: d.span ?? t("{n} días", { n: d.c.days }), date: dateIn(d.at + "T12:00:00", locale) })}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-sm text-muted">{empty ?? t("Termina tu primer reto para ganar tu medalla y tu certificado.")}</p>}
    </section>
  );
}
