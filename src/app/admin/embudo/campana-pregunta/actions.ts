"use server";
// Envía la siguiente tanda de "¿Qué te faltó para empezar?". Solo admin (marketing.campaign) y solo al tocar el botón.
import { revalidatePath } from "next/cache";
import { DEMO_MSG, audit, fail, ok, run } from "@/lib/admin-action-kit";
import type { ActionState } from "@/app/admin/actions";
import * as val from "@/lib/admin-validate";
import { ValidationError } from "@/lib/admin-validate";
import { adminClient } from "@/lib/supabase/admin";
import { isEmailConfigured } from "@/lib/email/send";
import { sendQuestionBatch } from "@/lib/campana-pregunta-server";
import { QUESTION_KIND } from "@/lib/campana-pregunta";

export async function sendQuestion(_: ActionState, fd: FormData): Promise<ActionState> {
  return run("marketing.campaign", fd, async ({ v, sb }) => {
    if (!val.bool(fd, "confirm")) throw new ValidationError("Confirma el envío marcando la casilla.");
    if (!sb) return ok(`Enviarías los correos${DEMO_MSG}`);
    if (!isEmailConfigured()) return fail("El correo no está configurado: no se envió nada.");
    const admin = adminClient();
    if (!admin) return fail("Falta la llave de servicio de Supabase: no se envió nada.");
    try {
      const r = await sendQuestionBatch(admin);
      await audit(sb, v, "campaign.send", QUESTION_KIND, { ...r });
      revalidatePath("/admin/embudo/campana-pregunta");
      return ok(`Enviados: ${r.emailed}${r.failed ? `, ${r.failed} con error (se pueden reintentar)` : ""}${r.skipped ? `, ${r.skipped} omitidos por rebote o sin correo` : ""}. Quedan ${r.left}.`);
    } catch {
      return fail("El envío se detuvo. Recarga para ver cuántos quedan: a nadie le llega dos veces.");
    }
  });
}
