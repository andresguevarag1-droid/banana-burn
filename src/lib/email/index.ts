// Correos transaccionales listos para llamar desde otros módulos (auth, onboarding, pagos ONVO).
import "server-only";
// Todas las funciones son seguras sin variables de entorno: devuelven { ok:false, skipped:true } y no lanzan.
import { adminClient } from "@/lib/supabase/admin";
import { ONCE_DAY } from "@/lib/notify";
import { sendEmail, type SendResult } from "./send";
import { withLoginLinks } from "./login-link";
import * as T from "./templates";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/i18n/locale";

export { sendEmail, unsubscribeUrl, isEmailConfigured } from "./send";
export * as templates from "./templates";

/** Destinatario: pasa `userId` (se busca correo y nombre con service_role) y/o `to` + `name` directos. */
export type Recipient = { userId?: string; to?: string; name?: string };

async function resolve(r: Recipient): Promise<{ to: string; name: string; userId?: string } | null> {
  let to = r.to ?? "", name = r.name ?? "";
  if ((!to || !name) && r.userId) {
    const admin = adminClient();
    if (admin) {
      if (!to) { const { data } = await admin.auth.admin.getUserById(r.userId); to = data.user?.email ?? ""; }
      if (!name) { const { data } = await admin.from("profiles").select("full_name").eq("id", r.userId).maybeSingle(); name = (data?.full_name as string) ?? ""; }
    }
  }
  if (!to) return null;
  return { to, name: name || to.split("@")[0], userId: r.userId };
}

/** Idioma de la cuenta (profiles.locale, 0070). Sin cuenta o si falla la lectura: español. */
async function localeOf(userId?: string): Promise<Locale> {
  const admin = userId ? adminClient() : null;
  if (!admin || !userId) return DEFAULT_LOCALE;
  try {
    const { data } = await admin.from("profiles").select("locale").eq("id", userId).maybeSingle();
    const l = (data as { locale?: unknown } | null)?.locale;
    return isLocale(l) ? l : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

/** Reclama un envío único (bienvenida, plan listo). false si ya se había mandado. */
async function claimOnce(userId: string | undefined, kind: string): Promise<boolean> {
  const admin = userId ? adminClient() : null;
  if (!admin || !userId) return true;
  const { data, error } = await admin.from("notification_log")
    .upsert({ user_id: userId, kind, local_day: ONCE_DAY, channels: ["email"] }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
    .select("id");
  if (error) return true; // si la tabla aún no existe, no bloqueamos el correo (la idempotencia de Resend cubre reintentos)
  return (data?.length ?? 0) > 0;
}

/** Inserta un aviso en la campanita (service_role). */
export async function notifyInApp(userId: string, n: { kind: string; title: string; body?: string; url?: string }) {
  const admin = adminClient();
  if (!admin) return false;
  const { error } = await admin.from("notifications").insert({ user_id: userId, kind: n.kind, title: n.title, body: n.body ?? null, url: n.url ?? null });
  return !error;
}

const skip = (error = "sin destinatario"): SendResult => ({ ok: false, skipped: true, error });

/** Al crear la cuenta (primer login). Se manda una sola vez por usuario. */
export async function sendWelcomeEmail(r: Recipient): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  if (!(await claimOnce(to.userId, "bienvenida"))) return skip("ya enviado");
  return sendEmail(to.to, withLoginLinks(T.bienvenida({ name: to.name }), to.userId), { idempotencyKey: `bienvenida/${to.userId ?? to.to}`, tags: { kind: "bienvenida" } });
}

/** Al terminar el onboarding (/bienvenida). Una sola vez por usuario. */
export async function sendPlanReadyEmail(r: Recipient & Omit<Parameters<typeof T.planListo>[0], "name">): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  if (!(await claimOnce(to.userId, "plan_listo"))) return skip("ya enviado");
  const { userId: _u, to: _t, name: _n, ...plan } = r;
  void _u; void _t; void _n;
  return sendEmail(to.to, withLoginLinks(T.planListo({ name: to.name, ...plan }), to.userId), { idempotencyKey: `plan_listo/${to.userId ?? to.to}`, tags: { kind: "plan_listo" } });
}

type Pay = Omit<T.PaymentData, "name">;

/** Webhook ONVO: pago exitoso. `reference` (id del cargo) hace el envío idempotente. */
export async function sendPaymentReceipt(r: Recipient & Pay): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  return sendEmail(to.to, T.reciboPago({ ...r, name: to.name }), { idempotencyKey: r.reference ? `recibo/${r.reference}` : undefined, tags: { kind: "recibo" } });
}

/**
 * Cobro rechazado (webhook de renovación o primer cobro). También deja un aviso en la campanita.
 * `attempt` (#328, primer cobro): 1 = primer rechazo (pagoFallido), 2 = "Tu tarjeta no pasó otra vez", 3 = "Tu plan quedó en pausa".
 */
export async function sendPaymentFailed(r: Recipient & Pay & { retryDate?: string | null; updateUrl?: string; paused?: boolean; attempt?: 1 | 2 | 3 }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  const url = r.updateUrl?.startsWith("/") ? r.updateUrl : r.paused || r.attempt ? "/app/suscripcion" : "/app/perfil";
  if (to.userId) await notifyInApp(to.userId, r.attempt === 3
    ? { kind: "pago_fallido", title: "Tu plan quedó en pausa", body: "Cambia tu tarjeta y se reactiva en el momento. Tu progreso sigue guardado.", url }
    : r.attempt === 2
    ? { kind: "pago_fallido", title: "Tu tarjeta no pasó otra vez", body: "Llama a tu banco y autoriza Banana Burn, o cambia tu tarjeta.", url }
    : r.paused
    ? { kind: "pago_fallido", title: "No pudimos cobrar tu plan", body: "Cambia tu tarjeta para seguir. Tu progreso sigue guardado.", url }
    : { kind: "pago_fallido", title: r.attempt ? "No pudimos cobrar tu plan" : "Tu pago no pasó", body: r.attempt ? "Actualiza tu tarjeta para no perder tu acceso." : "Actualiza tu método de pago para seguir sin pausa.", url });
  const mail = r.attempt === 3 ? T.planEnPausa({ ...r, name: to.name }) : r.attempt === 2 ? T.pagoFallidoOtraVez({ ...r, name: to.name }) : T.pagoFallido({ ...r, name: to.name });
  return sendEmail(to.to, mail, { idempotencyKey: r.reference ? `pago_fallido/${r.reference}` : undefined, tags: { kind: "pago_fallido" } });
}

type ChargeMail = Omit<T.ChargeMailData, "name">;

/** Al guardar la tarjeta (prueba de 7 días o fin de la beta). Una vez por cobro programado (`chargeId`). */
export async function sendTrialStarted(r: Recipient & ChargeMail & { chargeId: number; key?: string }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  // `key`: la prueba de un socio (0082) usa su propia llave para no chocar con los ids de trial_charges.
  const { userId: _u, to: _t, name: _n, chargeId, key, ...d } = r;
  void _u; void _t; void _n;
  return sendEmail(to.to, T.pruebaIniciada({ ...d, name: to.name }), { idempotencyKey: key ? `prueba_iniciada/${key}` : `prueba_iniciada/${chargeId}`, tags: { kind: "prueba_iniciada" } });
}

/** Día 5: "En 2 días se cobra tu plan". Idempotente por cobro (`chargeId`); el cron además lo reclama con reminder_sent_at. */
export async function sendChargeReminder(r: Recipient & ChargeMail & { chargeId: number; key?: string }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  const { userId: _u, to: _t, name: _n, chargeId, key, ...d } = r;
  void _u; void _t; void _n;
  return sendEmail(to.to, T.recordatorioCobro({ ...d, name: to.name }), { idempotencyKey: `recordatorio_cobro/${key ?? chargeId}/${String(d.chargeAt).slice(0, 10)}`, tags: { kind: "recordatorio_cobro" } });
}

/** Canceló el cobro programado antes de que llegara. */
export async function sendChargeCanceled(r: Recipient & { plan: string; accessUntil?: string | null; cardKept: boolean; chargeId: number }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  const locale = await localeOf(to.userId);
  return sendEmail(to.to, T.cobroCancelado({ name: to.name, plan: r.plan, accessUntil: r.accessUntil, cardKept: r.cardKept, locale }), { idempotencyKey: `cobro_cancelado/${r.chargeId}`, tags: { kind: "cobro_cancelado" } });
}

/** Cancelación pedida desde Mi plan o el panel (`byUser`), o la del sistema tras no poder renovar. En el idioma de la cuenta. */
export async function sendSubscriptionCanceled(r: Recipient & { plan: string; accessUntil?: string | null; byUser?: boolean; subscriptionId?: string }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  const locale = await localeOf(to.userId);
  return sendEmail(to.to, T.suscripcionCancelada({ name: to.name, plan: r.plan, accessUntil: r.accessUntil, byUser: r.byUser, locale }), { idempotencyKey: r.subscriptionId ? `cancelada/${r.subscriptionId}` : undefined, tags: { kind: "cancelada" } });
}

/** Regalo de meses o recompensa por referidos. Idempotente por regalo (`grantId`). Transaccional. */
export async function sendGiftEmail(r: Recipient & Omit<Parameters<typeof T.regalo>[0], "name"> & { grantId: number }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  const { userId: _u, to: _t, name: _n, grantId, ...g } = r;
  void _u; void _t; void _n;
  return sendEmail(to.to, T.regalo({ ...g, name: to.name }), { idempotencyKey: `regalo/${grantId}`, tags: { kind: g.source } });
}

/** Te hicieron tester (o se renovó). Idempotente por asignación (`grantId`). Transaccional. */
export async function sendTesterEmail(r: Recipient & { grantId: number; expiresAt: string; renewal?: boolean; charge?: { amount: number; chargeAt: string } | null }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  return sendEmail(to.to, T.testerAsignado({ name: to.name, expiresAt: r.expiresAt, renewal: r.renewal, charge: r.charge }), { idempotencyKey: `tester/${r.grantId}`, tags: { kind: "tester" } });
}

/** Terminó el mes de tester: agradecimiento y qué pasa ahora. Idempotente por asignación. */
export async function sendTesterEndedEmail(r: Recipient & { grantId: number; endedAt: string }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  return sendEmail(to.to, T.testerTerminado({ name: to.name, endedAt: r.endedAt }), { idempotencyKey: `tester_fin/${r.grantId}`, tags: { kind: "tester_fin" } });
}

/** Aviso al equipo de un reporte nuevo desde la app (FEEDBACK_EMAIL o el correo de ayuda). Idempotente por reporte. */
export async function sendFeedbackToTeam(d: Omit<Parameters<typeof T.reporteEquipo>[0], "adminUrl"> & { reportId: number; userId: string; ticket?: boolean }): Promise<SendResult> {
  const to = (process.env.FEEDBACK_EMAIL || "hola@bananaburn.app").trim();
  const { reportId, userId, ticket, ...rest } = d;
  return sendEmail(to, T.reporteEquipo({ ...rest, adminUrl: ticket ? `/admin/soporte/${reportId}` : `/admin/usuarios/${userId}#s-tester` }), { idempotencyKey: `${ticket ? "caso" : "reporte"}/${reportId}`, tags: { kind: "reporte" } });
}

/** Aviso de soporte a la persona (0034). Idempotente por evento (`eventId`). Transaccional. */
export async function sendSupportEmail(r: Recipient & Omit<Parameters<typeof T.soporteAviso>[0], "name"> & { eventId: number }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  const { userId: _u, to: _t, name: _n, eventId, ...d } = r;
  void _u; void _t; void _n;
  return sendEmail(to.to, T.soporteAviso({ ...d, name: to.name }), { idempotencyKey: `soporte/${eventId}`, tags: { kind: "soporte" } });
}

/** Programa de referidores (0051). Idempotente por `key`. Transaccional. */
export async function sendAffiliateEmail(r: Recipient & { key: string; kind: T.AffiliateMailKind; code?: string | null; until?: string | null; min?: number }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  return sendEmail(to.to, T.referidor({ name: to.name, kind: r.kind, code: r.code, until: r.until, min: r.min }), { idempotencyKey: `referidor/${r.key}`, tags: { kind: "referidor" } });
}

/** Aviso al dueño: pagos de referidores listos (OPS_ALERT_EMAIL, FEEDBACK_EMAIL o el correo de ayuda). */
export async function sendTeamAffiliatePayouts(d: { period: string; count: number; totalMinor: number }): Promise<SendResult> {
  const to = (process.env.OPS_ALERT_EMAIL || process.env.FEEDBACK_EMAIL || "hola@bananaburn.app").trim();
  return sendEmail(to, T.pagosReferidoresEquipo({ period: d.period, count: d.count, total: T.money(d.totalMinor / 100) }), { idempotencyKey: `referidores-pagos/${d.period}/${d.count}/${d.totalMinor}`, tags: { kind: "referidor" } });
}

/** Condominios afiliados (0053): el mes gratis del residente termina en 3 días. Idempotente por `key`. Transaccional. */
export async function sendCondoEndingEmail(r: Recipient & { condo: string; until: string; key: string }): Promise<SendResult> {
  const to = await resolve(r);
  if (!to) return skip();
  return sendEmail(to.to, T.condominioMesTermina({ name: to.name, condo: r.condo, until: r.until }), { idempotencyKey: `condominio-fin/${r.key}`, tags: { kind: "condominio" } });
}

/** Condominios (0052): aviso al equipo y confirmación a quien pidió la reunión. Idempotentes por solicitud. */
export async function sendCondoLeadEmails(d: T.CondoLeadMail): Promise<{ team: SendResult; lead: SendResult }> {
  const teamTo = (process.env.OPS_ALERT_EMAIL || process.env.FEEDBACK_EMAIL || "hola@bananaburn.app").trim();
  const [team, lead] = await Promise.all([
    sendEmail(teamTo, T.condominioEquipo(d), { idempotencyKey: `condominio-equipo/${d.id}`, tags: { kind: "condominio" } }),
    sendEmail(d.email, T.condominioRecibido({ name: d.name, org: d.org }), { idempotencyKey: `condominio-recibido/${d.id}`, tags: { kind: "condominio" } }),
  ]);
  return { team, lead };
}
