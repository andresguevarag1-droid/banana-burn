// Qué entra en "Descargar mis datos" (Ley 8968, derecho de acceso). Lista única: la usa /api/cuenta/exportar y la
// prueba account-export.test.ts compara contra las migraciones para que ninguna tabla nueva con user_id quede fuera.

/** Tablas con columna user_id que se exportan completas (todas con RLS "propio": la sesión solo ve lo suyo). */
export const EXPORT_BY_USER = [
  "goals", "weights", "measurements", "daily_logs", "meals", "workouts", "workout_sets", "workout_drafts", "coach_messages", "xp_events", "coach_usage",
  "subscriptions", "billing_customers", "payment_events", "comp_grants", "trial_charges", "billing_documents", "billing_consents", "promo_offers", "refund_requests",
  "notification_prefs", "notification_log", "saved_foods", "user_recipes", "notifications", "progress_photos",
  "user_challenges", "challenge_checkins", "challenge_milestones", "challenge_purchases", "challenge_entitlements", "user_programs",
  "device_interest", "posts", "comments", "kudos", "referral_codes", "tester_grants", "feedback_reports", "support_tickets", "profile_flair", "identity_verifications",
  "season_intake", "season_feedback", "sport_modes", "season_redemptions", "runs", "condo_members", "race_goals", "run_shoes", "run_board", "badge_overrides", "admin_notify_prefs",
  "testimonials", "ai_consents",
] as const;

/**
 * Tablas con user_id que se exportan aparte: payment_methods con las columnas que la persona puede leer (0026: marca,
 * últimos 4 y vencimiento; nunca hubo número de tarjeta), push_subscriptions con columnas elegidas (sin llaves criptográficas del
 * navegador) y referral_signals descrita (es una firma HMAC del prefijo de red, no una IP; nadie la lee por la API).
 * Los referidos y recompensas propios van en "referidos" (my_referrals y referral_rewards).
 * coach_quota_tickets (0032) va descrita: son comprobantes internos de cada pregunta al coach (fecha, sin contenido) que
 * nadie lee por la API; el conteo de preguntas ya va completo en coach_usage.
 * card_fingerprints (0045) va descrita: una huella (sha256) de la tarjeta para que la promoción del primer mes sea una por
 * tarjeta; no es el número ni se puede revertir, y nadie la lee por la API.
 * Referidores (0051): affiliates, affiliate_payout_methods (y sus comisiones y pagos) van en `referidor`; affiliate_referrals
 * va descrita en `referidor_atribucion` (de quién viene la cuenta; el referidor solo ve nombre e inicial).
 * native_push_tokens (0057) va sin el token: plataforma, versión de la app y fechas.
 * admin_events (0059) va descrita: avisos internos al dueño (registro, pagos) armados con datos que ya van completos en el
 * perfil y los pagos; nadie más que el superadmin los lee. admin_notify_prefs (0059) son las preferencias de avisos del
 * superadmin: solo existen para el dueño y van completas.
 * email_login_uses (0060) va descrita: marca qué enlaces de un toque de los correos ya se usaron (un número al azar y la
 * fecha); nadie la lee por la API.
 * funnel_events (0061) va descrita: eventos de uso (abrir el entreno, primera serie, guardar, salir) para medir dónde
 * se traba la app; sin texto escrito por la persona.
 * charge_keys (0062) va descrita: la llave interna que evita cobrar dos veces el mismo periodo; los cobros ya van completos
 * en subscriptions, payment_events y trial_charges, y nadie la lee por la API.
 * partner_trials (0082) va descrita: la prueba gratis de un socio (H2U): socio, fechas de la prueba, del aviso y del primer
 * cobro. La huella de la tarjeta no sale (es un identificador de Stripe, no el número) y nadie la lee por la API.
 * signup_attribution (0069) va descrita: los parámetros utm/fbclid de la URL, la página y la fecha de la primera visita;
 * sin IP ni user agent, y la persona no la lee por la API (solo el staff para el embudo).
 * apple_tokens (0090) va descrita: la llave que permite desconectar Apple al borrar la cuenta. Es un secreto del servidor.
 */
export const EXPORT_SPECIAL = ["push_subscriptions", "native_push_tokens", "referral_signals", "payment_methods", "coach_quota_tickets", "card_fingerprints", "affiliates", "affiliate_payout_methods", "affiliate_referrals", "admin_events", "email_login_uses", "funnel_events", "charge_keys", "signup_attribution", "partner_trials", "apple_tokens"] as const;
