// 0082 (pruebas de socios) sobre TODAS las migraciones en PGlite: una prueba por cuenta y una por tarjeta.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite({ extensions: { pgcrypto } });
const A = "18820000-0000-4000-8000-000000000001";
const B = "18820000-0000-4000-8000-000000000002";
const C = "18820000-0000-4000-8000-000000000003";
const ok = (sql: string, params: unknown[] = []) => db.query(sql, params);
const fails = async (sql: string, params: unknown[] = []) => { await expect(db.query(sql, params)).rejects.toThrow(); };
const ins = "insert into public.partner_trials (user_id, partner, setup_intent_id, card_fingerprint, trial_started_at, trial_ends_at) values ($1, $2, $3, $4, now(), now() + interval '7 days')";

beforeAll(async () => {
  await db.exec(readFileSync("supabase/tests/stub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  // Dos veces: la migración es idempotente.
  await db.exec(readFileSync("supabase/migrations/0082_socios.sql", "utf8"));
  for (const [u, e] of [[A, "a"], [B, "b"], [C, "c"]]) await db.query("insert into auth.users(id,email) values ($1,$2)", [u, `${e}@socio.test`]);
}, 120_000);
afterAll(() => db.close());

describe("0082_socios", () => {
  it("guarda la prueba de una cuenta", async () => {
    await ok(ins, [A, "h2u", "seti_a", "fp_1"]);
    const r = await db.query<{ n: number }>("select count(*)::int n from public.partner_trials");
    expect(r.rows[0].n).toBe(1);
  });
  it("una prueba por cuenta", async () => {
    await fails(ins, [A, "h2u", "seti_a2", "fp_2"]);
  });
  it("una prueba por tarjeta: la misma huella en otra cuenta no entra", async () => {
    await fails(ins, [B, "h2u", "seti_b", "fp_1"]);
    await ok(ins, [B, "h2u", "seti_b", "fp_3"]);
  });
  it("solo socios conocidos", async () => {
    await fails(ins, [C, "otro", "seti_c", "fp_9"]);
  });
  it("sin acceso desde el navegador (RLS sin políticas)", async () => {
    const r = await db.query<{ rls: boolean }>("select relrowsecurity rls from pg_class where relname = 'partner_trials'");
    expect(r.rows[0].rls).toBe(true);
    const p = await db.query<{ n: number }>("select count(*)::int n from pg_policies where tablename = 'partner_trials'");
    expect(p.rows[0].n).toBe(0);
  });
});
