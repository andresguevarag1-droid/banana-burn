import Link from "next/link";
import { getViewer } from "@/lib/supabase/server";
import { getMyVerification } from "@/lib/profile-power-server";
import { ArrowLeft, Clock, ShieldCheck } from "@/components/icons";
import { VerifiedMark } from "@/components/community/flair";
import { DOC_LABEL, type DocType } from "@/lib/identity";
import { COUNTRY_NAME } from "@/lib/countries";
import { countryName } from "@/lib/i18n/names";
import { dateIn } from "@/lib/i18n/plan-text";
import { rich } from "@/lib/i18n/rich";
import { getLocale, getT } from "@/lib/i18n/server";
import { VerifyFlow, WithdrawButton } from "./flow";

export const generateMetadata = async () => ({ title: (await getT())("Verificar mi identidad") });

export default async function Verificar() {
  const v = (await getViewer())!;
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const fmt = (iso: string | null) => (iso ? dateIn(iso, locale) : "");
  const s = await getMyVerification(v).catch(() => null);
  return (
    <div className="space-y-5 animate-enter max-w-2xl">
      <Link href="/app/perfil" className="tap inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Mi perfil")}</Link>
      <header>
        <p className="eyebrow">{t("Perfil verificado")}</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink text-balance">{t("Verifica tu identidad")}</h1>
        <p className="mt-1 text-muted text-pretty">{rich(t("Con el sello {b} la tropa sabe que detrás de tu perfil hay una persona real. Suma 10 puntos a tu perfil y se ve junto a tu nombre en publicaciones, comentarios y el ranking."), { b: <b className="text-ink">{t("Verificado")}</b> })}</p>
      </header>

      {s?.status === "aprobada" ? (
        <section className="card p-5 space-y-4">
          <div className="flex items-center gap-3">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-peel/10"><VerifiedMark className="size-9" label={false} /></span>
            <div className="min-w-0">
              <p className="text-lg font-extrabold text-ink">{t("Tu identidad está verificada")}</p>
              <p className="text-sm text-muted">{t("{doc} ({country}), aprobada el {date}.", { doc: t(DOC_LABEL[s.docType as DocType] ?? "Documento"), country: countryName(s.country, COUNTRY_NAME[s.country] ?? s.country, locale), date: fmt(s.reviewedAt) })}</p>
            </div>
          </div>
          <p className="rounded-2xl bg-cream p-3 text-sm text-body">{t(s.filesDeleted ? "Ya borramos las fotos de tu documento y tu nombre como aparece en él." : "Estamos borrando las fotos de tu documento.")} {t("Solo guardamos el tipo de documento, el país, sus últimos 3 caracteres y el resultado.")}</p>
          <WithdrawButton label={t("Retirar mi verificación")} confirm={t("Pierdes el sello Verificado y sus 10 puntos de perfil. Borramos todo lo que queda de tu verificación.")} />
        </section>
      ) : s?.status === "pendiente" ? (
        <section className="card p-5 space-y-4">
          <div className="flex items-center gap-3">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-banana-soft text-banana-ink"><Clock weight="duotone" className="size-8" /></span>
            <div className="min-w-0">
              <p className="text-lg font-extrabold text-ink">{t("Tu verificación está en revisión")}</p>
              <p className="text-sm text-muted">{t("La enviaste el {date}. Te avisamos en la campanita cuando esté lista. Si no alcanzamos a revisarla en 30 días, borramos las fotos y puedes enviarla de nuevo.", { date: fmt(s.submittedAt) })}</p>
            </div>
          </div>
          <WithdrawButton label={t("Retirar y borrar mis fotos")} confirm={t("Borramos tus fotos y cancelamos la revisión. Puedes volver a enviarla cuando quieras.")} />
        </section>
      ) : (
        <>
          {s?.status === "rechazada" && (
            <p role="status" className="card border-bad/30 bg-bad/5 p-4 text-sm text-ink"><b>{t("No pudimos verificar tu identidad.")}</b> {t("Motivo: {reason}. Ya borramos las fotos; puedes enviarlas de nuevo.", { reason: t(s.rejectionReason ?? "sin detalle") })}</p>
          )}
          <VerifyFlow userId={v.id} demo={v.demo} defaultCountry={v.country ?? "CR"} />
        </>
      )}

      <p className="flex items-start gap-2 text-xs text-muted"><ShieldCheck weight="duotone" className="mt-0.5 size-4 shrink-0 text-peel" /><span>{rich(t("Tratamos tus datos según la Ley N.º 8968 de Costa Rica. Más detalle en la {link}."), { link: <Link href="/privacidad#identidad" className="underline">{t("política de privacidad")}</Link> })}</span></p>
    </div>
  );
}
