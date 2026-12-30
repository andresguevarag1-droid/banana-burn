import { describe, expect, it } from "vitest";
import { panelResumen, type PanelRows } from "./panel-resumen";

const NOW = new Date("2027-01-02T18:00:00Z"); // 2 ene, mediodía en Costa Rica
const p = (id: string, created_at: string, role = "free") => ({ id, created_at, role, plan: "entreno" });
const base: PanelRows = {
  profiles: [
    p("cliente", "2026-12-11T18:00:00Z"), p("prueba1", "2026-12-30T18:00:00Z"), p("prueba2", "2026-12-31T18:00:00Z"), p("cancelo", "2026-12-31T18:00:00Z"),
    p("ayer", "2027-01-01T18:00:00Z"), p("jefe", "2026-10-01T18:00:00Z", "superadmin"), p("tester", "2026-12-30T18:00:00Z"), p("testerPaga", "2026-12-18T18:00:00Z"),
  ],
  testers: ["tester", "testerPaga"],
  subs: [
    { user_id: "cliente", status: "active", plan: "entreno", billing: "mes", current_period_end: "2027-01-11T18:00:00Z", created_at: "2026-12-11T18:00:00Z" },
    { user_id: "testerPaga", status: "active", plan: "entreno", billing: "mes", current_period_end: "2027-01-18T18:00:00Z", created_at: "2026-12-18T18:00:00Z" },
    { user_id: "jefe", status: "active", plan: "completo", billing: "mes", current_period_end: "2027-01-18T18:00:00Z", created_at: "2026-12-18T18:00:00Z" },
    { user_id: "prueba1", status: "trialing", plan: "entreno", billing: "mes", current_period_end: "2027-01-06T18:00:00Z", created_at: "2026-12-30T18:00:00Z" },
    { user_id: "prueba2", status: "trialing", plan: "completo", billing: "mes", current_period_end: "2027-01-07T03:00:00Z", created_at: "2026-12-31T18:00:00Z" },
    { user_id: "cancelo", status: "trialing", plan: "entreno", billing: "mes", current_period_end: "2027-01-07T18:00:00Z", created_at: "2026-12-31T18:00:00Z", cancel_at_period_end: true },
  ],
  workouts: [{ user_id: "prueba1", day: "2026-12-31" }, { user_id: "cliente", day: "2026-12-20" }, { user_id: "jefe", day: "2027-01-02" }],
  meals: [{ user_id: "prueba1", day: "2027-01-02" }, { user_id: "tester", day: "2027-01-02" }],
  other: [],
  payments: [
    { user_id: "cliente", amount_minor: 499, created_at: "2026-12-11T18:00:00Z" }, { user_id: "testerPaga", amount_minor: 499, created_at: "2027-01-01T03:00:00Z" },
    { user_id: "jefe", amount_minor: 1499, created_at: "2026-12-18T18:00:00Z" }, { user_id: null, amount_minor: 499, created_at: "2026-12-18T18:00:00Z" },
  ],
};

describe("resumen del negocio para el dashboard", () => {
  const r = panelResumen(base, NOW);
  it("cuenta clientes sin el equipo, e incluye al tester que paga", () => { expect(r.clientes).toBe(2); expect(r.mrr).toBeCloseTo(19.98); });
  it("separa las pruebas vivas de las canceladas y dice quién las usa", () => {
    expect([r.prueba, r.prueba_cancelada, r.prueba_entreno, r.prueba_comida, r.prueba_sin_uso]).toEqual([2, 1, 1, 1, 1]);
  });
  it("agrupa los cobros por día de Costa Rica", () => expect(r.cobros).toEqual([["2027-01-06", 2]]));
  it("dice cuánto lleva sin entrar cada cliente que renueva", () => expect(r.renuevan).toEqual([["2027-01-11", 13], ["2027-01-18", null]]));
  it("no cuenta el uso del equipo ni de los testers", () => { expect([r.activos_hoy, r.activos_7d, r.entrenos_7d, r.comidas_7d]).toEqual([1, 1, 1, 1]); });
  it("el regreso del día siguiente solo mira días ya terminados", () => {
    // prueba1 volvió; prueba2 y cancelo no; "ayer" sigue a tiempo; testerPaga queda fuera de los 14 días.
    expect([r.d1_base, r.d1_volvieron]).toEqual([3, 1]);
  });
  it("suma los cobros por mes de Costa Rica, sin el equipo", () => expect(r.pagos).toEqual([["2026-12", 2, 9.98]]));
  it("solo lleva totales y fechas: ningún id ni correo", () => {
    const values = JSON.stringify(Object.values(r));
    for (const x of base.profiles) expect(values).not.toContain(x.id);
  });
  it("vacío no falla", () => expect(panelResumen({ profiles: [], testers: [], subs: [], workouts: [], meals: [], other: [], payments: [] }, NOW).d1_pct).toBe(0));
});
