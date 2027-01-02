import { describe, expect, it } from "vitest";
import { afterAdvance, monIdx, smartWeek } from "./smart-week";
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
    expect(w.sched[0]).toBe("pullA"); // quedaban 3 pendientes y el sábado no entrenó: hoy le toca una
    expect(w.kind[0]).toBe("entreno");
    expect(w.advance).toBeNull();
  });

  // 2 ene 2027: la pantalla de Andrés. Sábado, 3 días por semana y nada entrenado: salían 7 descansos.
  it("nunca deja la semana vacía: sin entrenar nada, hoy siempre toca algo, sea el día que sea y los días que sean", () => {
    for (const n of [3, 4, 5, 6]) for (let dow = 0; dow <= 6; dow++) {
      const w = smartWeek(scheduleFor(n), dow, []), left = [1, 2, 3, 4, 5, 6, 0].slice(monIdx(dow));
      expect(left.some((d) => w.kind[d] === "entreno"), `${n} días, dow ${dow}`).toBe(true);
    }
    expect(smartWeek(scheduleFor(3), 6, []).sched[6]).toBe("fullA");
    expect(smartWeek(scheduleFor(3), 6, []).sched[0]).toBeNull(); // con un día de descanso en medio
  });
  it("el día extra no va pegado a otro entreno", () => {
    const w = smartWeek(scheduleFor(3), 5, []);
    expect([5, 6, 0].map((d) => w.sched[d])).toEqual(["fullA", null, "fullB"]);
    expect(smartWeek(scheduleFor(3), 0, [{ dow: 6, tpl: "fullA" }]).kind[0]).toBe("descanso");
  });
});
