// "¿Qué te faltó para empezar?": a quién le llega, una sola vez, y qué dice.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getsQuestion, type QuestionInput } from "./campana-pregunta";
import { preguntaSinPagar } from "./email/templates";

const NOW = new Date("2026-12-28T15:00:00.000Z"), OLD = "2026-12-10T12:00:00.000Z";
const base: QuestionInput = { createdAt: OLD, onboarded: true, staff: false, tester: false, comp: false, partner: false, paid: false, chargeInFlight: false, card: false, emailReminders: true, alreadySent: false };

describe("quién lo recibe", () => {
  it("quien armó su plan y no pagó", () => expect(getsQuestion(base, NOW)).toBe(true));
  it.each(["staff", "tester", "comp", "partner", "paid", "chargeInFlight", "card", "alreadySent"] as const)("fuera: %s", (k) => expect(getsQuestion({ ...base, [k]: true }, NOW)).toBe(false));
  it("fuera: sin plan armado, baja, antes del 1 dic o menos de 48 h", () => {
    expect(getsQuestion({ ...base, onboarded: false }, NOW)).toBe(false);
    expect(getsQuestion({ ...base, emailReminders: false }, NOW)).toBe(false);
    expect(getsQuestion({ ...base, createdAt: "2026-11-30T12:00:00.000Z" }, NOW)).toBe(false);
    expect(getsQuestion({ ...base, createdAt: "2026-12-27T12:00:00.000Z" }, NOW)).toBe(false);
  });
});

it("el correo: nombre, precio, garantía y sin nombre inventado", () => {
  const m = preguntaSinPagar({ name: "Ana <b> Mora", unsubscribe: "https://x.y/baja" });
  expect(m.subject).toBe("¿Qué te faltó para empezar?");
  for (const x of ["Hola, Ana:", "$4.99 (USD)", "$9.99 al mes", "primeros 7 días", "hola@bananaburn.app", "https://x.y/baja"]) expect(m.text).toContain(x);
  expect(m.html).toContain("/bienvenida?e=pregunta_sin_pagar");
  expect(preguntaSinPagar({ name: "", unsubscribe: "u" }).text.startsWith("Hola:")).toBe(true);
  expect(preguntaSinPagar({ name: "Ana", unsubscribe: "u", locale: "en-US" }).text).not.toMatch(/Hola|plan sigue|Respóndeme/);
});

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {}; let result: Row = { ok: true }; let broken = "";
const sent: { to: string; o: Row }[] = [];
function query(name: string) {
  const f: ((r: Row) => boolean)[] = []; let del = false, up: Row | null = null;
  const q: Row = {
    select: () => q, order: () => q, range: () => q,
    in: (c: string, v: unknown[]) => { f.push((r) => v.includes(r[c])); return q; },
    eq: (c: string, v: unknown) => { f.push((r) => r[c] === v); return q; },
    gte: (c: string, v: string) => { f.push((r) => String(r[c]) >= v); return q; },
    delete: () => { del = true; return q; }, upsert: (r: Row) => { up = r; return q; },
    then: (ok: (v: unknown) => unknown) => {
      if (name === broken) return Promise.resolve(ok({ data: null, error: { code: "42P01" } }));
      const rows = (tables[name] ??= []);
      if (up) { const dup = rows.some((r) => r.user_id === up!.user_id && r.kind === up!.kind); if (!dup) rows.push(up); return Promise.resolve(ok({ data: dup ? [] : [{ id: 1 }], error: null })); }
      if (del) { tables[name] = rows.filter((r) => !f.every((x) => x(r))); return Promise.resolve(ok({ error: null })); }
      return Promise.resolve(ok({ data: rows.filter((r) => f.every((x) => x(r))), error: null }));
    },
  };
  return q;
}
const db = { from: query, auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@correo.com` } } }) } } } as never;
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ STAFF: ["coach", "support", "admin", "superadmin"] }));
vi.mock("@/lib/email/send", () => ({ unsubscribeUrl: () => "https://bananaburn.app/baja", sendEmail: async (to: string, _m: unknown, o: Row) => { sent.push({ to, o }); return result; } }));
const { sendQuestionBatch, loadQuestionAudience } = await import("./campana-pregunta-server");

beforeEach(() => {
  sent.length = 0; result = { ok: true }; broken = "";
  const u = (id: string) => ({ id, created_at: OLD, role: "free", plan: "free", full_name: "Ana", onboarded: true });
  tables = { profiles: [u("u1"), u("pago"), u("h2u"), u("tarjeta")], subscriptions: [{ user_id: "pago", status: "canceled" }, { user_id: "u1", status: "incomplete" }], partner_trials: [{ user_id: "h2u" }], payment_methods: [{ user_id: "tarjeta", status: "active" }] };
});

describe("envío", () => {
  it("una vez por cuenta, con respuesta a hola@", async () => {
    expect(await sendQuestionBatch(db, NOW)).toEqual({ emailed: 1, failed: 0, skipped: 0, left: 0 });
    expect(sent[0]).toMatchObject({ to: "u1@correo.com", o: { replyTo: "hola@bananaburn.app", idempotencyKey: "pregunta_sin_pagar/u1" } });
    expect((await sendQuestionBatch(db, NOW)).emailed).toBe(0);
    expect(sent).toHaveLength(1);
  });
  it("si el envío falla, queda para la próxima tanda; si rebotó, no", async () => {
    result = { ok: false };
    expect((await sendQuestionBatch(db, NOW)).failed).toBe(1);
    expect((await loadQuestionAudience(db, NOW)).targets).toHaveLength(1);
    result = { ok: false, skipped: true };
    expect((await sendQuestionBatch(db, NOW)).skipped).toBe(1);
    expect((await loadQuestionAudience(db, NOW)).targets).toHaveLength(0);
  });
  it("si no puede leer quién pagó, no envía", async () => {
    broken = "subscriptions";
    await expect(sendQuestionBatch(db, NOW)).rejects.toThrow();
    expect(sent).toHaveLength(0);
  });
});
