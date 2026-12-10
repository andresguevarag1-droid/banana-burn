// 0081 (Stripe) sobre TODAS las migraciones en PGlite: 'stripe' entra donde ya entraban 'onvo' y 'tilopay', y nada más cambia.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite({ extensions: { pgcrypto } });
const U = "17810000-0000-4000-8000-000000000001";
const ok = (sql: string, params: unknown[] = []) => db.query(sql, params);
const fails = async (sql: string, params: unknown[] = []) => { await expect(db.query(sql, params)).rejects.toThrow(); };

beforeAll(async () => {
  await db.exec(readFileSync("supabase/tests/stub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  // Dos veces: la migración es idempotente.
  await db.exec(readFileSync("supabase/migrations/0081_stripe.sql", "utf8"));
  await db.query("insert into auth.users(id,email) values ($1,'stripe@prueba.test')", [U]);
}, 120_000);
afterAll(() => db.close());

describe("0081_stripe", () => {
  it("guarda tarjeta y suscripción de Stripe", async () => {
    await ok("insert into public.payment_methods (user_id, provider, provider_customer_id, provider_payment_method_id, brand, last4) values ($1,'stripe','cus_1','pm_1','visa','4242')", [U]);
    await ok("insert into public.subscriptions (user_id, provider, provider_customer_id, provider_subscription_id, status, plan, billing) values ($1,'stripe','cus_1','str:bbs-1','incomplete','entreno','mes')", [U]);
    const r = await db.query<{ n: number }>("select count(*)::int n from public.subscriptions where provider = 'stripe'");
    expect(r.rows[0].n).toBe(1);
  });
  it("llave única de cobro, consentimiento y garantía aceptan stripe", async () => {
    await ok("insert into public.charge_keys (user_id, periodo, procesador, origen, referencia, estado) values ($1,'2027-01-04T15:00:00.000Z','stripe','renovacion','bbr-1','reservado')", [U]);
    await fails("insert into public.charge_keys (user_id, periodo, procesador, origen, referencia, estado) values ($1,'2027-01-04T15:00:00.000Z','stripe','renovacion','bbr-2','reservado')", [U]);
    const consent = await db.query<{ def: string }>("select pg_get_constraintdef(oid) def from pg_constraint where conname = 'billing_consents_processor_ok'");
    expect(consent.rows[0].def).toContain("stripe");
    const refund = await db.query<{ def: string }>("select pg_get_constraintdef(oid) def from pg_constraint where conname = 'refund_requests_provider_ok'");
    expect(refund.rows[0].def).toContain("stripe");
  });
  it("sigue rechazando un procesador desconocido", async () => {
    await fails("insert into public.payment_methods (user_id, provider, provider_customer_id, provider_payment_method_id) values ($1,'paypal','x','y') on conflict (user_id) do update set provider = excluded.provider", [U]);
    await fails("insert into public.subscriptions (user_id, provider, status) values ($1,'paypal','incomplete')", [U]);
  });
  it("no deja checks viejos limitados a onvo/tilopay", async () => {
    const r = await db.query<{ def: string }>(`select pg_get_constraintdef(con.oid) def from pg_constraint con join pg_class rel on rel.oid = con.conrelid
      where rel.relname in ('payment_methods','subscriptions','card_fingerprints','affiliate_commissions','charge_keys','refund_requests','billing_documents','billing_consents')
        and con.contype = 'c' and pg_get_constraintdef(con.oid) ~ '''tilopay'''`);
    for (const row of r.rows) expect(row.def).toContain("stripe");
  });
});
