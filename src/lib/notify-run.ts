// Corrida del cron de recordatorios: carga usuarios por lotes, decide con `decide()` y envía push/correo/in-app.
import "server-only";
import { payNowFor, webTrialNow } from "@/lib/card-required";
// Idempotente: cada envío se "reclama" primero en notification_log (unique user_id+kind+local_day).
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { errCode, logError } from "@/lib/log";
import { EX, nextTrainingDow, offersHomeFirst, planDay, planWeek, scheduleFor, weeklyTrend, type Equipment } from "@/lib/engine";
import { parseVoice, type Voice } from "@/lib/voice";
import { streakOf } from "@/lib/gamify";
import { DEFAULT_PREFS, MAX_PUSHES_PER_DAY, ONCE_DAY, copyFor, cronModeFrom, daysBetween, decide, inQuietHours, isHHMM, isRelevantHour, liftFact, liftLine, localClock, toMinutes, type Decision, type Kind, type LiftFact, type Prefs } from "@/lib/notify";
import { sendPush, type NativeToken, type PushSub } from "@/lib/push";
import { sendEmail, unsubscribeUrl } from "@/lib/email/send";
import { withLoginLinks } from "@/lib/email/login-link";
import * as T from "@/lib/email/templates";
import { forEachLimit } from "@/lib/concurrency";
import { STAFF } from "@/lib/supabase/server";
import { cardTrialFocus, cardTrialStep, stepDay, trialSequenceStep, type CardTrial, trialStepAt, type TrialSequenceCharge, type TrialStep } from "@/lib/trial-sequence";
import { BETA_ENDS_AT } from "@/lib/plans";
import { entitlementsFrom, type CompRow, type SubscriptionRow } from "@/lib/entitlements";
import { kindFor, promoFor } from "@/lib/trial";
import { betaEndDay, betaEndEligible, betaEndIdemKey, betaEndKind, betaEndStep } from "@/lib/beta-fin";
import { firstPaymentDay, firstPaymentStep, isFirstPaymentStep, type FirstPaymentStep, type FirstPaymentSub } from "@/lib/primer-pago";
import { recoveryDay, recoveryIdemKey, recoveryStep, recoveryStepAt, trialProgress, type RecoveryStep, type TrialProgress } from "@/lib/recuperacion";
import { T1_SLUGS, isSeasonCloseStep, seasonCloseDay, seasonCloseIdemKey, seasonCloseStep, seasonCloseStepAt, type SeasonCloseStep } from "@/lib/temporada-cierre";
import { todayIn } from "@/lib/today";
import { ABANDONED_KIND, ABANDONED_LOOKBACK_MS, abandonedCheckoutDue, abandonedIdemKey, type CheckoutEvent, type PaidSub } from "@/lib/checkout-abandonado";
import { COMEBACK_DAYS, COMEBACK_KINDS, LEGACY_R2_KIND, comebackDue, comebackIdemKey, comebackKind, comebackLift, isComebackKind, type LiftSet } from "@/lib/regreso";
import { RESCUE_KINDS, RESCUE_LOOKBACK_MS, cardRescueDue, rescueIdemKey } from "@/lib/tarjeta-rescate";
import { WEEKLY_KIND, registrationDay, weekCount, weekMonday, weeklyGoal, weeklyIdemKey, weeklyNudgeCopy, weeklyNudgeDue } from "@/lib/meta-semanal";
import { DEFAULT_LOCALE, isLocale, isUnits, type Locale, type Units } from "@/lib/i18n/locale";
import { ACTIVATION_KINDS, ACTIVATION_MAX_HOURS, activationDue, activationIdemKey, activationKind, emailedToday, isActivationKind, type LogEntry } from "@/lib/activacion-correos";

// 200 por página: la lista de ids va en la URL (`in.(...)`) y con 1000 UUID pasaría de ~37 KB, más de lo que aceptan los proxies.
const PAGE = 200;
const CHUNK = 100;
const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

type Profile = { id: string; created_at?: string | null; full_name: string | null; sex?: string | null; train_days: number | null; equipment: string | null; timezone: string | null; /** "Cómo te hablo" (0035); sin la columna, intermedio. */ lenguaje?: string | null } & Partial<Lang>;
export type RunStats = { ok: boolean; skipped?: string; mode: "hourly" | "daily"; scanned: number; candidates: number; sent: Record<string, number>; push: number; email: number; errors: number; /** Se cortó por tiempo: la próxima corrida sigue (los envíos ya hechos no se repiten). */ partial?: boolean };

/** Idioma de los correos (profiles.locale, 0070) y unidades de los pesos (profiles.units; null = las del idioma). */
type Lang = { locale: Locale; units: Units | null };

/**
 * Idioma y unidades de cada cuenta para sus correos (#301). Lectura aparte y tolerante: si falla (o 0070 no corrió), todas
 * las cuentas reciben el correo en español, como antes, y el envío no se detiene. Exportada para pruebas.
 */
export async function languagesOf(admin: SupabaseClient, ids: string[]): Promise<Map<string, Lang>> {
  const out = new Map<string, Lang>();
  if (!ids.length) return out;
  try {
    const r = await allPages((a, b) => admin.from("profiles").select("id,locale,units").in("id", ids).order("id").range(a, b));
    if (r.error) { logError("cron:recordatorios", "locale_query_failed", { code: r.error.code }); return out; }
    for (const p of r.data as { id: string; locale: unknown; units: unknown }[]) out.set(p.id, { locale: isLocale(p.locale) ? p.locale : DEFAULT_LOCALE, units: isUnits(p.units) ? p.units : null });
  } catch (e) { logError("cron:recordatorios", "locale_query_failed", { kind: errCode(e) }); }
  return out;
}

const isoMinus = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

const ROWS = 1000; // tope de filas por respuesta de Supabase (max-rows)
type Page<T> = { data: T[] | null; error: { code?: string } | null };

/** Lee todas las páginas de una consulta (`range` de a 1000) hasta que una venga incompleta. Exportada para pruebas. */
export async function allPages<T>(page: (from: number, to: number) => PromiseLike<Page<T>>, max = 50_000): Promise<{ data: T[]; error: { code?: string } | null }> {
  const out: T[] = [];
  for (let from = 0; from < max; from += ROWS) {
    const { data, error } = await page(from, from + ROWS - 1);
    if (error) return { data: out, error };
    out.push(...(data ?? []));
    if (!data || data.length < ROWS) break;
  }
  return { data: out, error: null };
}

export function cronMode(): "hourly" | "daily" {
  return cronModeFrom(process.env.NOTIFY_CRON_MODE);
}

/**
 * `deadline` (epoch ms): deja de tomar lotes nuevos al acercarse el límite de la función, para terminar
 * con estadísticas en vez de que Vercel la corte a la mitad. Reintentar es seguro (notification_log).
 */
export async function runReminders(now = new Date(), mode = cronMode(), opts: { deadline?: number } = {}): Promise<RunStats> {
  const stats: RunStats = { ok: true, mode, scanned: 0, candidates: 0, sent: {}, push: 0, email: 0, errors: 0 };
  const admin = adminClient();
  if (!admin) return { ...stats, skipped: "Supabase service_role no configurado (modo demo)" };

  const late = () => opts.deadline != null && Date.now() > opts.deadline;
  // Fin de la beta (1 al 7 nov): primero, porque es una sola semana y son los primeros clientes posibles.
  try { await sendBetaEndEmails(admin, now, mode, stats, late); }
  catch (e) { stats.errors++; logError("cron:fin-beta", "run_failed", { kind: errCode(e) }); }
  // Activación (#225): antes de los avisos del día, para que la pieza reemplace al recordatorio del primer entreno.
  try { await sendActivationEmails(admin, now, mode, stats, late); }
  catch (e) { stats.errors++; logError("cron:activacion", "run_failed", { kind: errCode(e) }); }
  // Regreso (#320): después del primer entreno, también antes de los avisos del día (reemplaza al recordatorio y a la prueba).
  try { await sendComebackEmails(admin, now, mode, stats, late); }
  catch (e) { stats.errors++; logError("cron:regreso", "run_failed", { kind: errCode(e) }); }
  // Checkout abandonado (#237): 1 hora después de abrir el pago sin pagar.
  try { await sendAbandonedCheckoutEmails(admin, now, stats, late); }
  catch (e) { stats.errors++; logError("cron:checkout-abandonado", "run_failed", { kind: errCode(e) }); }
  // Rescate de la tarjeta de la bienvenida (#325): 1 h y el día siguiente a las 7:00 después de ver el paso sin dejarla.
  try { await sendCardRescueEmails(admin, now, stats, late); }
  catch (e) { stats.errors++; logError("cron:tarjeta-rescate", "run_failed", { kind: errCode(e) }); }
  for (let from = 0; ; from += PAGE) {
    if (late()) { stats.partial = true; break; }
    const { data: profiles, error } = await profilePage(admin, from);
    if (error) { stats.ok = false; stats.errors++; logError("cron:recordatorios", "profiles_query_failed", { code: error.code, from }); break; }
    if (!profiles?.length) break;
    stats.scanned += profiles.length;

    const ids = profiles.map((p) => p.id as string);
    const { data: prefRows, error: prefErr } = await admin.from("notification_prefs").select("*").in("user_id", ids);
    // Sin preferencias no sabemos quién apagó los avisos ni su horario: mejor no mandar nada en esta página.
    if (prefErr) { stats.ok = false; stats.errors++; logError("cron:recordatorios", "prefs_query_failed", { code: prefErr.code }); if (profiles.length < PAGE) break; continue; }
    const prefsOf = new Map<string, Prefs>();
    for (const p of profiles as Profile[]) prefsOf.set(p.id, { ...DEFAULT_PREFS, timezone: p.timezone || DEFAULT_PREFS.timezone });
    for (const r of prefRows ?? []) prefsOf.set(r.user_id as string, { ...DEFAULT_PREFS, ...stripNulls(r) } as Prefs);

    const due = (profiles as Profile[]).filter((p) => isRelevantHour(now, prefsOf.get(p.id)!, mode));
    stats.candidates += due.length;
    for (let i = 0; i < due.length; i += CHUNK) {
      if (late()) { stats.partial = true; break; }
      try { await processChunk(admin, due.slice(i, i + CHUNK), prefsOf, now, mode, stats); }
      catch (e) { stats.errors++; logError("cron:recordatorios", "chunk_failed", { kind: errCode(e) }); }
    }
    if (stats.partial) break;
    if (profiles.length < PAGE) break;
  }
  return stats;
}

const PROFILE_COLS = "id,created_at,full_name,sex,train_days,equipment,timezone";
/** Una página de perfiles con su registro de lenguaje. Si 0035 no corrió (columna inexistente), se lee sin él. */
async function profilePage(admin: SupabaseClient, from: number) {
  const q = (cols: string) => admin.from("profiles").select(cols).eq("onboarded", true).order("id").range(from, from + PAGE - 1);
  const r = await q(`${PROFILE_COLS},lenguaje`);
  if (r.error?.code === "42703" || r.error?.code === "PGRST204") return q(PROFILE_COLS) as unknown as Promise<{ data: Profile[] | null; error: { code?: string } | null }>;
  return r as unknown as { data: Profile[] | null; error: { code?: string } | null };
}

/**
 * Dato real para el recordatorio: el ejercicio principal de hoy (el primero con peso que la persona ya hizo),
 * con el peso más alto de cada una de sus dos últimas sesiones. Una sola consulta y solo para el recordatorio.
 * Si falla, el recordatorio sale igual, sin el dato.
 */
export async function lastLiftFact(admin: SupabaseClient, userId: string, exerciseIds: string[]): Promise<LiftFact | null> {
  const ids = exerciseIds.filter((id) => (EX[id as keyof typeof EX]?.inc ?? 0) > 0).slice(0, 4);
  if (!ids.length) return null;
  try {
    const { data, error } = await admin.from("workout_sets").select("exercise,kg,workout_id").eq("user_id", userId).in("exercise", ids).gt("kg", 0).order("workout_id", { ascending: false }).limit(80);
    if (error || !data?.length) return null;
    for (const id of ids) {
      const byWorkout = new Map<string, number>();
      for (const r of data as { exercise: string; kg: number | string; workout_id: string | number }[]) {
        if (r.exercise !== id) continue;
        const k = String(r.workout_id);
        byWorkout.set(k, Math.max(byWorkout.get(k) ?? 0, Number(r.kg) || 0));
      }
      // El orden de inserción ya es de reciente a antigua: se invierte para liftFact (antigua → reciente).
      const tops = [...byWorkout.values()].slice(0, 2).reverse();
      const f = liftFact(EX[id as keyof typeof EX].n, tops);
      if (f) return f;
    }
    return null;
  } catch {
    return null;
  }
}

function stripNulls(r: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) if (v !== null || k === "quiet_start" || k === "quiet_end") out[k] = v;
  return out;
}

async function processChunk(admin: SupabaseClient, users: Profile[], prefsOf: Map<string, Prefs>, now: Date, mode: "hourly" | "daily", stats: RunStats) {
  const ids = users.map((u) => u.id);
  const utcToday = now.toISOString().slice(0, 10);
  const since = isoMinus(utcToday, 61);
  // 100 usuarios × 61 días pasan de las 1000 filas que devuelve Supabase por respuesta: se lee por páginas.
  // Sin esto, alguien activo quedaba fuera del corte, parecía inactivo y recibía "te extrañamos".
  const [wk, dl, ws, logs, subs, gl, phones] = await Promise.all([
    allPages((a, b) => admin.from("workouts").select("user_id,day").in("user_id", ids).gte("day", since).order("id").range(a, b)),
    allPages((a, b) => admin.from("daily_logs").select("user_id,day").in("user_id", ids).gte("day", since).order("user_id").order("day").range(a, b)),
    allPages((a, b) => admin.from("weights").select("user_id,day,kg").in("user_id", ids).gte("day", isoMinus(utcToday, 21)).order("user_id").order("day").range(a, b)),
    // 8 días: la meta semanal (#288) mira si su recordatorio ya salió desde el lunes local.
    allPages((a, b) => admin.from("notification_log").select("user_id,kind,local_day,pushes,channels").in("user_id", ids).gte("local_day", isoMinus(utcToday, 8)).order("id").range(a, b)),
    allPages((a, b) => admin.from("push_subscriptions").select("user_id,endpoint,p256dh,auth").in("user_id", ids).order("endpoint").range(a, b)),
    // Meta activa: personaliza los correos ("te faltan X kg"). Si falla, los correos salen sin la tarjeta de meta.
    allPages((a, b) => admin.from("goals").select("user_id,start_weight,goal_weight,goal_date").in("user_id", ids).eq("active", true).order("id").range(a, b)),
    // Teléfonos con la app nativa (0057). Si la tabla aún no existe, el lote sigue solo con Web Push.
    allPages((a, b) => admin.from("native_push_tokens").select("user_id,token,platform").in("user_id", ids).order("id").range(a, b)),
  ]);
  // Si falla una lectura, el lote se salta: con datos incompletos alguien activo parecería inactivo y recibiría "te extrañamos".
  const failed = [wk, dl, ws, logs, subs].find((r) => r.error);
  if (gl.error) logError("cron:recordatorios", "goals_query_failed", { code: gl.error.code });
  if (failed) throw Object.assign(new Error("lectura incompleta"), { code: failed.error?.code ?? "query_failed" });
  const group = <R extends { user_id: string }>(rows: R[] | null) => {
    const m = new Map<string, R[]>();
    for (const r of rows ?? []) { const l = m.get(r.user_id) ?? []; l.push(r); m.set(r.user_id, l); }
    return m;
  };
  const wkBy = group(wk.data as { user_id: string; day: string }[]);
  const dlBy = group(dl.data as { user_id: string; day: string }[]);
  const wsBy = group(ws.data as { user_id: string; day: string; kg: number }[]);
  const logBy = group(logs.data as LogRow[]);
  const subBy = group(subs.data as (PushSub & { user_id: string })[]);
  const phoneBy = group((phones.error ? [] : phones.data) as (NativeToken & { user_id: string })[]);
  const goalBy = new Map<string, GoalRow>();
  for (const g of (gl.error ? [] : gl.data) as GoalRow[]) goalBy.set(g.user_id, g);
  const [stepBy, recoveryBy, cardStepBy] = await Promise.all([trialSequenceFor(admin, users, prefsOf, now), recoveryFor(admin, users, prefsOf, now, mode), cardTrialFor(admin, users, prefsOf, now)]);
  for (const [id, step] of cardStepBy) stepBy.set(id, step);
  const payBy = await firstPaymentFor(admin, users, prefsOf, now, mode);
  const seasonBy = await seasonCloseFor(admin, users, prefsOf, now, mode);
  const langBy = await languagesOf(admin, ids);

  // Varias personas a la vez (cada una espera push, correo y la base): con miles de cuentas, de una en una no alcanzaba
  // el tiempo de la función. Cada envío se reclama antes en notification_log, así que el orden no importa.
  await forEachLimit(users.map((u) => ({ ...u, ...langBy.get(u.id) })), USER_CONCURRENCY, async (u) => {
    // Un usuario con datos raros (o un fallo puntual de push/correo) no detiene al resto del lote.
    try { await processUser(admin, u, prefsOf, now, mode, stats, { wkBy, dlBy, wsBy, logBy, subBy, phoneBy, goalBy, stepBy, recoveryBy, payBy, seasonBy, cardTrialIds: new Set(cardStepBy.keys()) }); }
    catch (e) { stats.errors++; logError("cron:recordatorios", "user_failed", { kind: errCode(e) }); }
  });
}

/** Personas procesadas a la vez en cada lote (push y correo en paralelo, sin saturar la base ni Resend). */
const USER_CONCURRENCY = 8;

/**
 * Secuencia de la prueba (trial-sequence.ts): qué pieza le toca hoy a cada cuenta del lote. Solo consulta pagos, cortesías,
 * testers y cobros de las cuentas con una ventana abierta (registradas hace 1, 3 o 5 días). Si alguna lectura falla, nadie
 * del lote la recibe: sin esos datos podría llegarle a quien ya pagó. Exportada para pruebas.
 */
export async function trialSequenceFor(admin: SupabaseClient, users: Pick<Profile, "id" | "created_at">[], prefsOf: Map<string, Prefs>, now: Date): Promise<Map<string, TrialStep>> {
  const out = new Map<string, TrialStep>();
  const ids = users.filter((u) => trialStepAt(u.created_at, now) && prefsOf.get(u.id)?.email_reminders).map((u) => u.id);
  if (!ids.length) return out;
  const [prof, subs, comps, testers, charges] = await Promise.all([
    admin.from("profiles").select("id,plan,role").in("id", ids),
    admin.from("subscriptions").select("user_id,status").in("user_id", ids),
    admin.from("comp_grants").select("user_id,revoked_at").in("user_id", ids),
    admin.from("tester_grants").select("user_id,revoked_at").in("user_id", ids),
    admin.from("trial_charges").select("user_id,status,kind,charge_at,reminder_sent_at").in("user_id", ids),
  ]);
  const failed = [prof, subs, comps, testers, charges].find((r) => r.error);
  if (failed) { logError("cron:recordatorios", "trial_sequence_query_failed", { code: failed.error?.code }); return out; }
  const has = (rows: unknown[] | null, ok: (r: Record<string, unknown>) => boolean) => new Set((rows as Record<string, unknown>[] | null ?? []).filter(ok).map((r) => r.user_id as string));
  const paid = has(subs.data, (r) => r.status !== "incomplete");
  const comp = has(comps.data, (r) => !r.revoked_at);
  const tester = has(testers.data, (r) => !r.revoked_at);
  const profBy = new Map((prof.data as { id: string; plan: string | null; role: string | null }[] | null ?? []).map((r) => [r.id, r]));
  const chargeBy = new Map((charges.data as (TrialSequenceCharge & { user_id: string })[] | null ?? []).map((r) => [r.user_id, r]));
  for (const u of users) {
    if (!ids.includes(u.id)) continue;
    const pr = profBy.get(u.id);
    const step = trialSequenceStep({
      createdAt: u.created_at, now, emailReminders: true, profilePlan: pr?.plan, staff: STAFF.includes(pr?.role as (typeof STAFF)[number]),
      paid: paid.has(u.id), comp: comp.has(u.id), tester: tester.has(u.id), charge: chargeBy.get(u.id) ?? null,
    });
    if (step) out.set(u.id, step);
  }
  return out;
}

/**
 * 7 días gratis con tarjeta (cardTrialStep): qué pieza le toca hoy a cada cuenta del lote. Si la lectura falla, nadie la recibe:
 * sin esos datos podría llegarle a quien canceló. Exportada para pruebas.
 */
export async function cardTrialFor(admin: SupabaseClient, users: Pick<Profile, "id">[], prefsOf: Map<string, Prefs>, now: Date): Promise<Map<string, TrialStep>> {
  const out = new Map<string, TrialStep>();
  const ids = users.filter((u) => prefsOf.get(u.id)?.email_reminders).map((u) => u.id);
  if (!ids.length) return out;
  const { data, error } = await admin.from("partner_trials").select("user_id,trial_started_at,trial_ends_at,reminder_sent_at,first_charged_at").in("user_id", ids).gt("trial_ends_at", now.toISOString());
  const trials = (data as (CardTrial & { user_id: string })[] | null) ?? [];
  if (error || !trials.length) { if (error) logError("cron:recordatorios", "card_trial_query_failed", { code: error.code }); return out; }
  const open = trials.map((r) => r.user_id);
  const [subs, prof, testers] = await Promise.all([
    admin.from("subscriptions").select("user_id,status,cancel_at_period_end").in("user_id", open),
    admin.from("profiles").select("id,role").in("id", open),
    admin.from("tester_grants").select("user_id,revoked_at").in("user_id", open),
  ]);
  const failed = [subs, prof, testers].find((r) => r.error);
  if (failed) { logError("cron:recordatorios", "card_trial_query_failed", { code: failed.error?.code }); return out; }
  const live = new Set((subs.data as { user_id: string; status: string; cancel_at_period_end: boolean }[]).filter((r) => r.status === "trialing" && !r.cancel_at_period_end).map((r) => r.user_id));
  const staff = new Set((prof.data as { id: string; role: string | null }[]).filter((r) => STAFF.includes(r.role as (typeof STAFF)[number])).map((r) => r.id));
  const tester = new Set((testers.data as { user_id: string; revoked_at: string | null }[]).filter((r) => !r.revoked_at).map((r) => r.user_id));
  for (const r of trials) {
    const step = cardTrialStep({ trial: r, live: live.has(r.user_id), staff: staff.has(r.user_id), tester: tester.has(r.user_id), now });
    if (step) out.set(r.user_id, step);
  }
  return out;
}

/**
 * Recuperación al terminar la prueba sin plan (recuperacion.ts): qué correo (día 8 o 10) le toca hoy a cada cuenta del lote.
 * En modo por hora, el día del correo es el día local cuya hora del recordatorio cae en la ventana de 24 horas (recoveryAt):
 * así todo ese día local queda sin otros correos, también antes de que abra la ventana o después de que cierre.
 * Solo consulta las cuentas con una ventana abierta. Si alguna lectura falla, nadie del lote lo recibe: sin esos datos podría
 * llegarle a quien ya pagó o tiene un cobro en curso. Exportada para pruebas.
 */
export async function recoveryFor(admin: SupabaseClient, users: Pick<Profile, "id" | "created_at">[], prefsOf: Map<string, Prefs>, now: Date, mode: "hourly" | "daily" = "daily"): Promise<Map<string, RecoveryStep>> {
  const out = new Map<string, RecoveryStep>();
  const atBy = new Map(users.map((u) => [u.id, mode === "hourly" && prefsOf.get(u.id) ? recoveryAt(now, prefsOf.get(u.id)!) : now]));
  const ids = users.filter((u) => recoveryStepAt(u.created_at, atBy.get(u.id)) && prefsOf.get(u.id)?.email_reminders).map((u) => u.id);
  if (!ids.length) return out;
  const [prof, subs, comps, testers, charges] = await Promise.all([
    admin.from("profiles").select("id,plan,role").in("id", ids),
    admin.from("subscriptions").select("user_id,status").in("user_id", ids),
    admin.from("comp_grants").select("user_id,revoked_at").in("user_id", ids),
    admin.from("tester_grants").select("user_id,revoked_at").in("user_id", ids),
    admin.from("trial_charges").select("user_id").in("user_id", ids),
  ]);
  const failed = [prof, subs, comps, testers, charges].find((r) => r.error);
  if (failed) { logError("cron:recordatorios", "recovery_query_failed", { code: failed.error?.code }); return out; }
  const has = (rows: unknown[] | null, ok: (r: Record<string, unknown>) => boolean = () => true) => new Set((rows as Record<string, unknown>[] | null ?? []).filter(ok).map((r) => r.user_id as string));
  const paid = has(subs.data, (r) => r.status !== "incomplete");
  const comp = has(comps.data, (r) => !r.revoked_at);
  const tester = has(testers.data, (r) => !r.revoked_at);
  const charged = has(charges.data);
  const profBy = new Map((prof.data as { id: string; plan: string | null; role: string | null }[] | null ?? []).map((r) => [r.id, r]));
  for (const u of users) {
    if (!ids.includes(u.id)) continue;
    const pr = profBy.get(u.id);
    const step = recoveryStep({
      createdAt: u.created_at, now: atBy.get(u.id), emailReminders: true, profilePlan: pr?.plan, staff: STAFF.includes(pr?.role as (typeof STAFF)[number]),
      paid: paid.has(u.id), comp: comp.has(u.id), tester: tester.has(u.id), hasCharge: charged.has(u.id),
    });
    if (step) out.set(u.id, step);
  }
  return out;
}

/**
 * Correos después del primer pago (primer-pago.ts): qué pieza le toca hoy a cada cuenta del lote. Solo a la hora del
 * recordatorio y con los recordatorios por correo activos. Si la lectura de suscripciones falla, nadie del lote la recibe:
 * sin esos datos podría llegarle a quien canceló o pasó a anual. Exportada para pruebas.
 */
export async function firstPaymentFor(admin: SupabaseClient, users: Pick<Profile, "id">[], prefsOf: Map<string, Prefs>, now: Date, mode: "hourly" | "daily"): Promise<Map<string, FirstPaymentStep>> {
  const out = new Map<string, FirstPaymentStep>();
  const ids = users.filter((u) => {
    const prefs = prefsOf.get(u.id);
    return prefs?.email_reminders && atReminderHour(now, prefs, mode);
  }).map((u) => u.id);
  if (!ids.length) return out;
  const subs = await allPages((a, b) => admin.from("subscriptions").select("user_id,provider,status,plan,billing,cancel_at_period_end,current_period_start,current_period_end,created_at").in("user_id", ids).order("id").range(a, b));
  if (subs.error) { logError("cron:recordatorios", "first_payment_query_failed", { code: subs.error.code }); return out; }
  const subsBy = new Map<string, FirstPaymentSub[]>();
  for (const r of subs.data as (FirstPaymentSub & { user_id: string })[]) subsBy.set(r.user_id, [...(subsBy.get(r.user_id) ?? []), r]);
  for (const id of ids) {
    const step = firstPaymentStep({ subs: subsBy.get(id) ?? [], now, emailReminders: true });
    if (step) out.set(id, step);
  }
  return out;
}

/** Pieza del cierre de la Temporada 1 de hoy. `chargeToday`: hoy le llega el aviso o el correo de su cobro (tienen prioridad). */
export type SeasonCloseDue = { step: SeasonCloseStep; chargeToday: boolean };

/**
 * Cierre de la Temporada 1 (temporada-cierre.ts): qué pieza le toca hoy a cada cuenta del lote. Solo el 16 y el 21 de
 * noviembre en Costa Rica, a la hora del recordatorio y con permiso de novedades y promociones. Revalida acceso e
 * inscripción en cada corrida. Si alguna lectura falla, nadie del lote la recibe: sin esos datos podría llegarle a quien ya
 * se inscribió o no tiene acceso. Exportada para pruebas.
 */
export async function seasonCloseFor(admin: SupabaseClient, users: Pick<Profile, "id" | "created_at">[], prefsOf: Map<string, Prefs>, now: Date, mode: "hourly" | "daily"): Promise<Map<string, SeasonCloseDue>> {
  const out = new Map<string, SeasonCloseDue>();
  if (!seasonCloseStepAt(now)) return out;
  const ids = users.filter((u) => {
    const prefs = prefsOf.get(u.id);
    return prefs?.marketing && atReminderHour(now, prefs, mode);
  }).map((u) => u.id);
  if (!ids.length) return out;
  const [prof, subs, comps, owned, charges] = await Promise.all([
    allPages((a, b) => admin.from("profiles").select("id,plan,role").in("id", ids).order("id").range(a, b)),
    allPages((a, b) => admin.from("subscriptions").select(SUB_READ).in("user_id", ids).order("id").range(a, b)),
    allPages((a, b) => admin.from("comp_grants").select("user_id,plan,previous_plan,starts_at,expires_at,revoked_at,created_at").in("user_id", ids).order("user_id").order("created_at").range(a, b)),
    allPages((a, b) => admin.from("challenge_entitlements").select("user_id,challenge_slug").in("user_id", ids).in("challenge_slug", T1_SLUGS).order("user_id").range(a, b)),
    allPages((a, b) => admin.from("trial_charges").select("user_id,charge_at,reminder_sent_at").in("user_id", ids).order("user_id").range(a, b)),
  ]);
  const failed = [prof, subs, comps, owned, charges].find((r) => r.error);
  if (failed) { logError("cron:recordatorios", "season_close_query_failed", { code: failed.error?.code }); return out; }
  const profBy = new Map((prof.data as { id: string; plan: string | null; role: string | null }[]).map((r) => [r.id, r]));
  const subsBy = new Map<string, SubscriptionRow[]>(), compsBy = new Map<string, CompRow[]>();
  for (const r of subs.data as SubscriptionRow[]) subsBy.set(r.user_id, [...(subsBy.get(r.user_id) ?? []), r]);
  for (const r of comps.data as (CompRow & { user_id: string })[]) compsBy.set(r.user_id, [...(compsBy.get(r.user_id) ?? []), r]);
  const enrolled = new Set((owned.data as { user_id: string }[]).map((r) => r.user_id));
  const chargesBy = new Map<string, { charge_at: string | null; reminder_sent_at: string | null }[]>();
  for (const r of charges.data as { user_id: string; charge_at: string | null; reminder_sent_at: string | null }[]) chargesBy.set(r.user_id, [...(chargesBy.get(r.user_id) ?? []), r]);
  for (const u of users) {
    if (!ids.includes(u.id)) continue;
    const pr = profBy.get(u.id);
    const ent = entitlementsFrom({ profilePlan: pr?.plan, role: pr?.role, createdAt: u.created_at, subs: subsBy.get(u.id) ?? [], comps: compsBy.get(u.id) ?? [], now });
    const step = seasonCloseStep({ now, marketing: true, access: ent.app, staff: STAFF.includes(pr?.role as (typeof STAFF)[number]), enrolled: enrolled.has(u.id) });
    if (!step) continue;
    const tz = prefsOf.get(u.id)!.timezone;
    const today = localClock(now, tz).iso;
    const onToday = (iso: string | null) => !!iso && Number.isFinite(Date.parse(iso)) && todayIn(tz, new Date(iso)).iso === today;
    out.set(u.id, { step, chargeToday: (chargesBy.get(u.id) ?? []).some((c) => onToday(c.reminder_sent_at) || onToday(c.charge_at)) });
  }
  return out;
}

/** ¿Es la corrida del recordatorio de esta persona? (diario: siempre; cada hora: su hora del recordatorio). */
function atReminderHour(now: Date, prefs: Prefs, mode: "hourly" | "daily") {
  return mode === "daily" || localClock(now, prefs.timezone).hour === reminderHour(prefs);
}

type LogRow = { user_id: string; kind: string; local_day: string; pushes: number; channels?: string[] | null };

/** Hora local del recordatorio (HH de reminder_time; 7 si no es válida). */
const reminderHour = (prefs: Prefs) => (isHHMM(prefs.reminder_time) ? Math.floor(toMinutes(prefs.reminder_time) / 60) : 7);

/** Instante de hoy (día local) a la hora del recordatorio, en punto: con él se decide si hoy es el día del correo de recuperación. Exportada para pruebas. */
export function recoveryAt(now: Date, prefs: Prefs): Date {
  const c = localClock(now, prefs.timezone);
  return new Date(Math.floor(now.getTime() / 60_000) * 60_000 - ((c.hour - reminderHour(prefs)) * 60 + c.minute) * 60_000);
}

type Grouped = {
  wkBy: Map<string, { user_id: string; day: string }[]>; dlBy: Map<string, { user_id: string; day: string }[]>; wsBy: Map<string, { user_id: string; day: string; kg: number }[]>;
  logBy: Map<string, LogRow[]>; subBy: Map<string, (PushSub & { user_id: string })[]>;
  phoneBy: Map<string, (NativeToken & { user_id: string })[]>;
  goalBy: Map<string, GoalRow>;
  /** Pieza de la secuencia de la prueba que le toca hoy (trialSequenceFor). */
  stepBy: Map<string, TrialStep>;
  /** Cuentas cuya pieza de hoy es la de los 7 días gratis con tarjeta (cardTrialFor). */
  cardTrialIds: Set<string>;
  /** Pieza después del primer pago que le toca hoy (firstPaymentFor). */
  payBy: Map<string, FirstPaymentStep>;
  /** Correo de recuperación (día 8 o 10) que toca hoy, en el día local (recoveryFor). */
  recoveryBy: Map<string, RecoveryStep>;
  /** Pieza del cierre de la Temporada 1 que toca hoy (seasonCloseFor). */
  seasonBy: Map<string, SeasonCloseDue>;
};
type GoalRow = { user_id: string; start_weight: number | string; goal_weight: number | string; goal_date: string | null };

/** Meta para los correos: el peso actual es el último pesaje (hasta 21 días) o, si no hay, el inicial. Exportada para pruebas. */
export function goalFor(g: GoalRow | undefined, weights: { day: string; kg: number | string }[]): T.Goal | null {
  if (!g) return null;
  const goal = Number(g.goal_weight), start = Number(g.start_weight);
  if (!Number.isFinite(goal) || !Number.isFinite(start)) return null;
  const last = [...weights].sort((a, b) => (a.day < b.day ? -1 : 1)).at(-1);
  const current = last ? Number(last.kg) : start;
  return { start, current: Number.isFinite(current) ? current : start, goal, date: g.goal_date };
}

async function processUser(admin: SupabaseClient, u: Profile, prefsOf: Map<string, Prefs>, now: Date, mode: "hourly" | "daily", stats: RunStats, { wkBy, dlBy, wsBy, logBy, subBy, phoneBy, goalBy, stepBy, recoveryBy, payBy, seasonBy, cardTrialIds }: Grouped) {
  {
    const prefs = prefsOf.get(u.id)!;
    const c = localClock(now, prefs.timezone);
    const workouts = (wkBy.get(u.id) ?? []).map((r) => r.day);
    const active = new Set<string>([...workouts, ...(dlBy.get(u.id) ?? []).map((r) => r.day), ...(wsBy.get(u.id) ?? []).map((r) => r.day)]);
    const past = [...active].filter((d) => d <= c.iso).sort();
    const last = past[past.length - 1];
    const todayLogs = (logBy.get(u.id) ?? []).filter((l) => l.local_day === c.iso);
    const sched = scheduleFor(Number(u.train_days ?? 6));
    const eq = (u.equipment as Equipment) ?? "gym";
    // Primera semana sin entrenar: cada día se le recuerda su primer entreno (en un día de descanso, la próxima sesión,
    // la misma que adelanta /app/entreno). Las cuentas nuevas no tienen entrenos más viejos que la ventana de 61 días.
    const firstWeek = workouts.length === 0 && !!u.created_at && daysBetween(u.created_at.slice(0, 10), c.iso) <= 7;
    const today = planDay(c.dow, 0, sched, { equipment: eq, sex: u.sex });
    const nd = firstWeek && today.tpl === null ? nextTrainingDow(sched, c.dow) : null;
    const plan = nd == null ? today : planDay(nd, 0, sched, { equipment: eq, sex: u.sex });
    const streak = streakOf(active, c.iso).days;
    const userSubs = subBy.get(u.id) ?? [];
    const userPhones = (phoneBy.get(u.id) ?? []).map((t) => ({ token: t.token, platform: t.platform }));

    const decisions = decide({
      now, prefs, mode,
      trainingDay: today.tpl !== null,
      firstWeek,
      trainedToday: workouts.includes(c.iso),
      activeToday: active.has(c.iso),
      streak,
      daysInactive: last ? daysBetween(last, c.iso) : null,
      sentToday: todayLogs.map((l) => l.kind),
      pushesToday: todayLogs.reduce((a, l) => a + (l.pushes ?? 0), 0),
      hasPushSubscription: userSubs.length + userPhones.length > 0,
      hasEmail: true,
    });
    // Secuencia de la prueba: a la hora del recordatorio, una vez por pieza y por cuenta (ONCE_DAY).
    const remindHour = reminderHour(prefs);
    const step = mode === "daily" || c.hour === remindHour ? stepBy.get(u.id) ?? null : null;
    // Después del primer pago: una vez por cuenta y pieza (si ya se reclamó en su ventana, no se repite).
    const userLogs = logBy.get(u.id) ?? [];
    const pay = payBy.get(u.id) ?? null;
    const payDue = pay && !userLogs.some((l) => l.kind === pay) ? pay : null;
    const recovery = recoveryBy.get(u.id) ?? null;
    const recoveryNow = recovery && (mode === "daily" || c.hour === remindHour) ? recovery : null;
    const season = seasonBy.get(u.id) ?? null;
    const seasonDue = season && !userLogs.some((l) => l.kind === season.step) ? season : null;
    // Activación (#225): si hoy salió una pieza, ese día no sale otro correo de rutina ni la pieza de la prueba (cede ante
    // A1 y A2, docs/emails/activacion.md). Push y campanita siguen igual.
    // Lo mismo con los correos de regreso (#320, antes el del segundo entreno de #286): si choca, gana el de regreso.
    const activationToday = todayLogs.some((l) => (isActivationKind(l.kind) || isComebackKind(l.kind) || l.kind === LEGACY_R2_KIND) && l.channels?.includes("email"));
    if (activationToday) for (const d of decisions) d.email = false;
    const trialStep = activationToday ? null : step;
    // Meta semanal (#288): a la hora del recordatorio, el día en que todavía llega a su meta pero va atrás; una vez por
    // semana. No sale con una pieza de activación hoy ni el día de la reactivación (ese mensaje ya le habla).
    const monday = weekMonday(c.iso);
    const weekGoal = weeklyGoal({ trainDays: u.train_days, regDay: registrationDay(u.created_at, prefs.timezone), monday });
    const nudge = atReminderHour(now, prefs, mode) && !activationToday && !decisions.some((d) => d.kind === "reactivacion_3" || d.kind === "reactivacion_7")
      && weeklyNudgeDue({ today: c.iso, goal: weekGoal, days: workouts, sentThisWeek: userLogs.some((l) => l.kind === WEEKLY_KIND && l.local_day >= monday) });
    if (!decisions.length && !trialStep && !recoveryNow && !payDue && !seasonDue && !nudge) return;

    let email: string | null | undefined;
    const getEmail = async () => {
      if (email === undefined) { const { data } = await admin.auth.admin.getUserById(u.id); email = data.user?.email ?? null; }
      return email;
    };
    const name = u.full_name || "";
    const voice: Voice = parseVoice(u.lenguaje);
    const goal = goalFor(goalBy.get(u.id), wsBy.get(u.id) ?? []);

    // La pieza reemplaza el correo del recordatorio (o la reactivación) de ese día; push y campanita siguen igual.
    const stepSent = !!trialStep && await sendTrialStep(admin, u, trialStep, getEmail, stats, cardTrialIds.has(u.id));
    if (stepSent) for (const d of decisions) if (REPLACED_BY_STEP.has(d.kind)) d.email = false;
    // Recuperación: en su día local no sale ningún otro correo, ni el semanal, a ninguna hora (antes o después de la pieza).
    // Solo si reclamarla falló siguen los demás (ese día no salió). Push y campanita siguen igual.
    if (recovery && (!recoveryNow || await sendRecovery(admin, u, recoveryNow, getEmail, stats))) {
      for (const d of decisions) d.email = false;
    }

    // Nunca dos correos el mismo día local. Si hoy ya salió (o sale) otro correo, incluido el resumen semanal del lunes, la
    // pieza se omite y queda anotada; si sale la pieza, reemplaza el correo del recordatorio, la reactivación o la racha.
    // La pieza de la prueba y la recuperación se anotan con ONCE_DAY (no salen en todayLogs): se revisan aparte, y el día
    // local de la recuperación es todo suyo, haya salido ya o no.
    const paySentToday = todayLogs.some((l) => isFirstPaymentStep(l.kind) && l.channels?.includes("email"));
    let paySent = false;
    if (payDue) {
      const otherEmail = stepSent || !!recovery || todayLogs.some((l) => l.channels?.includes("email")) || decisions.some((d) => d.kind === "semanal" && d.email) || (c.dow === 1 && prefs.weekly_summary);
      paySent = await sendFirstPaymentStep(admin, u.id, payDue, c.iso, otherEmail, getEmail, stats);
    }
    if (paySent || paySentToday) for (const d of decisions) d.email = false;

    // Cierre de la Temporada 1: cede ante el cobro, la prueba, la recuperación, el primer pago o un correo que ya salió hoy
    // (se omite y queda anotada). Si sale, reemplaza los correos de rutina de esta corrida, también el resumen semanal: el
    // 16 de noviembre es lunes y la pieza tiene fecha (el resumen vuelve el lunes siguiente). Push y campanita siguen igual.
    const seasonSentToday = todayLogs.some((l) => isSeasonCloseStep(l.kind) && l.channels?.includes("email"));
    let seasonSent = false;
    if (seasonDue) {
      const otherEmail = seasonDue.chargeToday || !!trialStep || !!recovery || !!payDue || paySentToday || todayLogs.some((l) => l.channels?.includes("email"));
      seasonSent = await sendSeasonClose(admin, u.id, seasonDue.step, c.iso, otherEmail, getEmail, stats);
    }
    if (seasonSent || seasonSentToday) for (const d of decisions) d.email = false;

    // Meta semanal: reemplaza al recordatorio de rutina de hoy (correo y push). El correo cede ante cualquier otro de hoy.
    if (nudge) {
      const otherEmail = stepSent || !!recovery || paySent || paySentToday || seasonSent || seasonSentToday || todayLogs.some((l) => l.channels?.includes("email")) || decisions.some((d) => d.kind === "semanal" && d.email);
      const pushesToday = todayLogs.reduce((a, l) => a + (l.pushes ?? 0), 0);
      const push = prefs.push_reminders && userSubs.length + userPhones.length > 0 && !inQuietHours(c, prefs.quiet_start, prefs.quiet_end) && pushesToday < MAX_PUSHES_PER_DAY;
      const mail = prefs.email_reminders && !otherEmail;
      const nextDow = today.tpl === null ? nextTrainingDow(sched, c.dow) : null;
      const session = nextDow == null ? today : planDay(nextDow, 0, sched, { equipment: eq, sex: u.sex });
      if ((push || mail) && await sendWeeklyNudge(admin, u, { day: c.iso, monday, count: weekCount(workouts, c.iso), goal: weekGoal, mins: session.mins ?? null, push, mail }, { web: userSubs, native: userPhones }, getEmail, stats)) {
        const i = decisions.findIndex((d) => d.kind === "recordatorio");
        if (i >= 0) decisions.splice(i, 1);
        if (mail) for (const d of decisions) d.email = false;
      }
    }

    for (const d of decisions) {
      // Reclamar el envío: si otra corrida ya lo hizo hoy, no se repite.
      const { data: claimed, error } = await admin.from("notification_log")
        .upsert({ user_id: u.id, kind: d.kind, local_day: c.iso, channels: channels(d), pushes: d.push ? 1 : 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
        .select("id");
      if (error) { stats.errors++; continue; }
      if (!claimed?.length) continue;

      const weekly = d.kind === "semanal" ? await weeklyData(admin, u, c.iso, workouts, wsBy.get(u.id) ?? [], streak, sched, eq) : null;
      const lift = d.kind === "recordatorio" ? await lastLiftFact(admin, u.id, plan.exercises.map((e) => e.id)) : null;
      const copy = copyFor(d.kind, { name, routine: plan.name, mins: plan.mins, streak, trainingDay: plan.tpl !== null, firstWorkout: firstWeek, voice, hook: plan.hook, lift, workouts: weekly?.workouts, kgDelta: weekly && weekly.kgStart != null && weekly.kgEnd != null ? weekly.kgEnd - weekly.kgStart : null, day: c.iso });

      if (d.inapp) await admin.from("notifications").insert({ user_id: u.id, kind: d.kind, title: copy.title, body: copy.body, url: copy.url });
      if (d.push) stats.push += await sendPush(admin, { web: userSubs, native: userPhones }, { ...copy, tag: d.kind });
      if (d.email) {
        const to = await getEmail();
        if (to) {
          const msg = emailFor(d.kind, { u, name, plan, streak, weekly, goal, fact: lift ? liftLine(voice, lift) : null, first: firstWeek });
          const r = await sendEmail(to, withLoginLinks(msg.email, u.id), { idempotencyKey: `${d.kind}/${u.id}/${c.iso}`, unsubscribe: msg.unsubscribe, tags: { kind: d.kind } });
          if (r.ok) stats.email++;
        }
      }
      stats.sent[d.kind] = (stats.sent[d.kind] ?? 0) + 1;
    }
  }
}

/**
 * Reclama y envía el recordatorio de la meta semanal (#288): push y correo según `push` y `mail`. Se reclama en
 * notification_log (kind meta_semanal, día local) antes de enviarse. Si el correo no sale, el push sí cuenta: el turno de la
 * semana queda usado. true si se reclamó en esta corrida.
 */
async function sendWeeklyNudge(admin: SupabaseClient, u: Profile, x: { day: string; monday: string; count: number; goal: number; mins: number | null; push: boolean; mail: boolean },
  devices: { web: PushSub[]; native: NativeToken[] }, getEmail: () => Promise<string | null>, stats: RunStats): Promise<boolean> {
  const userId = u.id;
  const { data: claimed, error } = await admin.from("notification_log")
    .upsert({ user_id: userId, kind: WEEKLY_KIND, local_day: x.day, channels: [...(x.push ? ["push"] : []), ...(x.mail ? ["email"] : [])], pushes: x.push ? 1 : 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
    .select("id");
  if (error) { stats.errors++; return false; }
  if (!claimed?.length) return false;
  const copy = weeklyNudgeCopy(x.count, x.goal, x.mins);
  if (x.push) stats.push += await sendPush(admin, devices, { ...copy, url: "/app/entreno", tag: WEEKLY_KIND });
  if (x.mail) {
    const to = await getEmail();
    if (to) {
      const unsubscribe = unsubscribeUrl(userId, "recordatorios");
      const r = await sendEmail(to, withLoginLinks(T.metaSemanal({ count: x.count, goal: x.goal, mins: x.mins, unsubscribe, locale: u.locale }), userId), { idempotencyKey: weeklyIdemKey(userId, x.monday), unsubscribe, tags: { kind: WEEKLY_KIND } });
      if (r.ok) stats.email++;
    }
  }
  stats.sent[WEEKLY_KIND] = (stats.sent[WEEKLY_KIND] ?? 0) + 1;
  return true;
}

/** Correos del día que la pieza de la prueba reemplaza (el resumen semanal no: es otro aviso que la persona eligió). */
const REPLACED_BY_STEP = new Set<Kind>(["recordatorio", "reactivacion_3", "reactivacion_7", "racha"]);

/** Reclama y envía una pieza de la secuencia. true si se reclamó en esta corrida (aunque el correo fallara). */
async function sendTrialStep(admin: SupabaseClient, u: Profile, step: TrialStep, getEmail: () => Promise<string | null>, stats: RunStats, cardTrial = false): Promise<boolean> {
  const userId = u.id;
  const { data: claimed, error } = await admin.from("notification_log")
    .upsert({ user_id: userId, kind: step, local_day: ONCE_DAY, channels: ["email"], pushes: 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
    .select("id");
  if (error) { stats.errors++; return false; }
  if (!claimed?.length) return false;
  const to = await getEmail();
  if (to) {
    const unsubscribe = unsubscribeUrl(userId, "recordatorios");
    // #327: con sus datos reales (entrenos, series, kg); si la lectura falla, progress null y habla de su primer entreno.
    const progress = await progressOf(admin, userId);
    // 7 días gratis con tarjeta: el correo habla de lo que le falta. Sin poder leer sus comidas, no se le dice que no hizo ninguna.
    const meals = cardTrial ? await admin.from("meals").select("id", { count: "exact", head: true }).eq("user_id", userId).limit(1) : null;
    const mail = cardTrial && step !== "prueba_d6"
      ? T.sieteDias({ day: stepDay(step) as 2 | 4, focus: cardTrialFocus({ workouts: progress?.workouts ?? 1, meals: meals?.error ? 1 : meals?.count ?? 0 }), progress, unsubscribe, locale: u.locale, units: u.units ?? undefined })
      : null;
    const r = await sendEmail(to, withLoginLinks(mail ?? T.secuenciaPrueba({ day: stepDay(step), unsubscribe, locale: u.locale, progress, personal: true, units: u.units ?? undefined }), userId), { idempotencyKey: `${step}/${userId}`, unsubscribe, ...(mail ? { replyTo: "hola@bananaburn.app" } : {}), tags: { kind: step } });
    if (r.ok) stats.email++;
  }
  stats.sent[step] = (stats.sent[step] ?? 0) + 1;
  return true;
}

/**
 * Reclama y envía (u omite) una pieza después del primer pago. Se reclama con el día local del envío: así cuenta para la
 * regla de un correo por día. `omit`: hoy ya va otro correo; se anota con channels vacío y no se envía.
 * true si se reclamó para enviarse en esta corrida (aunque el correo fallara).
 */
async function sendFirstPaymentStep(admin: SupabaseClient, userId: string, step: FirstPaymentStep, localDay: string, omit: boolean, getEmail: () => Promise<string | null>, stats: RunStats): Promise<boolean> {
  const { data: claimed, error } = await admin.from("notification_log")
    .upsert({ user_id: userId, kind: step, local_day: localDay, channels: omit ? [] : ["email"], pushes: 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
    .select("id");
  if (error) { stats.errors++; return false; }
  if (!claimed?.length) return false;
  if (omit) { stats.sent[`${step}_omitido`] = (stats.sent[`${step}_omitido`] ?? 0) + 1; return false; }
  const to = await getEmail();
  if (to) {
    const unsubscribe = unsubscribeUrl(userId, "recordatorios");
    const r = await sendEmail(to, withLoginLinks(T.primerPago({ day: firstPaymentDay(step), unsubscribe }), userId), { idempotencyKey: `${step}/${userId}`, unsubscribe, tags: { kind: step } });
    if (r.ok) stats.email++;
  }
  stats.sent[step] = (stats.sent[step] ?? 0) + 1;
  return true;
}

/**
 * Reclama y envía (u omite) una pieza del cierre de la Temporada 1, con el día local del envío (cuenta para la regla de un
 * correo por día). `omit`: hoy ya va otro correo; se anota con channels vacío y no se envía. Baja de "marketing".
 * true si se reclamó para enviarse en esta corrida (aunque el correo fallara).
 */
async function sendSeasonClose(admin: SupabaseClient, userId: string, step: SeasonCloseStep, localDay: string, omit: boolean, getEmail: () => Promise<string | null>, stats: RunStats): Promise<boolean> {
  const { data: claimed, error } = await admin.from("notification_log")
    .upsert({ user_id: userId, kind: step, local_day: localDay, channels: omit ? [] : ["email"], pushes: 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
    .select("id");
  if (error) { stats.errors++; return false; }
  if (!claimed?.length) return false;
  if (omit) { stats.sent[`${step}_omitido`] = (stats.sent[`${step}_omitido`] ?? 0) + 1; return false; }
  const to = await getEmail();
  if (to) {
    const unsubscribe = unsubscribeUrl(userId, "marketing");
    const r = await sendEmail(to, withLoginLinks(T.temporadaCierre({ day: seasonCloseDay(step), unsubscribe }), userId), { idempotencyKey: seasonCloseIdemKey(step, userId), unsubscribe, tags: { kind: step } });
    if (r.ok) stats.email++;
  }
  stats.sent[step] = (stats.sent[step] ?? 0) + 1;
  return true;
}

/** Reclama y envía un correo de recuperación. false solo si reclamarlo falló; true si salió ahora o ya había salido. */
async function sendRecovery(admin: SupabaseClient, u: Profile, step: RecoveryStep, getEmail: () => Promise<string | null>, stats: RunStats): Promise<boolean> {
  const userId = u.id;
  const { data: claimed, error } = await admin.from("notification_log")
    .upsert({ user_id: userId, kind: step, local_day: ONCE_DAY, channels: ["email"], pushes: 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
    .select("id");
  if (error) { stats.errors++; return false; }
  if (!claimed?.length) return true;
  const to = await getEmail();
  if (to) {
    const unsubscribe = unsubscribeUrl(userId, "recordatorios");
    const progress = step === "recuperacion_d8" ? await progressOf(admin, userId) : null;
    const mail = T.recuperacionPrueba({ day: recoveryDay(step), unsubscribe, progress, trainDays: u.train_days, locale: u.locale, units: u.units });
    const r = await sendEmail(to, withLoginLinks(mail, userId), { idempotencyKey: recoveryIdemKey(step, userId), unsubscribe, tags: { kind: step } });
    if (r.ok) stats.email++;
  }
  stats.sent[step] = (stats.sent[step] ?? 0) + 1;
  return true;
}

/**
 * Entrenos, series y kg de la cuenta para el correo del día 8 (trialProgress). Si alguna lectura falla, null: el correo habla
 * de su plan en lugar de inventar o dejar cifras a medias.
 */
async function progressOf(admin: SupabaseClient, userId: string): Promise<TrialProgress | null> {
  const [wk, sets] = await Promise.all([
    admin.from("workouts").select("id,template,finished_at").eq("user_id", userId).limit(1000),
    admin.from("workout_sets").select("workout_id,kg,reps,done").eq("user_id", userId).limit(10000),
  ]);
  if (wk.error || sets.error) { logError("cron:recordatorios", "recovery_progress_failed", { code: (wk.error ?? sets.error)?.code }); return null; }
  return trialProgress(wk.data ?? [], sets.data ?? []);
}

const channels = (d: Decision) => [d.inapp && "inapp", d.push && "push", d.email && "email"].filter(Boolean) as string[];

type WeeklyCtx = Omit<T.WeeklyData, "name" | "unsubscribe">;

async function weeklyData(admin: SupabaseClient, u: Profile, today: string, workouts: string[], weights: { day: string; kg: number }[], streak: number, sched: ReturnType<typeof scheduleFor>, eq: Equipment): Promise<WeeklyCtx> {
  const from = isoMinus(today, 7);
  const week = workouts.filter((d) => d >= from && d < today);
  const ws = weights.filter((w) => w.day >= from && w.day < today).sort((a, b) => (a.day < b.day ? -1 : 1));
  const trend = weeklyTrend(weights.filter((w) => w.day < today).map((w) => ({ d: w.day, kg: Number(w.kg) })));
  const { data: prRows } = await admin.from("xp_events").select("kind").eq("user_id", u.id).eq("kind", "pr").gte("created_at", from + "T00:00:00Z");
  const prs = (prRows ?? []).length;
  const planned = Object.values(sched).filter(Boolean).length;
  const next = planWeek(0, sched, eq).filter((d) => d.tpl).map((d) => ({ day: DAYS[d.dow], name: d.name }));
  return {
    workouts: new Set(week).size, planned, streak,
    kgStart: ws.length ? Number(ws[0].kg) : null, kgEnd: ws.length > 1 ? Number(ws[ws.length - 1].kg) : null, trendPerWeek: trend,
    prs: prs ? [`${prs} récord${prs > 1 ? "s" : ""} nuevo${prs > 1 ? "s" : ""} esta semana`] : [],
    nextWeek: next,
  };
}

function emailFor(kind: Kind, x: { u: Profile; name: string; plan: ReturnType<typeof planDay>; streak: number; weekly: WeeklyCtx | null; goal: T.Goal | null; fact?: string | null; first?: boolean }) {
  switch (kind) {
    case "semanal": { const unsubscribe = unsubscribeUrl(x.u.id, "semanal"); return { unsubscribe, email: T.resumenSemanal({ name: x.name, ...x.weekly!, goal: x.goal, unsubscribe }) }; }
    case "racha": { const unsubscribe = unsubscribeUrl(x.u.id, "recordatorios"); return { unsubscribe, email: T.rachaEnPeligro({ name: x.name, streak: x.streak, unsubscribe }) }; }
    case "reactivacion_3":
    case "reactivacion_7": { const unsubscribe = unsubscribeUrl(x.u.id, "recordatorios"); return { unsubscribe, email: T.reactivacion({ name: x.name, days: kind === "reactivacion_3" ? 3 : 7, routine: x.plan.name, trainingDay: x.plan.tpl !== null, goal: x.goal, unsubscribe }) }; }
    case "recordatorio":
    default: { const unsubscribe = unsubscribeUrl(x.u.id, "recordatorios"); return { unsubscribe, email: T.recordatorio({ first: x.first, name: x.name, routine: x.plan.name, mins: x.plan.mins, exercises: x.plan.exercises.map((e) => e.name), streak: x.streak, goal: x.goal, unsubscribe, hook: x.plan.hook, fact: x.fact }) }; }
  }
}

// ───────────── Fin de la beta (#109) ─────────────

type BetaProfile = { id: string; created_at: string | null; full_name: string | null; plan: string | null; role: string | null; timezone: string | null; equipment?: string | null };
const SUB_READ = "id,user_id,provider_customer_id,provider_subscription_id,status,price_id,plan,billing,cancel_at_period_end,canceled_at,current_period_start,current_period_end,created_at";

/**
 * Correos del fin de la beta (beta-fin.ts) para las cuentas de la beta sin tarjeta, sin cobro programado y sin plan.
 * No toca cobros: solo lee subscriptions, comp_grants, trial_charges y payment_methods. Cada correo se reclama en
 * notification_log (kind beta_fin_N, local_day = día del correo) antes de enviarse, y Resend recibe una llave por cuenta y
 * correo: nunca sale dos veces. Si falla una lectura, la página se salta (mejor no escribirle a quien quizá ya tiene tarjeta).
 * Exportada para pruebas.
 */
export async function sendBetaEndEmails(admin: SupabaseClient, now: Date, mode: "hourly" | "daily", stats: RunStats, late: () => boolean = () => false) {
  const step = betaEndStep(now);
  if (!step) return;
  const kind = betaEndKind(step), day = betaEndDay(step);
  for (let from = 0; ; from += PAGE) {
    if (late()) { stats.partial = true; break; }
    const { data, error } = await admin.from("profiles").select("id,created_at,full_name,plan,role,timezone,equipment")
      .eq("onboarded", true).lt("created_at", BETA_ENDS_AT).order("id").range(from, from + PAGE - 1);
    if (error) { stats.ok = false; stats.errors++; logError("cron:fin-beta", "profiles_query_failed", { code: error.code, from }); break; }
    const profiles = (data ?? []) as BetaProfile[];
    if (!profiles.length) break;
    const ids = profiles.map((p) => p.id);
    const [prefs, subs, comps, charges, cards, trained] = await Promise.all([
      allPages((a, b) => admin.from("notification_prefs").select("user_id,email_reminders,timezone,quiet_start,quiet_end").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("subscriptions").select(SUB_READ).in("user_id", ids).order("id").range(a, b)),
      allPages((a, b) => admin.from("comp_grants").select("user_id,plan,previous_plan,starts_at,expires_at,revoked_at,created_at").in("user_id", ids).order("user_id").order("created_at").range(a, b)),
      allPages((a, b) => admin.from("trial_charges").select("user_id").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("payment_methods").select("user_id").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("workouts").select("user_id").in("user_id", ids).order("id").range(a, b)),
    ]);
    const failed = [prefs, subs, comps, charges, cards, trained].find((r) => r.error);
    if (failed) { stats.ok = false; stats.errors++; logError("cron:fin-beta", "query_failed", { code: failed.error?.code }); if (profiles.length < PAGE) break; continue; }
    const prefBy = new Map((prefs.data as { user_id: string; email_reminders: boolean | null; timezone: string | null; quiet_start: string | null; quiet_end: string | null }[]).map((r) => [r.user_id, r]));
    const subsBy = new Map<string, SubscriptionRow[]>(), compsBy = new Map<string, CompRow[]>();
    for (const r of subs.data as SubscriptionRow[]) subsBy.set(r.user_id, [...(subsBy.get(r.user_id) ?? []), r]);
    for (const r of comps.data as (CompRow & { user_id: string })[]) compsBy.set(r.user_id, [...(compsBy.get(r.user_id) ?? []), r]);
    const charged = new Set((charges.data as { user_id: string }[]).map((r) => r.user_id));
    const carded = new Set((cards.data as { user_id: string }[]).map((r) => r.user_id));
    const withWorkout = new Set((trained.data as { user_id: string }[]).map((r) => r.user_id));

    const due = profiles.filter((p) => {
      const pref = prefBy.get(p.id);
      const userSubs = subsBy.get(p.id) ?? [];
      const ent = entitlementsFrom({ profilePlan: p.plan, role: p.role, createdAt: p.created_at, subs: userSubs, comps: compsBy.get(p.id) ?? [], now });
      if (!betaEndEligible({ createdAt: p.created_at, emailReminders: pref?.email_reminders !== false, hasCard: carded.has(p.id), hasCharge: charged.has(p.id), paidAccess: ent.plan !== "free" })) return false;
      // Cada hora (Pro): no se escribe en horas de silencio; la próxima corrida lo toma. Diario: sale en la corrida.
      if (mode === "hourly") {
        const pr = { ...DEFAULT_PREFS, ...(pref ? stripNulls(pref) : {}), timezone: pref?.timezone || p.timezone || DEFAULT_PREFS.timezone } as Prefs;
        if (inQuietHours(localClock(now, pr.timezone), pr.quiet_start, pr.quiet_end)) return false;
      }
      return true;
    });

    await forEachLimit(due, USER_CONCURRENCY, async (p) => {
      if (late()) { stats.partial = true; return; }
      try {
        const { data: claimed, error: claimErr } = await admin.from("notification_log")
          .upsert({ user_id: p.id, kind, local_day: day, channels: ["email"], pushes: 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
          .select("id");
        if (claimErr) { stats.errors++; return; }
        if (!claimed?.length) return;
        const { data: u } = await admin.auth.admin.getUserById(p.id);
        const to = u.user?.email;
        if (!to) return;
        // El 50 % del primer mes, solo si el servidor se lo daría al guardar la tarjeta hoy (trial-billing.ts: promoFor).
        const paidBefore = (subsBy.get(p.id) ?? []).some((s) => Boolean(s.current_period_start));
        const promo = promoFor(kindFor({ createdAt: p.created_at, now }), paidBefore) !== null;
        const unsubscribe = unsubscribeUrl(p.id, "recordatorios");
        // Pasos 2 y 3: sin entrenos guardados y con gym o mixto, el botón abre el primer entreno en casa (#194).
        const home = !withWorkout.has(p.id) && offersHomeFirst((p.equipment ?? "gym") as Equipment);
        const msg = T.finBeta({ name: p.full_name || "", step, promo, unsubscribe, home });
        const r = await sendEmail(to, withLoginLinks(msg, p.id), { idempotencyKey: betaEndIdemKey(step, p.id), unsubscribe, tags: { kind } });
        if (r.ok) stats.email++;
        // Si Resend lo rechazó, se libera el turno para que la próxima corrida lo intente de nuevo (antes quedaba como enviado).
        else if (!r.skipped) await admin.from("notification_log").delete().eq("user_id", p.id).eq("kind", kind).eq("local_day", day).then(() => null, () => null);
        stats.sent[kind] = (stats.sent[kind] ?? 0) + 1;
      } catch (e) { stats.errors++; logError("cron:fin-beta", "user_failed", { kind: errCode(e) }); }
    });
    if (stats.partial || profiles.length < PAGE) break;
  }
}

// ───────────── Activación: primer entreno (#225) ─────────────

type ActivationProfile = { id: string; created_at: string | null; timezone: string | null; equipment: string | null };

/**
 * Correos de activación A0, A1 y A2 (activacion-correos.ts) a las cuentas de menos de 96 horas sin ningún entreno guardado.
 * Cada pieza se reclama en notification_log (kind activacion_N, local_day = día local del envío) antes de enviarse: una
 * vez por persona y pieza. Se omite (sin reclamar, `activacion_N_omitido` en las estadísticas) si hoy ya recibió otro
 * correo. Si Resend la rechaza, se libera el turno. Si falla una lectura, la página se salta. Exportada para pruebas.
 */
export async function sendActivationEmails(admin: SupabaseClient, now: Date, mode: "hourly" | "daily", stats: RunStats, late: () => boolean = () => false) {
  const since = new Date(now.getTime() - ACTIVATION_MAX_HOURS * 36e5).toISOString();
  const utcToday = now.toISOString().slice(0, 10);
  for (let from = 0; ; from += PAGE) {
    if (late()) { stats.partial = true; break; }
    const { data, error } = await admin.from("profiles").select("id,created_at,timezone,equipment")
      .eq("onboarded", true).gte("created_at", since).order("id").range(from, from + PAGE - 1);
    if (error) { stats.ok = false; stats.errors++; logError("cron:activacion", "profiles_query_failed", { code: error.code, from }); break; }
    const profiles = (data ?? []) as ActivationProfile[];
    if (!profiles.length) break;
    const ids = profiles.map((p) => p.id);
    const [prefs, trained, dated, once] = await Promise.all([
      allPages((a, b) => admin.from("notification_prefs").select("*").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("workouts").select("user_id").in("user_id", ids).order("id").range(a, b)),
      // Piezas ya reclamadas (las cuentas tienen menos de 96 h) y correos con fecha de hoy.
      allPages((a, b) => admin.from("notification_log").select("user_id,kind,local_day,channels,created_at").in("user_id", ids).gte("local_day", isoMinus(utcToday, 5)).order("id").range(a, b)),
      // Correos únicos (ONCE_DAY: secuencia de la prueba, recuperación) que salieron hoy.
      allPages((a, b) => admin.from("notification_log").select("user_id,kind,local_day,channels,created_at").in("user_id", ids).eq("local_day", ONCE_DAY).gte("created_at", isoMinus(utcToday, 1) + "T00:00:00Z").order("id").range(a, b)),
    ]);
    const failed = [prefs, trained, dated, once].find((r) => r.error);
    if (failed) { stats.ok = false; stats.errors++; logError("cron:activacion", "query_failed", { code: failed.error?.code }); if (profiles.length < PAGE) break; continue; }
    const prefsOf = new Map<string, Prefs>();
    const langBy = await languagesOf(admin, ids);
    for (const p of profiles) prefsOf.set(p.id, { ...DEFAULT_PREFS, timezone: p.timezone || DEFAULT_PREFS.timezone });
    for (const r of prefs.data as Record<string, unknown>[]) prefsOf.set(r.user_id as string, { ...DEFAULT_PREFS, ...stripNulls(r) } as Prefs);
    const withWorkout = new Set((trained.data as { user_id: string }[]).map((r) => r.user_id));
    const logsBy = new Map<string, LogEntry[]>();
    for (const r of [...dated.data, ...once.data] as (LogEntry & { user_id: string })[]) logsBy.set(r.user_id, [...(logsBy.get(r.user_id) ?? []), r]);

    await forEachLimit(profiles, USER_CONCURRENCY, async (p) => {
      if (late()) { stats.partial = true; return; }
      try {
        const pr = prefsOf.get(p.id)!;
        const logs = logsBy.get(p.id) ?? [];
        const step = activationDue({
          createdAt: p.created_at, now, mode, trained: withWorkout.has(p.id), emailReminders: pr.email_reminders !== false,
          timezone: pr.timezone, quietStart: pr.quiet_start, quietEnd: pr.quiet_end, reminderHour: reminderHour(pr), reminderAt: recoveryAt(now, pr),
          sent: logs.filter((l) => ACTIVATION_KINDS.includes(l.kind as (typeof ACTIVATION_KINDS)[number])).map((l) => l.kind),
        });
        if (step === null) return;
        const kind = activationKind(step);
        // Para no saturar: si hoy ya recibió otro correo (recordatorio, fin de la beta, prueba), hoy no sale.
        if (emailedToday(logs, now, pr.timezone)) { stats.sent[`${kind}_omitido`] = (stats.sent[`${kind}_omitido`] ?? 0) + 1; return; }
        const day = localClock(now, pr.timezone).iso;
        const { data: claimed, error: claimErr } = await admin.from("notification_log")
          .upsert({ user_id: p.id, kind, local_day: day, channels: ["email"], pushes: 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
          .select("id");
        if (claimErr) { stats.errors++; return; }
        if (!claimed?.length) return;
        const { data: u } = await admin.auth.admin.getUserById(p.id);
        const to = u.user?.email;
        if (!to) return;
        const unsubscribe = unsubscribeUrl(p.id, "recordatorios");
        // Misma regla que el fin de la beta (#207/#209): con gym o mixto, el botón abre el primer entreno en casa.
        const msg = T.activacion({ step, home: offersHomeFirst((p.equipment ?? "gym") as Equipment), unsubscribe, locale: langBy.get(p.id)?.locale });
        const r = await sendEmail(to, withLoginLinks(msg, p.id), { idempotencyKey: activationIdemKey(step, p.id), unsubscribe, tags: { kind } });
        if (r.ok) stats.email++;
        // Si Resend la rechazó, se libera el turno para que la próxima corrida lo intente de nuevo (como el fin de la beta).
        else if (!r.skipped) { await admin.from("notification_log").delete().eq("user_id", p.id).eq("kind", kind).eq("local_day", day).then(() => null, () => null); return; }
        stats.sent[kind] = (stats.sent[kind] ?? 0) + 1;
      } catch (e) { stats.errors++; logError("cron:activacion", "user_failed", { kind: errCode(e) }); }
    });
    if (stats.partial || profiles.length < PAGE) break;
  }
}

// ───────────── Regreso (#320) ─────────────

type ComebackProfile = { id: string; created_at: string | null; timezone: string | null; plan: string | null; role: string | null; full_name: string | null; train_days: number | null; equipment: string | null; sex?: string | null };

/**
 * Correos de regreso R1 a R4 (regreso.ts) a las cuentas de menos de 14 días que terminaron su primer entreno y no hicieron el
 * siguiente, con las exclusiones de la secuencia de la prueba. Cada correo se reclama en notification_log (kind regreso_rN,
 * local_day = día local del envío) antes de enviarse: una vez por cuenta. Se omite (sin reclamar, `regreso_rN_omitido`) si
 * hoy ya recibió otro correo o es el día de su correo de recuperación. Si Resend lo rechaza, se libera el turno. Si falla una
 * lectura, la página se salta. Exportada para pruebas.
 */
export async function sendComebackEmails(admin: SupabaseClient, now: Date, mode: "hourly" | "daily", stats: RunStats, late: () => boolean = () => false) {
  const since = new Date(now.getTime() - COMEBACK_DAYS * 24 * 36e5).toISOString();
  const utcToday = now.toISOString().slice(0, 10);
  for (let from = 0; ; from += PAGE) {
    if (late()) { stats.partial = true; break; }
    const { data, error } = await admin.from("profiles").select("id,created_at,timezone,plan,role,full_name,train_days,equipment,sex")
      .eq("onboarded", true).gte("created_at", since).order("id").range(from, from + PAGE - 1);
    if (error) { stats.ok = false; stats.errors++; logError("cron:regreso", "profiles_query_failed", { code: error.code, from }); break; }
    const profiles = (data ?? []) as ComebackProfile[];
    if (!profiles.length) break;
    const ids = profiles.map((p) => p.id);
    const [prefs, done, subs, comps, testers, charges, sent, dated, once] = await Promise.all([
      allPages((a, b) => admin.from("notification_prefs").select("*").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("workouts").select("id,user_id,finished_at").in("user_id", ids).gte("finished_at", since).order("id").range(a, b)),
      allPages((a, b) => admin.from("subscriptions").select("user_id,status").in("user_id", ids).order("id").range(a, b)),
      allPages((a, b) => admin.from("comp_grants").select("user_id,revoked_at").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("tester_grants").select("user_id,revoked_at").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("trial_charges").select("user_id,status,kind,charge_at,reminder_sent_at").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("notification_log").select("user_id,kind").in("user_id", ids).in("kind", [...COMEBACK_KINDS, LEGACY_R2_KIND]).order("id").range(a, b)),
      // Correos con fecha de hoy y únicos (ONCE_DAY) que salieron hoy, para no mandar dos el mismo día.
      allPages((a, b) => admin.from("notification_log").select("user_id,kind,local_day,channels,created_at").in("user_id", ids).gte("local_day", isoMinus(utcToday, 1)).order("id").range(a, b)),
      allPages((a, b) => admin.from("notification_log").select("user_id,kind,local_day,channels,created_at").in("user_id", ids).eq("local_day", ONCE_DAY).gte("created_at", isoMinus(utcToday, 1) + "T00:00:00Z").order("id").range(a, b)),
    ]);
    const failed = [prefs, done, subs, comps, testers, charges, sent, dated, once].find((r) => r.error);
    if (failed) { stats.ok = false; stats.errors++; logError("cron:regreso", "query_failed", { code: failed.error?.code }); if (profiles.length < PAGE) break; continue; }
    const prefsOf = new Map<string, Prefs>();
    const langBy = await languagesOf(admin, ids);
    for (const p of profiles) prefsOf.set(p.id, { ...DEFAULT_PREFS, timezone: p.timezone || DEFAULT_PREFS.timezone });
    for (const r of prefs.data as Record<string, unknown>[]) if (prefsOf.has(r.user_id as string)) prefsOf.set(r.user_id as string, { ...DEFAULT_PREFS, ...stripNulls(r) } as Prefs);
    const has = (rows: unknown[], ok: (r: Record<string, unknown>) => boolean = () => true) => new Set((rows as Record<string, unknown>[]).filter(ok).map((r) => r.user_id as string));
    const paid = has(subs.data, (r) => r.status !== "incomplete");
    const comp = has(comps.data, (r) => !r.revoked_at);
    const tester = has(testers.data, (r) => !r.revoked_at);
    const chargeBy = new Map((charges.data as (TrialSequenceCharge & { user_id: string })[]).map((r) => [r.user_id, r]));
    const doneBy = new Map<string, { id: string; finished_at: string }[]>();
    for (const r of done.data as { id: string; user_id: string; finished_at: string }[]) doneBy.set(r.user_id, [...(doneBy.get(r.user_id) ?? []), r]);
    const sentBy = new Map<string, string[]>();
    for (const r of sent.data as { user_id: string; kind: string }[]) sentBy.set(r.user_id, [...(sentBy.get(r.user_id) ?? []), r.kind]);
    const logsBy = new Map<string, LogEntry[]>();
    for (const r of [...dated.data, ...once.data] as (LogEntry & { user_id: string })[]) logsBy.set(r.user_id, [...(logsBy.get(r.user_id) ?? []), r]);

    await forEachLimit(profiles, USER_CONCURRENCY, async (p) => {
      if (late()) { stats.partial = true; return; }
      try {
        const pr = prefsOf.get(p.id)!;
        const workouts = doneBy.get(p.id) ?? [];
        const step = comebackDue({
          createdAt: p.created_at, now, mode, emailReminders: pr.email_reminders !== false, profilePlan: p.plan, staff: STAFF.includes(p.role as (typeof STAFF)[number]),
          paid: paid.has(p.id), comp: comp.has(p.id), tester: tester.has(p.id), charge: chargeBy.get(p.id) ?? null,
          finished: workouts.map((w) => w.finished_at), timezone: pr.timezone, quietStart: pr.quiet_start, quietEnd: pr.quiet_end, sent: sentBy.get(p.id) ?? [],
        });
        if (step === null) return;
        const kind = comebackKind(step);
        // Un correo por día: si hoy ya salió otro, o hoy toca el de recuperación (día 8 o 10, que manda en su día), no sale.
        if (emailedToday(logsBy.get(p.id) ?? [], now, pr.timezone) || recoveryStepAt(p.created_at, mode === "hourly" ? recoveryAt(now, pr) : now)) {
          stats.sent[`${kind}_omitido`] = (stats.sent[`${kind}_omitido`] ?? 0) + 1;
          return;
        }
        const day = localClock(now, pr.timezone).iso;
        const { data: claimed, error: claimErr } = await admin.from("notification_log")
          .upsert({ user_id: p.id, kind, local_day: day, channels: ["email"], pushes: 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
          .select("id");
        if (claimErr) { stats.errors++; return; }
        if (!claimed?.length) return;
        const { data: u } = await admin.auth.admin.getUserById(p.id);
        const to = u.user?.email;
        if (!to) return;
        const unsubscribe = unsubscribeUrl(p.id, "recordatorios");
        const lang = langBy.get(p.id);
        const r = step === "r3"
          ? await sendEmail(to, T.regresoPregunta({ name: p.full_name || "", unsubscribe, locale: lang?.locale }), { idempotencyKey: comebackIdemKey(step, p.id), unsubscribe, tags: { kind }, from: T.COMEBACK_QUESTION_FROM, replyTo: T.COMEBACK_QUESTION_REPLY_TO })
          : await sendEmail(to, withLoginLinks(T.regreso({ step, ...(await comebackSession(admin, p, workouts, localClock(now, pr.timezone).dow)), unsubscribe, locale: lang?.locale, units: lang?.units }), p.id),
            { idempotencyKey: comebackIdemKey(step, p.id), unsubscribe, tags: { kind } });
        if (r.ok) stats.email++;
        // Si Resend lo rechazó, se libera el turno para que la próxima corrida lo intente de nuevo (como la activación).
        else if (!r.skipped) { await admin.from("notification_log").delete().eq("user_id", p.id).eq("kind", kind).eq("local_day", day).then(() => null, () => null); return; }
        stats.sent[kind] = (stats.sent[kind] ?? 0) + 1;
      } catch (e) { stats.errors++; logError("cron:regreso", "user_failed", { kind: errCode(e) }); }
    });
    if (stats.partial || profiles.length < PAGE) break;
  }
}

/**
 * La sesión que le toca hoy (en un día de descanso, la próxima, como /app/entreno), sus minutos y el dato de su último entreno
 * (comebackLift). Si la lectura de las series falla, el correo sale sin el dato.
 */
async function comebackSession(admin: SupabaseClient, p: ComebackProfile, workouts: { id: string; finished_at: string }[], dow: number): Promise<{ routine: string; mins: number | null; lift: ReturnType<typeof comebackLift> }> {
  const sched = scheduleFor(Number(p.train_days ?? 6));
  const opts = { equipment: (p.equipment as Equipment) ?? "gym", sex: p.sex };
  const today = planDay(dow, 0, sched, opts);
  const nd = today.tpl === null ? nextTrainingDow(sched, dow) : null;
  const plan = nd == null ? today : planDay(nd, 0, sched, opts);
  const last = [...workouts].sort((a, b) => Date.parse(a.finished_at) - Date.parse(b.finished_at)).at(-1);
  let lift: ReturnType<typeof comebackLift> = null;
  if (last) {
    try {
      const { data, error } = await admin.from("workout_sets").select("exercise,kg,reps,rir").eq("workout_id", last.id).limit(200);
      if (!error && data) lift = comebackLift(plan.exercises, data as LiftSet[]);
    } catch { /* sin el dato */ }
  }
  return { routine: plan.name, mins: plan.mins ?? null, lift };
}

// ───────────── Checkout abandonado (#237) ─────────────

/**
 * "Tu plan quedó a medio camino" (checkout-abandonado.ts) a quien abrió el pago en las últimas 24 h, no pagó en 1 hora y no
 * tiene tarjeta guardada. Se reclama en notification_log (kind checkout_abandonado, local_day = día local) antes de enviarse;
 * una vez cada 7 días. Si Resend lo rechaza, se libera el turno. Si falla una lectura, el lote se salta. Exportada para pruebas.
 */
export async function sendAbandonedCheckoutEmails(admin: SupabaseClient, now: Date, stats: RunStats, late: () => boolean = () => false) {
  if (late()) { stats.partial = true; return; }
  const since = new Date(now.getTime() - ABANDONED_LOOKBACK_MS).toISOString();
  const events = await allPages((a, b) => admin.from("payment_events").select("user_id,received_at,payload")
    .eq("type", "app.checkout_started").gte("received_at", since).order("id").range(a, b));
  if (events.error) { stats.ok = false; stats.errors++; logError("cron:checkout-abandonado", "events_query_failed", { code: events.error.code }); return; }
  const byUser = new Map<string, CheckoutEvent[]>();
  for (const e of events.data as (CheckoutEvent & { user_id: string | null })[]) if (e.user_id) byUser.set(e.user_id, [...(byUser.get(e.user_id) ?? []), e]);
  const all = [...byUser.keys()];
  const utcToday = now.toISOString().slice(0, 10);
  for (let i = 0; i < all.length; i += CHUNK) {
    if (late()) { stats.partial = true; break; }
    const ids = all.slice(i, i + CHUNK);
    const [profiles, prefs, subs, charges, cards, logs] = await Promise.all([
      allPages((a, b) => admin.from("profiles").select("id,created_at,timezone").in("id", ids).order("id").range(a, b)),
      allPages((a, b) => admin.from("notification_prefs").select("*").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("subscriptions").select("user_id,status,current_period_start").in("user_id", ids).order("id").range(a, b)),
      allPages((a, b) => admin.from("trial_charges").select("user_id,status").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("payment_methods").select("user_id").in("user_id", ids).eq("status", "active").order("user_id").range(a, b)),
      allPages((a, b) => admin.from("notification_log").select("user_id,local_day").in("user_id", ids).eq("kind", ABANDONED_KIND).gte("local_day", isoMinus(utcToday, 8)).order("id").range(a, b)),
    ]);
    const failed = [profiles, prefs, subs, charges, cards, logs].find((r) => r.error);
    if (failed) { stats.ok = false; stats.errors++; logError("cron:checkout-abandonado", "query_failed", { code: failed.error?.code }); continue; }
    const group = <T extends { user_id: string }>(rows: T[]) => { const m = new Map<string, T[]>(); for (const r of rows) m.set(r.user_id, [...(m.get(r.user_id) ?? []), r]); return m; };
    const prefsOf = new Map<string, Prefs>();
    for (const p of profiles.data as { id: string; timezone: string | null }[]) prefsOf.set(p.id, { ...DEFAULT_PREFS, timezone: p.timezone || DEFAULT_PREFS.timezone });
    for (const r of prefs.data as Record<string, unknown>[]) prefsOf.set(r.user_id as string, { ...DEFAULT_PREFS, ...stripNulls(r) } as Prefs);
    const createdOf = new Map((profiles.data as { id: string; created_at: string | null }[]).map((p) => [p.id, p.created_at]));
    const subsBy = group(subs.data as (PaidSub & { user_id: string })[]);
    const chargesBy = group(charges.data as { user_id: string; status: string }[]);
    const cardsBy = group(cards.data as { user_id: string }[]);
    const logsBy = group(logs.data as { user_id: string; local_day: string }[]);

    await forEachLimit(ids, USER_CONCURRENCY, async (id) => {
      if (late()) { stats.partial = true; return; }
      try {
        // Sin perfil (cuenta borrada) no se manda nada.
        const pr = prefsOf.get(id);
        if (!pr) return;
        const userSubs = subsBy.get(id) ?? [];
        const intent = abandonedCheckoutDue({
          now, checkouts: byUser.get(id) ?? [], subs: userSubs, chargeStatuses: (chargesBy.get(id) ?? []).map((c) => c.status), cards: (cardsBy.get(id) ?? []).length,
          emailReminders: pr.email_reminders !== false, timezone: pr.timezone, quietStart: pr.quiet_start, quietEnd: pr.quiet_end,
          sentDays: (logsBy.get(id) ?? []).map((l) => l.local_day),
        });
        if (!intent) return;
        const day = localClock(now, pr.timezone).iso;
        const { data: claimed, error: claimErr } = await admin.from("notification_log")
          .upsert({ user_id: id, kind: ABANDONED_KIND, local_day: day, channels: ["email"], pushes: 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
          .select("id");
        if (claimErr) { stats.errors++; return; }
        if (!claimed?.length) return;
        const { data: u } = await admin.auth.admin.getUserById(id);
        const to = u.user?.email;
        if (!to) return;
        // El 50 % del primer mes, solo si el servidor se lo daría al guardar la tarjeta hoy (trial-billing.ts: promoFor).
        const promo = intent.billing === "mes" && promoFor(kindFor({ createdAt: createdOf.get(id), now }), userSubs.some((s) => Boolean(s.current_period_start))) !== null;
        const unsubscribe = unsubscribeUrl(id, "recordatorios");
        const msg = T.checkoutAbandonado({ ...intent, promo, unsubscribe });
        const r = await sendEmail(to, withLoginLinks(msg, id), { idempotencyKey: abandonedIdemKey(id, day), unsubscribe, tags: { kind: ABANDONED_KIND } });
        if (r.ok) stats.email++;
        // Si Resend lo rechazó, se libera el turno para que la próxima corrida lo intente de nuevo (como la activación).
        else if (!r.skipped) { await admin.from("notification_log").delete().eq("user_id", id).eq("kind", ABANDONED_KIND).eq("local_day", day).then(() => null, () => null); return; }
        stats.sent[ABANDONED_KIND] = (stats.sent[ABANDONED_KIND] ?? 0) + 1;
      } catch (e) { stats.errors++; logError("cron:checkout-abandonado", "user_failed", { kind: errCode(e) }); }
    });
  }
}

// ───────────── Rescate del paso de la tarjeta (#325) ─────────────

/**
 * "Tu plan ya está armado: falta un paso" y "Tu primer entreno te está esperando" (tarjeta-rescate.ts) a las cuentas desde
 * CARD_REQUIRED_FROM que vieron el paso de la tarjeta de la bienvenida (card_ask_view "bienvenida") en las últimas 72 h y no
 * la dejaron. Cada correo una vez por cuenta (notification_log, kind tarjeta_rescate_1/2), reclamado antes de enviarse; si
 * Resend lo rechaza, se libera el turno. Si falla una lectura, el lote se salta. Exportada para pruebas.
 */
export async function sendCardRescueEmails(admin: SupabaseClient, now: Date, stats: RunStats, late: () => boolean = () => false) {
  if (late()) { stats.partial = true; return; }
  const since = new Date(now.getTime() - RESCUE_LOOKBACK_MS).toISOString();
  const views = await allPages((a, b) => admin.from("funnel_events").select("user_id,created_at")
    .eq("name", "card_ask_view").eq("props->>where", "bienvenida").gte("created_at", since).order("id").range(a, b));
  if (views.error) { stats.ok = false; stats.errors++; logError("cron:tarjeta-rescate", "events_query_failed", { code: views.error.code }); return; }
  // La primera vez que vio el paso, por cuenta.
  const stepAt = new Map<string, string>();
  for (const v of views.data as { user_id: string | null; created_at: string }[]) {
    if (v.user_id && (!stepAt.has(v.user_id) || v.created_at < stepAt.get(v.user_id)!)) stepAt.set(v.user_id, v.created_at);
  }
  const all = [...stepAt.keys()];
  for (let i = 0; i < all.length; i += CHUNK) {
    if (late()) { stats.partial = true; break; }
    const ids = all.slice(i, i + CHUNK);
    const [profiles, prefs, subs, charges, cards, logs] = await Promise.all([
      allPages((a, b) => admin.from("profiles").select("id,created_at,timezone,role,train_days,goal_type,equipment").in("id", ids).order("id").range(a, b)),
      allPages((a, b) => admin.from("notification_prefs").select("*").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("subscriptions").select("user_id,status,current_period_start").in("user_id", ids).order("id").range(a, b)),
      allPages((a, b) => admin.from("trial_charges").select("user_id,status").in("user_id", ids).order("user_id").range(a, b)),
      allPages((a, b) => admin.from("payment_methods").select("user_id").in("user_id", ids).eq("status", "active").order("user_id").range(a, b)),
      allPages((a, b) => admin.from("notification_log").select("user_id,kind,local_day").in("user_id", ids).in("kind", [...RESCUE_KINDS]).order("id").range(a, b)),
    ]);
    const failed = [profiles, prefs, subs, charges, cards, logs].find((r) => r.error);
    if (failed) { stats.ok = false; stats.errors++; logError("cron:tarjeta-rescate", "query_failed", { code: failed.error?.code }); continue; }
    type P = { id: string; created_at: string | null; timezone: string | null; role: string | null; train_days: number | null; goal_type: string | null; equipment: string | null };
    const group = <T extends { user_id: string }>(rows: T[]) => { const m = new Map<string, T[]>(); for (const r of rows) m.set(r.user_id, [...(m.get(r.user_id) ?? []), r]); return m; };
    const prefsOf = new Map<string, Prefs>();
    for (const p of profiles.data as P[]) prefsOf.set(p.id, { ...DEFAULT_PREFS, timezone: p.timezone || DEFAULT_PREFS.timezone });
    for (const r of prefs.data as Record<string, unknown>[]) if (prefsOf.has(r.user_id as string)) prefsOf.set(r.user_id as string, { ...DEFAULT_PREFS, ...stripNulls(r) } as Prefs);
    const langBy = await languagesOf(admin, (profiles.data as P[]).map((p) => p.id));
    const subsBy = group(subs.data as (PaidSub & { user_id: string })[]);
    const chargesBy = group(charges.data as { user_id: string; status: string }[]);
    const cardsBy = group(cards.data as { user_id: string }[]);
    const logsBy = group(logs.data as { user_id: string; kind: string; local_day: string }[]);
    // 20 dic 2026: quien hizo "Tu primer minuto con Coach Banana" recibe el correo que retoma su entreno a medias. Si la
    // lectura falla, el correo de siempre (nunca se deja de mandar por esto).
    const minuteRows = await admin.from("funnel_events").select("user_id").in("user_id", ids).eq("name", "first_minute").eq("props->>stage", "done").limit(1000);
    const minuteDone = new Set(((minuteRows.data ?? []) as { user_id: string }[]).map((r) => r.user_id));

    // Sin perfil (cuenta borrada) no se manda nada. El equipo no recibe estos correos.
    await forEachLimit(profiles.data as P[], USER_CONCURRENCY, async (p) => {
      if (late()) { stats.partial = true; return; }
      try {
        if (STAFF.includes(p.role as (typeof STAFF)[number])) return;
        const pr = prefsOf.get(p.id)!;
        const kind = cardRescueDue({
          now, createdAt: p.created_at, stepAt: stepAt.get(p.id)!, subs: subsBy.get(p.id) ?? [], chargeStatuses: (chargesBy.get(p.id) ?? []).map((c) => c.status),
          cards: (cardsBy.get(p.id) ?? []).length, emailReminders: pr.email_reminders !== false, timezone: pr.timezone, quietStart: pr.quiet_start, quietEnd: pr.quiet_end,
          sent: logsBy.get(p.id) ?? [],
        });
        if (!kind) return;
        const day = localClock(now, pr.timezone).iso;
        const { data: claimed, error: claimErr } = await admin.from("notification_log")
          .upsert({ user_id: p.id, kind, local_day: day, channels: ["email"], pushes: 0 }, { onConflict: "user_id,kind,local_day", ignoreDuplicates: true })
          .select("id");
        if (claimErr) { stats.errors++; return; }
        if (!claimed?.length) return;
        const { data: u } = await admin.auth.admin.getUserById(p.id);
        const to = u.user?.email;
        if (!to) return;
        const goal = p.goal_type === "grasa" || p.goal_type === "recomp" || p.goal_type === "fuerza" ? p.goal_type : null;
        const unsubscribe = unsubscribeUrl(p.id, "recordatorios");
        const msg = T.tarjetaRescate({ kind, goal, days: p.train_days, home: offersHomeFirst((p.equipment ?? "gym") as Equipment), unsubscribe, locale: langBy.get(p.id)?.locale, payNow: payNowFor(p.created_at) && !webTrialNow(now), minute: minuteDone.has(p.id) });
        const r = await sendEmail(to, withLoginLinks(msg, p.id), { idempotencyKey: rescueIdemKey(p.id, kind), unsubscribe, tags: { kind } });
        if (r.ok) stats.email++;
        // Si Resend lo rechazó, se libera el turno para que la próxima corrida lo intente de nuevo.
        else if (!r.skipped) { await admin.from("notification_log").delete().eq("user_id", p.id).eq("kind", kind).eq("local_day", day).then(() => null, () => null); return; }
        stats.sent[kind] = (stats.sent[kind] ?? 0) + 1;
      } catch (e) { stats.errors++; logError("cron:tarjeta-rescate", "user_failed", { kind: errCode(e) }); }
    });
  }
}
