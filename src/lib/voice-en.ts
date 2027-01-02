// El registro de voz.ts en inglés: las indicaciones de cada serie del entreno (motor, tempo, reserva y modo del día).
// Mismos números que en español; los pesos ya llegan escritos en la unidad de la persona ("45 lb").
import { parseTempo, t, type RxType, type Voice } from "./voice";

const plural = (k: number, one: string, many: string) => (k === 1 ? one : many);
const word = (v: Voice, unit: string | undefined, k: number) => (unit === "s" ? plural(k, "second", "seconds") : unit === "m" ? plural(k, "meter", "meters") : v === "basico" ? plural(k, "rep", "reps") : "reps");
const rest = (sec: number) => (sec < 60 ? `${sec} s` : `${Number((sec / 60).toFixed(1))} min`);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function tempoTextEn(v: Voice, tempo = "3-1-1") {
  const p = parseTempo(tempo);
  if (!p) return `tempo ${tempo}`;
  const fast = p.up == null || p.up <= 1;
  return t(v, {
    basico: `lower slowly counting to ${p.down}, ${p.pause ? `hold for ${p.pause}` : "don't pause at the bottom"} and ${fast ? "push up with force" : `come up counting to ${p.up}`}`,
    intermedio: `tempo ${tempo}: lower in ${p.down} s, ${p.pause ? `pause ${p.pause}` : "no pause"}, ${fast ? "push up with force" : `come up in ${p.up}`}`,
    tecnico: `tempo ${tempo}`,
  });
}

export function strengthCueEn(v: Voice, o: { tempo?: string; rest?: number; unit?: string } = {}) {
  if (o.unit) return t(v, {
    basico: `Keep clean form from start to finish${o.rest ? `. Then rest ${rest(o.rest)}` : ""}.`,
    intermedio: `Clean form${o.rest ? `, rest ${rest(o.rest)}` : ""}.`,
    tecnico: `Strict form${o.rest ? `, rest ${rest(o.rest)}` : ""}.`,
  });
  const tempo = cap(tempoTextEn(v, o.tempo));
  return t(v, {
    basico: `${tempo}. Stop when you could still do 1 or 2 more${o.rest ? `. Then rest ${rest(o.rest)}` : ""}.`,
    intermedio: `${tempo}. RIR 1-2: you have 1 to 2 reps left in reserve${o.rest ? `, rest ${rest(o.rest)}` : ""}.`,
    tecnico: `${tempo}, RIR 1-2${o.rest ? `, rest ${rest(o.rest)}` : ""}.`,
  });
}

/** `weight`: la carga de hoy ya escrita con su unidad, o null si el ejercicio va sin peso. */
export function rxNoteEn(v: Voice, rx: { type: RxType; reps: number[] }, cfg: { lo: number; hi: number; rest: number; unit?: string; perSide?: boolean }, o: { weighted: boolean; weight: string | null }): string {
  const { lo, hi } = cfg;
  const side = cfg.perSide ? " per side" : "";
  const r = rx.reps[0] ?? lo;
  if (cfg.unit === "s" && cfg.rest <= 30) return t(v, {
    basico: `Work for ${hi} seconds${side} and rest for ${cfg.rest}. Go at your own pace; if your form breaks down, slow down.`,
    intermedio: `Intervals: ${hi} s of work${side} and ${cfg.rest} s of rest. Steady pace and clean form; if your form breaks down, slow down.`,
    tecnico: `Intervals ${hi}:${cfg.rest} s (work:rest)${side ? ", per side" : ""}. If your form degrades, lower the cadence.`,
  });
  switch (rx.type) {
    case "cal": {
      if (o.weighted) return t(v, {
        basico: `First day with this exercise: pick a weight you can lift for ${lo} to ${hi} reps with 2 more still in you. Log what you did and I'll adjust the rest.`,
        intermedio: `Calibration: pick a weight that gets you to ${lo}-${hi} reps at RIR 2 (2 reps left in reserve).`,
        tecnico: `Calibration: load for ${lo}-${hi} reps at RIR 2. This session sets your starting point for double progression.`,
      });
      const u = word(v, cfg.unit, hi);
      return t(v, {
        basico: `First day with this exercise: do ${lo} to ${hi} ${u} with good form and keep 1 or 2 in the tank. Log what you did in every set.`,
        intermedio: `Calibration: do ${lo}-${hi} clean ${u} at RIR 1-2 (1 or 2 left in reserve). Log what you did in every set.`,
        tecnico: `Calibration: ${lo}-${hi} ${u} at RIR 1-2. Log every set.`,
      });
    }
    case "up":
      if (!o.weighted || o.weight == null) return t(v, {
        basico: `You've got this exercise down: today aim for ${r} reps in every set.`,
        intermedio: `You mastered the range: aim for ${r} reps today.`,
        tecnico: `Range mastered: target ${r} reps per set.`,
      });
      return t(v, {
        basico: `Last time you reached ${hi} reps: today go up to ${o.weight} and back to ${lo}. That's how you build strength.`,
        intermedio: `You reached ${hi} reps: go up to ${o.weight} and back to ${lo}.`,
        tecnico: `Top of the range (${hi}) reached: load ${o.weight} and back to ${lo} reps (double progression).`,
      });
    case "reset": {
      const to = o.weight ?? "a lighter load";
      return t(v, {
        basico: `The last two times were really hard: drop to ${to} (10% less) and build back up from there. It's part of the plan.`,
        intermedio: `Two sessions under ${lo} reps: reset to ${to} (−10%).`,
        tecnico: `2 sessions under the bottom of the range (${lo}): reset to ${to} (−10%).`,
      });
    }
    case "hold":
      return t(v, {
        basico: "Last time you finished with nothing left: today repeat the same weight and the same reps, but cleaner.",
        intermedio: "Last time you hit your limit (RIR 0): same weight and same reps, with cleaner form.",
        tecnico: "RIR 0 in every working set: keep load and reps to consolidate.",
      });
    case "deload":
      return t(v, {
        basico: "Easy week: less weight, one set fewer and keep 3 reps in the tank. Your body recovers and comes back stronger.",
        intermedio: "Deload week: −10% load, one set fewer and RIR 3 (3 reps left).",
        tecnico: "Deload: −10% load, −1 set, RIR 3.",
      });
    default:
      return t(v, {
        basico: "Same weight as last time and 1 more rep in every set.",
        intermedio: "Same weight, +1 rep per set.",
        tecnico: `Fixed load, +1 rep per set up to ${hi} (double progression).`,
      });
  }
}

export function modeNoteEn(v: Voice, mode: "suave" | "fuerte") {
  if (mode === "suave") return t(v, { basico: "You're going easy today: one set fewer and keep 3 reps in the tank.", intermedio: "Easy mode: one set fewer and RIR 3 (3 reps left).", tecnico: "Easy mode: −1 set, RIR 3." });
  return t(v, { basico: "You're bringing it today: try for 1 extra rep in the last set.", intermedio: "Strong day: try for 1 extra rep in the last set.", tecnico: "Strong day: +1 rep in the last set." });
}
