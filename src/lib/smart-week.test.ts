import { describe, expect, it } from "vitest";
import { afterAdvance, smartWeek } from "./smart-week";
import { scheduleFor } from "@/lib/engine";

// 4 días: lunes pushA, martes pullA, jueves pushB, viernes pullB. Miércoles, sábado y domingo descanso.
const four = scheduleFor(4);

describe("semana inteligente", () => {
  it("sin cambios, cada día toca lo del calendario", () => {
    const w = smartWeek(four, 1, []);
    expect(w.sched).toEqual(four);
    expect(w.kind[1]).toBe("entreno");
    expect(w.catchUp).toBe(false);
    expect(w.done).toBe(0);
    expect(w.total).toBe(4);
  });

  it("si faltó el lunes, el martes le toca la sesión del lunes y nada se pierde hasta el fin de semana", () => {
    const w = smartWeek(four, 2, []);
    expect(w.sched[1]).toBeNull();
    expect(w.kind[1]).toBe("descanso");
    expect(w.sched[2]).toBe("pushA");
    expect(w.catchUp).toBe(true);
    expect(w.sched[4]).toBe("pullA");
    expect(w.sched[5]).toBe("pushB");
  });

  it("en un día de descanso ofrece adelantar la siguiente sesión y dice qué día queda libre", () => {
    const w = smartWeek(four, 3, [{ dow: 1, tpl: "pushA" }, { dow: 2, tpl: "pullA" }]);
    expect(w.kind[3]).toBe("descanso");
    expect(w.advance).toEqual({ tpl: "pushB", freedDow: 5 });
    const after = afterAdvance(four, 3, [{ dow: 1, tpl: "pushA" }, { dow: 2, tpl: "pullA" }])!;
    expect(after.sched[3]).toBe("pushB");
    expect(after.kind[3]).toBe("hecho");
    expect(after.sched[4]).toBe("pullB");
    expect(after.kind[5]).toBe("ganado");
  });

  it("después de adelantar, el día libre aparece como descanso ganado", () => {
    const w = smartWeek(four, 4, [{ dow: 1, tpl: "pushA" }, { dow: 2, tpl: "pullA" }, { dow: 3, tpl: "pushB" }]);
    expect(w.sched[3]).toBe("pushB");
    expect(w.sched[4]).toBe("pullB");
    expect(w.kind[5]).toBe("ganado");
  });

  it("con la semana cumplida no ofrece adelantar y los días que quedan son descanso ganado", () => {
    const done = [{ dow: 1, tpl: "pushA" }, { dow: 2, tpl: "pullA" }, { dow: 3, tpl: "pushB" }, { dow: 4, tpl: "pullB" }];
    const w = smartWeek(four, 5, done);
    expect(w.kind[5]).toBe("ganado");
    expect(w.advance).toBeNull();
    expect(w.done).toBe(4);
  });

  it("ignora entrenos que no son del calendario (exprés, programas)", () => {
    const w = smartWeek(four, 2, [{ dow: 1, tpl: "expres20" }]);
    expect(w.sched[2]).toBe("pushA");
    expect(w.done).toBe(0);
  });

  it("el domingo cierra la semana", () => {
    const w = smartWeek(four, 0, [{ dow: 1, tpl: "pushA" }]);
    expect(w.kind[0]).toBe("descanso");
    expect(w.advance).toEqual({ tpl: "pullA", freedDow: null });
  });
});
