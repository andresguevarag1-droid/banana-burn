import "server-only";
// Lectura de la audiencia y envío por tandas del correo "¿Qué te faltó para empezar?" (reglas en campana-pregunta.ts).
// Solo la llama un admin al tocar "Enviar": nunca un cron. Cada cuenta se reclama en notification_log antes de enviar, así que
// tocar dos veces no repite correos; si el envío falla, se suelta para la próxima tanda (la Idempotency-Key evita duplicados).
import type { SupabaseClient } from "@supabase/supabase-js";
import { STAFF } from "@/lib/supabase/server";
import { sendEmail, unsubscribeUrl } from "@/lib/email/send";
import { withLoginLinks } from "@/lib/email/login-link";
import { COMEBACK_QUESTION_FROM, preguntaSinPagar } from "@/lib/email/templates";
import { allPages, languagesOf } from "@/lib/notify-run";
import { ONCE_DAY } from "@/lib/notify";
import { PAY_NOW_FROM } from "@/lib/card-required";
import { CHARGE_IN_FLIGHT } from "@/lib/campana-50";
import { logError } from "@/lib/log";
import { QUESTION_BATCH, QUESTION_KIND, getsQuestion } from "@/lib/campana-pregunta";

export type QuestionAudience = { targets: { id: string; name: string }[]; sent: number };

const ids = (rows: unknown, ok: (r: Record<string, unknown>) => boolean = () => true) =>
  new Set(((rows as Record<string, unknown>[] | null) ?? []).filter(ok).map((r) => r.user_id as string));

/** Quién lo recibe hoy. Si alguna lectura falla, lanza: sin esos datos podría llegarle a quien ya pagó. */
export async function loadQuestionAudience(admin: SupabaseClient, now = new Date()): Promise<QuestionAudience> {
  const prof = await allPages((a, b) => admin.from("profiles").select("id,created_at,role,plan,full_name,onboarded").gte("created_at", PAY_NOW_FROM).order("id").range(a, b));
  if (prof.error) throw new Error(`profiles:${prof.error.code}`);
  const profiles = prof.data as { id: string; created_at: string; role: string | null; plan: string | null; full_name: string | null; onboarded: boolean | null }[];
  const all = profiles.map((p) => p.id);
  if (!all.length) return { targets: [], sent: 0 };
  const q = (t: string, cols: string) => allPages((a, b) => admin.from(t).select(cols).in("user_id", all).order("user_id").range(a, b));
  const res = await Promise.all([
    q("notification_prefs", "user_id,email_reminders"),
    q("subscriptions", "user_id,status"),
    q("comp_grants", "user_id,revoked_at,expires_at"),
    q("tester_grants", "user_id,revoked_at"),
    q("trial_charges", "user_id,status"),
    q("partner_trials", "user_id"),
    allPages((a, b) => admin.from("payment_methods").select("user_id").in("user_id", all).eq("status", "active").order("user_id").range(a, b)),
    allPages((a, b) => admin.from("notification_log").select("user_id").eq("kind", QUESTION_KIND).in("user_id", all).order("user_id").range(a, b)),
  ]);
  const failed = res.find((r) => r.error);
  if (failed) throw new Error(`audience:${failed.error?.code}`);
  const [prefs, subs, comps, testers, charges, partners, cards, logs] = res.map((r) => r.data);
  const off = ids(prefs, (r) => r.email_reminders === false);
  const paid = ids(subs, (r) => r.status !== "incomplete");
  const comp = ids(comps, (r) => !r.revoked_at && Date.parse(r.expires_at as string) > now.getTime());
  const tester = ids(testers, (r) => !r.revoked_at);
  const inFlight = ids(charges, (r) => (CHARGE_IN_FLIGHT as readonly unknown[]).includes(r.status));
  const partner = ids(partners), card = ids(cards), sentTo = ids(logs);
  const targets = profiles.filter((p) => getsQuestion({
    createdAt: p.created_at, onboarded: p.onboarded === true, staff: STAFF.includes(p.role as (typeof STAFF)[number]), tester: tester.has(p.id), comp: comp.has(p.id),
    partner: partner.has(p.id), paid: paid.has(p.id) || p.plan === "entreno" || p.plan === "completo" || p.plan === "pro", chargeInFlight: inFlight.has(p.id), card: card.has(p.id),
    emailReminders: !off.has(p.id), alreadySent: sentTo.has(p.id),
  }, now)).map((p) => ({ id: p.id, name: p.full_name ?? "" }));
  return { targets, sent: sentTo.size };
}

export type QuestionBatch = { emailed: number; failed: number; skipped: number; left: number };

export async function sendQuestionBatch(admin: SupabaseClient, now = new Date(), limit = QUESTION_BATCH): Promise<QuestionBatch> {
  const { targets } = await loadQuestionAudience(admin, now);
  const batch = targets.slice(0, limit);
  const langs = await languagesOf(admin, batch.map((t) => t.id));
  const out: QuestionBatch = { emailed: 0, failed: 0, skipped: 0, left: targets.length - batch.length };
  for (const u of batch) {
    try {
      const { data: claimed, error } = await admin.from("notification_log")
        .upsert({ user_id: u.id, kind: QUESTION_KIND, local_day: ONCE_DAY, channels: ["email"], pushes: 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
        .select("id");
      if (error) { out.failed++; continue; }
      if (!claimed?.length) continue;
      const release = () => admin.from("notification_log").delete().eq("user_id", u.id).eq("kind", QUESTION_KIND).eq("local_day", ONCE_DAY);
      const { data, error: userErr } = await admin.auth.admin.getUserById(u.id);
      const to = data?.user?.email;
      if (userErr) { out.failed++; await release(); continue; }
      if (!to) { out.skipped++; continue; }
      const unsubscribe = unsubscribeUrl(u.id, "recordatorios");
      const mail = preguntaSinPagar({ name: u.name, unsubscribe, locale: langs.get(u.id)?.locale });
      const r = await sendEmail(to, withLoginLinks(mail, u.id), { idempotencyKey: `${QUESTION_KIND}/${u.id}`, unsubscribe, tags: { kind: QUESTION_KIND }, from: COMEBACK_QUESTION_FROM, replyTo: "hola@bananaburn.app" });
      if (r.ok) out.emailed++;
      else if (r.skipped) out.skipped++; // rebotó antes: no se le vuelve a escribir
      else { out.failed++; await release(); }
    } catch (e) {
      out.failed++;
      logError("admin:campana-pregunta", "user_failed", { kind: e instanceof Error ? e.name : "unknown" });
    }
  }
  return out;
}
