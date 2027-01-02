// Estado de la verificación de identidad en Mi perfil: invitación, en revisión, verificado o rechazado (con motivo).
import Link from "next/link";
import { ArrowRight, Clock, IdentificationCard, WarningCircle } from "@/components/icons";
import { VerifiedMark } from "@/components/community/flair";
import { DOC_LABEL, type DocType } from "@/lib/identity";
import { dayIn } from "@/lib/i18n/plan-text";
import { rich } from "@/lib/i18n/rich";
import { getLocale } from "@/lib/i18n/server";
import { tr } from "@/lib/i18n/t";
import type { MyVerification } from "@/lib/profile-power-server";

export async function VerifyCard({ s }: { s: MyVerification }) {
  const locale = await getLocale();
  const t = tr(locale);
  const fmt = (iso: string | null) => (iso ? dayIn(iso, locale) : "");
  if (s?.status === "aprobada") {
    return (
      <section className="card flex items-center gap-3 p-4" aria-label={t("Verificación de identidad")}>
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-peel/10"><VerifiedMark className="size-8" label={false} /></span>
        <div className="min-w-0 flex-1">
          <p className="font-extrabold text-ink">{t("Identidad verificada")}</p>
          <p className="text-sm text-muted">{t("{doc}, desde el {date}. Ya borramos las fotos.", { doc: t(DOC_LABEL[s.docType as DocType] ?? "Documento"), date: fmt(s.reviewedAt) })}</p>
        </div>
        <Link href="/app/perfil/verificar" className="tap inline-flex h-11 shrink-0 items-center px-2 text-sm font-bold text-muted underline hover:text-ink">{t("Gestionar")}</Link>
      </section>
    );
  }
  if (s?.status === "pendiente") {
    return (
      <section className="card flex items-center gap-3 p-4" aria-label={t("Verificación de identidad")}>
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-banana-soft text-banana-ink"><Clock weight="duotone" className="size-6" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-extrabold text-ink">{t("Verificación en revisión")}</p>
          <p className="text-sm text-muted">{t("La enviaste el {date}. Te avisamos en la campanita cuando esté lista.", { date: fmt(s.submittedAt) })}</p>
        </div>
        <Link href="/app/perfil/verificar" className="tap inline-flex h-11 shrink-0 items-center px-2 text-sm font-bold text-muted underline hover:text-ink">{t("Ver")}</Link>
      </section>
    );
  }
  return (
    <section className="card overflow-hidden" aria-labelledby="verif-t">
      <div className="flex items-start gap-3 p-4 sm:p-5">
        <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${s?.status === "rechazada" ? "bg-bad/10 text-bad" : "bg-ink text-banana"}`}>
          {s?.status === "rechazada" ? <WarningCircle weight="duotone" className="size-6" /> : <IdentificationCard weight="duotone" className="size-6" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="verif-t" className="font-extrabold text-ink">{t(s?.status === "rechazada" ? "No pudimos verificar tu identidad" : "Verifica tu identidad")}</h2>
          <p className="mt-0.5 text-sm text-muted">
            {s?.status === "rechazada" ? t("Motivo: {reason}. Puedes enviarla de nuevo.", { reason: t(s.rejectionReason ?? "sin detalle") }) : rich(t("Gana el sello {b} junto a tu nombre y +10 puntos de perfil. Toma 2 minutos con tu cédula, DIMEX, pasaporte o el documento de tu país."), { b: <b className="text-ink">{t("Verificado")}</b> })}
          </p>
          <Link href="/app/perfil/verificar" className="btn-primary mt-3 h-11 px-5 text-sm">{t(s?.status === "rechazada" ? "Enviar de nuevo" : "Verificar mi identidad")}<ArrowRight weight="bold" className="size-4" /></Link>
        </div>
      </div>
    </section>
  );
}
