import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";

// Quien entra con Apple (sobre todo con "Ocultar mi correo") y ya tenía cuenta con otro correo queda con dos cuentas: la nueva,
// vacía, y la que tiene su plan. Aquí NO se mueve ningún plan ni cobro: la persona entra a su cuenta de siempre con un código
// a su correo, y Apple pasa a esa cuenta. Para eso hay que borrar la cuenta nueva, y solo si nunca tuvo nada de dinero.
//
// La prueba de que la cuenta nueva es suya va en una cookie httpOnly firmada que se pone ANTES de cambiar de sesión.

export const JOIN_COOKIE = "bb_unir";
export const JOIN_TTL_S = 30 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Con su propio prefijo: ninguna otra firma del sitio sirve aquí, ni esta en otro lado. */
const mac = (payload: string, secret: string) => createHmac("sha256", secret).update(`unir-cuenta:v1:${payload}`).digest();
export const joinSecret = () => process.env.SUPABASE_SERVICE_ROLE_KEY || null;

export function signJoin(userId: string, secret: string, now = Date.now()): string {
  const payload = `${userId}.${Math.floor(now / 1000)}`;
  return `${payload}.${mac(payload, secret).toString("base64url")}`;
}

export function verifyJoin(token: string | null | undefined, secret: string | null, now = Date.now()): string | null {
  const [id, t, sig, extra] = (token ?? "").split(".");
  if (!secret || !sig || extra !== undefined || !UUID.test(id) || !/^\d{10}$/.test(t)) return null;
  const want = mac(`${id}.${t}`, secret), got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const age = now / 1000 - Number(t);
  return age >= -60 && age <= JOIN_TTL_S ? id : null;
}

/** El identificador de Apple si la cuenta SOLO entra con Apple; null si tiene contraseña, código o Google. */
export function appleOnlySub(u: Pick<User, "identities"> | null | undefined): string | null {
  const ids = u?.identities ?? [];
  if (!ids.length || ids.some((i) => i.provider !== "apple")) return null;
  const sub = ids[0].identity_data?.sub;
  return typeof sub === "string" && sub ? sub : null;
}

/** Correo de "Ocultar mi correo". */
export const isAppleRelay = (email: string | null | undefined) => /@privaterelay\.appleid\.com$/i.test(email ?? "");

/** Todo lo que tenga que ver con dinero, regalos o ventas. Una sola fila basta para no tocar la cuenta. */
export const MONEY_TABLES = ["subscriptions", "payment_methods", "trial_charges", "payment_events", "challenge_purchases", "challenge_entitlements", "comp_grants", "season_redemptions", "partner_trials", "affiliates", "sport_modes", "refund_requests", "charge_keys"] as const;

/** ¿Se puede borrar esta cuenta al unirla? Cliente normal, sin plan y sin una sola fila de MONEY_TABLES. Ante la duda, no. */
export async function safeToRemove(admin: SupabaseClient, userId: string): Promise<boolean> {
  const prof = await admin.from("profiles").select("role,plan,blocked_at").eq("id", userId).maybeSingle();
  const p = prof.data as { role?: string; plan?: string; blocked_at?: string | null } | null;
  if (prof.error || !p || p.role !== "free" || (p.plan ?? "free") !== "free" || p.blocked_at) return false;
  const rows = await Promise.all(MONEY_TABLES.map((t) => admin.from(t).select("user_id").eq("user_id", userId).limit(1)));
  return rows.every((r) => !r.error && r.data?.length === 0);
}
