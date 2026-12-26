// Correo de Andrés a quien armó su plan y no pagó: cuántas personas lo reciben, la vista previa y el botón. Nada sale solo.
import { requireSection } from "@/lib/admin-auth";
import { can } from "@/lib/admin-perms";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { Kpi, Notice, PageHeader, SectionHeading, panel } from "@/components/admin/ui";
import { adminClient } from "@/lib/supabase/admin";
import { preguntaSinPagar } from "@/lib/email/templates";
import { loadQuestionAudience } from "@/lib/campana-pregunta-server";
import { QUESTION_BATCH } from "@/lib/campana-pregunta";
import { sendQuestion } from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata = { title: "¿Qué te faltó?" };

export default async function CampanaPregunta() {
  const v = await requireSection("embudo");
  const allowed = can(v.role, "marketing.campaign");
  const admin = v.demo ? null : adminClient();
  let count: { total: number; sent: number } | null = v.demo ? { total: 42, sent: 0 } : null;
  if (admin) count = await loadQuestionAudience(admin).then((a) => ({ total: a.targets.length, sent: a.sent })).catch(() => null);
  const mail = preguntaSinPagar({ name: "Ana", unsubscribe: "https://bananaburn.app/api/email/baja" });

  return (
    <div className="space-y-6">
      <PageHeader title="Correo: ¿Qué te faltó para empezar?" back={{ href: "/admin/embudo", label: "Embudo" }}
        desc="Un correo tuyo, una sola vez, a quien armó su plan desde el 1 de diciembre y no pagó. Las respuestas llegan a hola@bananaburn.app." />
      {!count && <Notice tone="warn" title="No pudimos leer la audiencia">No se puede enviar hasta que cargue. Recarga en un momento.</Notice>}
      {count && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Kpi label="Lo reciben" value={count.total} hint="Puede ser un poco menos: los correos que rebotaron se omiten" />
          <Kpi label="Ya enviados" value={count.sent} hint="Una sola vez por cuenta" />
        </div>
      )}
      <p className="text-sm text-muted text-pretty">No lo reciben: staff, testers, cortesías, H2U, quien ya pagó, tiene tarjeta guardada o un cobro en curso, quien se dio de baja y las cuentas de menos de 48 horas, que todavía reciben los recordatorios automáticos.</p>
      {!allowed ? <Notice title="Solo un admin puede enviar este correo">Puedes ver el conteo y la vista previa.</Notice> : count && count.total > 0 && (
        <section className={`${panel} p-5`} aria-labelledby="enviar">
          <SectionHeading id="enviar" title="Enviar" />
          <ActionForm action={sendQuestion} className="mt-3 space-y-3">
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" name="confirm" value="1" className="mt-1 size-4" required />
              <span>Revisé la vista previa. Enviar a {Math.min(QUESTION_BATCH, count.total)} de {count.total} personas.</span>
            </label>
            <Submit pendingText="Enviando…">Enviar</Submit>
          </ActionForm>
        </section>
      )}
      <section className="space-y-2" aria-labelledby="prev">
        <SectionHeading id="prev" title={`Vista previa: «${mail.subject}»`} />
        <iframe title="Vista previa del correo" srcDoc={mail.html} sandbox="" className={`${panel} h-[640px] w-full`} />
      </section>
    </div>
  );
}
