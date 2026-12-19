import { describe, expect, it } from "vitest";
import { addMonth, isModeSlug, modeConsentText, modeFirstOrder, modeLive, modeOrder, modeSeason, modeSlug, modeWeek, MODE_PRICE_LABEL } from "./modo-deporte";

describe("Modo deporte (19 dic 2026)", () => {
  it("cuesta US$2.99 al mes", () => {
    expect(MODE_PRICE_LABEL).toBe("US$2.99");
  });

  it("usa el contenido de la Temporada 2", () => {
    expect(modeSlug("running")).toBe("temporada-running-2");
    expect(isModeSlug("temporada-quema-2")).toBe(true);
    expect(isModeSlug("temporada-running-1")).toBe(false);
    expect(isModeSlug(null)).toBe(false);
  });

  it("está vivo si es regalo, si el mes pagado no vence o si un cobro se está reintentando", () => {
    const now = Date.parse("2026-12-20T12:00:00Z");
    expect(modeLive({ status: "activo", source: "regalo", periodEnd: null }, now)).toBe(true);
    expect(modeLive({ status: "activo", source: "stripe", periodEnd: "2027-01-19T12:00:00Z" }, now)).toBe(true);
    expect(modeLive({ status: "activo", source: "stripe", periodEnd: "2026-12-19T12:00:00Z" }, now)).toBe(false);
    expect(modeLive({ status: "past_due", source: "stripe", periodEnd: "2026-12-19T12:00:00Z" }, now)).toBe(true);
    expect(modeLive({ status: "cancelado", source: "regalo", periodEnd: null }, now)).toBe(false);
    expect(modeLive(null, now)).toBe(false);
  });

  it("no tiene fechas oficiales: el ciclo empieza el día que empezó la persona", () => {
    const s = modeSeason("raquetas", "2026-12-19");
    expect(s.startsOn).toBe("2026-12-19");
    expect(s.title).toBe("Modo Raquetas");
    expect(modeSeason("raquetas", "2027-02-13", 2).title).toBe("Modo Raquetas: ciclo 2");
  });

  it("cuenta 8 semanas y avisa cuando terminó", () => {
    expect(modeWeek("2026-12-19", "2026-12-19")).toEqual({ week: 1, ended: false });
    expect(modeWeek("2026-12-19", "2027-02-12")).toEqual({ week: 8, ended: false });
    expect(modeWeek("2026-12-19", "2027-02-13")).toEqual({ week: 9, ended: true });
  });

  it("renueva el mismo día del mes, o el último día si no existe", () => {
    expect(addMonth("2026-12-19T15:00:00.000Z")).toBe("2027-01-19T15:00:00.000Z");
    expect(addMonth("2027-01-31T10:00:00.000Z")).toBe("2027-02-28T10:00:00.000Z");
  });

  it("las órdenes de cobro son estables (Stripe no cobra dos veces la misma)", () => {
    expect(modeOrder(7, "2027-01-19T15:00:00Z", 1)).toBe("bbm-7-20270119-1");
    expect(modeFirstOrder("ab-12_cd", "2026-12-19")).toBe("bbm-ab12cd-20261219-0");
  });

  it("la autorización dice el monto, que es mensual y cómo cancelar", () => {
    const t = modeConsentText("Running", MODE_PRICE_LABEL);
    expect(t).toContain("US$2.99");
    expect(t).toContain("cada mes");
    expect(t).toContain("hasta que lo canceles");
    expect(t).not.toContain("USD USD");
  });
});
