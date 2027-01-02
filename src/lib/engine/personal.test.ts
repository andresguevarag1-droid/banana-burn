import { describe, expect, it } from "vitest";
import { EX, KCAL_FLOOR, activityFor, estimateMinutes, goalEta, planWeek, scheduleFor, targets, type Equipment, type Level, type Mode } from ".";

const EQ: Equipment[] = ["gym", "mixto", "casa", "ninguno"], LV: Level[] = ["principiante", "intermedio", "avanzado"], GOALS: Mode[] = ["acelerada", "recomp", "fuerza"];
const AGES = [20, 35, 52, 67], BMIS = [22, 33], MINS = [15, 20, 30, 45, 60, undefined], DAYS = [3, 4, 5, 6];
const GYM_ONLY = new Set(["squat", "frontsquat", "bench", "closebench", "ohp", "deadlift", "rdl", "row", "lat", "pullup", "chinup", "dips", "dipsw", "facepull", "facepullp", "lateralc"]);
const NEEDS = new Set(["goblet", "floorpress", "dbpress", "dbrow", "dbrdl", "incline", "hammer", "curl", "curlp", "lateral", "laterall", "reardelt", "carry", "suitcase", "carryp", "bandpull"]);
const week = (days: number, o: Parameters<typeof planWeek>[2], w = 0) => planWeek(w, scheduleFor(days), o).filter((d) => d.tpl);
const ids = (days: number, o: Parameters<typeof planWeek>[2]) => [0, 1, 2].flatMap((w) => week(days, o, w).flatMap((d) => d.exercises.map((e) => e.id as string)));

describe("plan según la persona", () => {
  it("todas las combinaciones dan sesiones completas, que caben en su tiempo y con lo que tiene a mano", () => {
    let n = 0;
    const bad: string[] = [];
    for (const equipment of EQ) for (const level of LV) for (const goal of GOALS) for (const age of AGES) for (const bmi of BMIS) for (const minutes of MINS) for (const days of DAYS) {
      const w = week(days, { equipment, level, goal, age, bmi, minutes });
      expect(w).toHaveLength(days);
      for (const d of w) {
        n++;
        // Se juntan las fallas y se revisan una vez: un expect por ejercicio hacía la prueba lenta en GitHub.
        const fail = (why: string) => bad.push(`${why}: ${equipment} ${level} ${goal} ${age} ${bmi} ${minutes} ${days} ${d.tpl}`);
        if (d.exercises.length < (minutes && minutes <= 20 ? 2 : 3)) fail("pocos ejercicios");
        if (new Set(d.exercises.map((e) => e.id)).size !== d.exercises.length) fail("ejercicio repetido");
        if (minutes && minutes >= 20 && estimateMinutes(d.exercises) > minutes) fail("no cabe en su tiempo");
        for (const e of d.exercises) {
          if (!EX[e.id]) fail(`no existe ${e.id}`);
          if (e.cfg.lo > e.cfg.hi) fail(`repeticiones al revés ${e.id}`);
          if ((equipment === "casa" || equipment === "ninguno") && GYM_ONLY.has(e.id)) fail(`pide gym ${e.id}`);
          if (equipment === "ninguno" && NEEDS.has(e.id)) fail(`pide equipo ${e.id}`);
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect(n).toBeGreaterThan(10000);
  }, 30_000);
  it("con 3 días cada sesión trabaja piernas, empuje y espalda", () => {
    const legs = ["Piernas", "Femorales", "Glúteos"], push = ["Pecho", "Hombros", "Tríceps"];
    for (const equipment of EQ) for (const d of week(3, { equipment, minutes: 30 })) {
      const m = d.exercises.map((e) => e.muscle);
      expect(m.some((x) => legs.includes(x)), d.name).toBe(true); expect(m.some((x) => push.includes(x)), d.name).toBe(true); expect(m, d.name).toContain("Espalda");
    }
  });
  it("la edad cambia los ejercicios: desde 50 sin peso muerto pesado, desde 60 sin barra en sentadilla ni press", () => {
    expect(ids(4, { equipment: "gym", age: 35 })).toContain("deadlift");
    expect(ids(4, { equipment: "gym", age: 52 })).not.toContain("deadlift");
    const old = ids(6, { equipment: "gym", age: 67, level: "avanzado" });
    for (const x of ["squat", "bench", "ohp", "deadlift", "pullup", "dips", "dipsw"]) expect(old).not.toContain(x);
    for (const d of week(4, { equipment: "gym", age: 67, goal: "fuerza" })) for (const e of d.exercises) if (!e.cfg.unit) expect(e.cfg.lo).toBeGreaterThanOrEqual(8);
  });
  it("con más peso corporal, nada de colgarse, fondos ni apoyos inestables", () => {
    for (const equipment of EQ) for (const x of ["pullup", "chinup", "dips", "dipsw", "kneeraise", "legraise", "twistraise", "bulgarian", "pikepush", "pushupe"]) expect(ids(6, { equipment, bmi: 34 }), `${equipment} ${x}`).not.toContain(x);
  });
  it("la meta cambia el entreno: fuerza, menos repeticiones; bajar grasa, más en lo accesorio y una caminata si cabe", () => {
    const day = (goal: Mode, minutes?: number) => week(4, { equipment: "gym", goal, age: 30, minutes })[0];
    expect(day("fuerza").exercises[0].cfg).toMatchObject({ lo: 4, hi: 6 });
    expect(day("acelerada").exercises[2].cfg.hi).toBeGreaterThanOrEqual(15);
    expect(day("acelerada").cardio).toContain("caminata"); expect(day("fuerza").cardio).toBeUndefined();
    expect(day("acelerada", 30).cardio).toBeUndefined();
    expect(day("acelerada", 60).mins).toBeLessThanOrEqual(60);
  });
});

describe("calorías según la persona", () => {
  it("nunca baja del piso ni de lo que gasta en reposo, ni pide más de 1 % del peso por semana", () => {
    for (const sex of ["m", "f"] as const) for (const kg of [45, 55, 70, 95, 130, 180]) for (const heightCm of [150, 165, 185]) for (const age of AGES) for (const days of DAYS) for (const mode of GOALS) for (const needPerWeek of [0, 0.3, 0.8, 3]) {
      const t = targets({ kg, heightCm, age, sex, mode, days, needPerWeek });
      expect(t.kcal).toBeGreaterThanOrEqual(KCAL_FLOOR[sex]); expect(t.kcal).toBeGreaterThanOrEqual(t.bmr);
      expect(t.kgPerWeek).toBeGreaterThanOrEqual(-(kg * 0.01) - 0.03);
      expect(t.carbs).toBeGreaterThanOrEqual(0); expect(t.protein).toBeLessThanOrEqual(2.2 * kg + 3);
      expect(Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - t.kcal)).toBeLessThan(12);
    }
  }, 30_000);
  it("los casos que fallaban: mujer de 60 años y 55 kg, y hombre de 120 kg", () => {
    expect(targets({ kg: 55, heightCm: 155, age: 60, sex: "f", mode: "acelerada", days: 3 }).kcal).toBe(1300); // antes 1150
    const big = targets({ kg: 120, heightCm: 170, age: 40, sex: "m", mode: "acelerada", days: 3, needPerWeek: 0.9 });
    expect(big.protein).toBeLessThan(200); expect(big.protein).toBeGreaterThan(150); // antes 240
  });
  it("menos días de entreno, menos gasto; una meta con más prisa, más déficit", () => {
    expect(activityFor(3)).toBeLessThan(activityFor(6));
    const k = (days: number, needPerWeek: number) => targets({ kg: 85, heightCm: 175, age: 30, mode: "acelerada", days, needPerWeek }).kcal;
    expect(k(3, 0.5)).toBeLessThan(k(6, 0.5)); expect(k(5, 0.6)).toBeLessThan(k(5, 0.3)); expect(k(5, 3)).toBe(k(5, 9));
  });
  it("fecha estimada: sale del ritmo de su plan, y no se inventa si no hay nada que recorrer", () => {
    const d = new Date("2027-01-02T12:00:00Z");
    expect(goalEta(5, -0.5, d)).toBe("2027-03-13"); expect(goalEta(0, -0.5, d)).toBeNull(); expect(goalEta(5, 0, d)).toBeNull();
  });
});
