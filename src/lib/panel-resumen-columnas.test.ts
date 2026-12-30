// 30 dic 2026: el resumen falló en producción por pedir payment_events.created_at, que no existe. Aquí cada columna que se pide,
// se filtra o se ordena tiene que estar en las migraciones de su tabla.
import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";

const DIR = "supabase/migrations";
const SQL = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(`${DIR}/${f}`, "utf8")).join("\n").replace(/--.*$/gm, "");
const columns = (table: string) => {
  const out = new Set<string>();
  const create = new RegExp(`create table (?:if not exists )?(?:public\\.)?${table}\\s*\\(([\\s\\S]*?)\\n\\);`, "i").exec(SQL)?.[1] ?? "";
  for (const m of create.matchAll(/(?:^|,)\s*([a-z_0-9]+)\s+(?=[a-z])/gim)) out.add(m[1]);
  for (const a of SQL.matchAll(new RegExp(`alter table (?:if exists )?(?:public\\.)?${table}\\s([^;]*);`, "gi"))) for (const m of a[1].matchAll(/add column (?:if not exists )?([a-z_0-9]+)/gi)) out.add(m[1]);
  return out;
};

it("cada columna del resumen existe en su tabla", () => {
  const src = readFileSync("src/lib/panel-resumen-server.ts", "utf8");
  const used: [string, string][] = [];
  for (const m of src.matchAll(/from\("([a-z_]+)"\)\.select\("([^"]+)"\)([^\n]*)/g)) {
    for (const c of m[2].split(",")) used.push([m[1], c.split(":").at(-1)!]);
    for (const c of m[3].matchAll(/\.(?:eq|in|gte|not|order)\("([a-z_]+)"/g)) used.push([m[1], c[1]]);
  }
  for (const m of src.matchAll(/days\("([a-z_]+)"\)/g)) used.push([m[1], "user_id"], [m[1], "day"]);
  expect(used.length).toBeGreaterThan(25);
  expect(columns("payment_events").has("created_at")).toBe(false); // la comprobación distingue de verdad
  expect(used.filter(([t, c]) => !columns(t).has(c))).toEqual([]);
});
