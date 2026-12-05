// #357: garantías de 7 días pendientes. El plan ya se cortó al pedirla; falta devolver el dinero en el panel del procesador
// y marcarla aquí. Solo lectura con service_role; las acciones vuelven a validar el rol (garantia-actions.ts).
import Link from "next/link";
import { ConfirmAction } from "@/components/admin/action-form";
import { Empty, SectionHeading, Table, Td, Th, fmtDateTime, money, rowAction, rowActionDanger, textareaSm, tr } from "@/components/admin/ui";
import { adminClient } from "@/lib/supabase/admin";
import { resolveRefund } from "@/app/admin/garantia-actions";

type Row = { id: number; user_id: string; provider: string; reference: string | null; plan: string; billing: string; amount_minor: number; paid_at: string; reason: string | null; requested_at: string };
const PLAN: Record<string, string> = { entreno: "Entreno", completo: "Entreno + Nutrición" };
const PANEL: Record<string, [string, string]> = { onvo: ["ONVO", "https://dashboard.onvopay.com"], tilopay: ["Tilopay", "https://app.tilopay.com"], stripe: ["Stripe", "https://dashboard.stripe.com/payments"] };

export async function Garantias({ demo }: { demo: boolean }) {
  const db = demo ? null : adminClient();
  let rows: Row[] = [];
  const names = new Map<string, string>();
  if (db) {
    const { data } = await db.from("refund_requests").select("id,user_id,provider,reference,plan,billing,amount_minor,paid_at,reason,requested_at").eq("status", "pendiente").order("requested_at", { ascending: true }).limit(50);
    rows = (data as Row[] | null) ?? [];
    if (rows.length) {
      const { data: p } = await db.from("profiles").select("id,full_name").in("id", rows.map((r) => r.user_id));
      for (const x of p ?? []) names.set(x.id as string, (x.full_name as string | null) || "Sin nombre");
    }
  }
  return (
    <section id="garantia" aria-labelledby="p-garantia" className="space-y-2.5 scroll-mt-24">
      <SectionHeading id="p-garantia" title="Garantía de 7 días" desc="El plan ya quedó cortado. Devuelve el monto en el panel del procesador y márcalo aquí: la persona recibe el aviso en la app." />
      {!rows.length ? <Empty title="Sin devoluciones pendientes">{demo ? "En el modo demo no se leen solicitudes." : "Cuando alguien pida su garantía desde Mi plan aparece aquí."}</Empty> : (
        <Table caption="Solicitudes pendientes, la más antigua primero" minWidth={720}>
          <thead className="border-b border-line"><tr><Th>Persona</Th><Th>Plan</Th><Th className="text-right">Devolver</Th><Th>Dónde</Th><Th>Pedida</Th><Th>Motivo</Th><Th><span className="sr-only">Acciones</span></Th></tr></thead>
          <tbody>{rows.map((r) => {
            const [name, url] = PANEL[r.provider] ?? [r.provider, "#"];
            return (
              <tr key={r.id} className={tr}>
                <Td><Link href={`/admin/usuarios/${r.user_id}`} className="font-semibold text-ink underline decoration-ink/30 underline-offset-4">{names.get(r.user_id) ?? "Cuenta"}</Link></Td>
                <Td>{PLAN[r.plan] ?? r.plan} {r.billing === "anual" ? "anual" : "mensual"}</Td>
                <Td className="text-right font-bold tabular-nums">{money(r.amount_minor / 100)}</Td>
                <Td><a href={url} target="_blank" rel="noopener noreferrer" className="underline">{name}</a>{r.reference && <span className="block text-xs text-muted break-all">{r.reference}</span>}</Td>
                <Td className="whitespace-nowrap">{fmtDateTime(r.requested_at)}</Td>
                <Td className="text-muted">{r.reason ?? "Sin motivo"}</Td>
                <Td className="whitespace-nowrap">
                  <ConfirmAction action={resolveRefund} triggerClassName={rowAction} trigger="Marcar reembolsado" title="Marcar como reembolsada" hidden={{ id: r.id, status: "reembolsado" }} confirmLabel="Ya lo devolví"
                    description={`Confirma que ya devolviste ${money(r.amount_minor / 100)} en ${name}. Le avisamos en la app.`} />
                  <ConfirmAction action={resolveRefund} danger triggerClassName={rowActionDanger} trigger="Rechazar" title="Rechazar la solicitud" hidden={{ id: r.id, status: "rechazado" }} confirmLabel="Rechazar"
                    description="Solo si no corresponde (por ejemplo, un contracargo ya abierto). El plan sigue cortado.">
                    <div><label htmlFor={`g-r-${r.id}`} className="mb-1 block text-xs font-bold text-ink">Motivo</label>
                      <textarea id={`g-r-${r.id}`} name="reason" required minLength={4} maxLength={300} rows={2} className={textareaSm} /></div>
                  </ConfirmAction>
                </Td>
              </tr>
            );
          })}</tbody>
        </Table>
      )}
    </section>
  );
}
