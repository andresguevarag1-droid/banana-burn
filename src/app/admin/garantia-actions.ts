"use server";
// #357: garantía de 7 días. El equipo devuelve el dinero en el panel del procesador y aquí la marca como reembolsada (o la
// rechaza con un motivo). Solo superadmin ("users.manage"), con motivo y auditada. Desde aquí no se mueve dinero.
import { revalidatePath } from "next/cache";
import { DEMO_MSG, audit, fail, ok, run } from "@/lib/admin-action-kit";
import type { ActionState } from "@/app/admin/actions";
import * as val from "@/lib/admin-validate";
import { ValidationError } from "@/lib/admin-validate";
import { resolveGuarantee } from "@/lib/garantia-server";

export async function resolveRefund(_: ActionState, fd: FormData): Promise<ActionState> {
  return run("users.manage", fd, async ({ v, sb }) => {
    const id = Number(val.text(fd, "id", { label: "Solicitud", required: true, max: 20 }));
    if (!Number.isInteger(id) || id <= 0) throw new ValidationError("Solicitud inválida.");
    const status = val.text(fd, "status", { label: "Estado", required: true, max: 20 });
    if (status !== "reembolsado" && status !== "rechazado") throw new ValidationError("Estado inválido.");
    const note = val.text(fd, "reason", { label: "Nota", required: status === "rechazado", min: status === "rechazado" ? 4 : 0, max: 300 });
    if (!val.bool(fd, "confirm")) throw new ValidationError("Confirma la acción marcando la casilla.");
    if (!sb) return ok(`Solicitud actualizada${DEMO_MSG}`);
    try {
      const r = await resolveGuarantee(id, v.id, status, note || null);
      await audit(sb, v, status === "reembolsado" ? "refund.marked" : "refund.rejected", String(r.user_id), { request: id, amount_minor: r.amount_minor, note: note || null });
      revalidatePath("/admin/pagos");
      return ok(status === "reembolsado" ? "Marcada como reembolsada. Le avisamos en la app. Quedó en auditoría." : "Solicitud rechazada. Quedó en auditoría.");
    } catch (e) {
      return fail(e instanceof Error && e.message ? e.message : "No pudimos actualizar la solicitud.");
    }
  });
}
