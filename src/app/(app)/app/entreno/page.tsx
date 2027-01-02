import { redirect } from "next/navigation";
import { explainIn } from "@/lib/coach-technique";
import { isNativeRequest } from "@/lib/platform-server";
import { loadDrafts } from "@/lib/entreno-en-curso-server";
import { getEntitlements } from "@/lib/entitlements";
import { canActivatePlan } from "@/lib/first-workout-offer";
import { stripeOfferedTo } from "@/lib/stripe";
import { betaLive } from "@/lib/plans";
import { canUpsellNutrition } from "@/lib/plan-access";
import { getViewer } from "@/lib/supabase/server";
import { dashboard, firstSessionPlan, getAthlete, nextSessionPlan } from "@/lib/athlete";
import { getHistory } from "@/lib/history";
import { getDaily, prefetchDaily } from "@/lib/daily";
import { ALTS, BARBELL, EX, HOME, PER_SIDE, SLOTS, e1rm, expressDay, forEquipment, isTrainingDay, offersHomeFirst, planDay, prescribe, type Equipment, type ExerciseId, type PlannedDay, type Prescription, type SlotCfg } from "@/lib/engine";
import { MUSCLE, es as esLib, getLibEx, incFor, libraryAlternatives, similar, type LibEx } from "@/lib/library";
import { plannedFromSession } from "@/lib/programs";
import { coachArt, coachOf } from "@/lib/coaches";
import { exInfo } from "@/lib/programs-server";
import { cap, loadKindOf } from "@/components/workout/logic";
import { Player, type PlayerExercise } from "./player";
import type { WeekPlan } from "@/components/workout/recap-next-day";
import { hasSavedWorkout, templatesDoneToday, testimonialState } from "./done-today";
import { asksTestimonial } from "@/lib/testimonials";
import { getVoice } from "@/lib/voice-server";
import { modeNote, programTempoNote, rxNote } from "@/lib/voice";
import { inCoachPromptWindow } from "@/lib/coach-prompt";
import { pendingCardCondo } from "@/lib/condos-server";
import { adminClient } from "@/lib/supabase/admin";
import { getNotificationPrefs } from "@/app/actions/notifications";
import { DEFAULT_PREFS } from "@/lib/notify";
import { dayList, registrationDay, suggestDays, weekCount, weekMonday, weeklyGoal } from "@/lib/meta-semanal";
import { equipmentAt, parsePlace, placeHref, placeOrder, travelDay } from "@/lib/donde";
import { DondeEntrenas } from "@/components/workout/donde-entrenas";
import { DEFAULT_LOCALE } from "@/lib/i18n/locale";
import { getPrefs, getT } from "@/lib/i18n/server";
import { tr } from "@/lib/i18n/t";
import { translateContent } from "@/lib/i18n/content";
import { langOf, wFmt } from "@/components/workout/lang";
import { modeNoteEn, rxNoteEn, tempoTextEn } from "@/lib/voice-en";
import { FunnelTracker } from "@/components/analytics";
import { isComebackKind } from "@/lib/regreso-kinds";

export const generateMetadata = async () => ({ title: (await getT())("Entreno") });

/** Ejercicio de la biblioteca que pide algo más que el cuerpo. */
const needsGear = (id: string) => id.startsWith("ds:") && (exInfo(id)?.eq ?? "body weight") !== "body weight";

const isEngine = (id: string): id is ExerciseId => Object.hasOwn(EX, id);

export default async function Entreno({ searchParams }: { searchParams: Promise<{ dia?: string; modo?: string; expres?: string; repetir?: string; cambiar?: string; por?: string; sesion?: string; primera?: string; casa?: string; e?: string; donde?: string }> }) {
  const params = await searchParams;
  const { dia, modo, expres, repetir, cambiar, por, sesion, primera, casa, e, donde } = params;
  const v = (await getViewer())!;
  prefetchDaily(v); // el registro del día se lee en paralelo con el atleta (getDaily lo reutiliza)
  // Primer entreno corto: se decide aquí con los entrenos guardados (no con un dato del cliente). El exprés y ?dia= no cambian.
  const [a, voice, everSaved, ent, opinion] = await Promise.all([getAthlete(v), getVoice(v), v.demo && primera === "1" ? Promise.resolve(false) : hasSavedWorkout(v), getEntitlements(v), testimonialState(v)]);
  const saved = expres || dia != null ? true : everSaved;
  // Oferta al guardar el primer entreno (cualquiera, también el exprés): solo en la prueba, sin tarjeta y sin haber pagado.
  const native = await isNativeRequest();
  const firstOffer = !native && !everSaved && canActivatePlan(ent) ? v.id : undefined;
  // 0066: residente de un condominio con tarjeta sin tarjeta todavía: al terminar, su regalo en vez de la oferta normal.
  const adminDb = v.demo ? null : adminClient();
  const pend = adminDb && !native ? await pendingCardCondo(adminDb, v.id).catch(() => null) : null;
  // Idioma del cierre (#300): la fecha del regalo y los días sugeridos, en el idioma de la persona.
  const { locale, units } = await getPrefs();
  const es = locale === DEFAULT_LOCALE;
  const explain = await explainIn(locale); // cómo se hace cada ejercicio, también en su idioma
  const condoNudge = pend ? { code: pend.code, name: pend.name, freeDay: new Date(Date.parse(pend.freeUntil) - 1000).toLocaleDateString(locale, { day: "numeric", month: "long", timeZone: "America/Costa_Rica" }) } : undefined;
  // Opinión con permiso para publicarla (#238): al guardar el tercer entreno de la cuenta, una sola vez.
  // En la app no: Apple no permite pedir estrellas con una ventana propia (5.6.1). En la web sigue igual.
  const askTestimonial = !native && asksTestimonial({ ...opinion, demo: v.demo });
  const nutritionUpsell = !native && canUpsellNutrition(ent, betaLive()) ? { account: v.id, goal: a.glp1.on || a.goalWeight < a.currentWeight ? "protein" as const : "strength" as const } : undefined;
  const n = Number(dia);
  const prog = a.program ?? null;
  const base = dashboard(a);
  const firstPlan = firstSessionPlan(base, saved ? 1 : 0, casa === "1");
  // "¿Dónde entrenas hoy?": cambia los ejercicios de este entreno, nunca el perfil. No aplica al primer entreno (Hoy ya
  // ofrece casa o gym), al exprés (es sin equipo) ni a un programa que no se adapta al equipo.
  const canPlace = !firstPlan && !expres && !(prog && !prog.meta.adapt);
  const place = canPlace ? parsePlace(donde) : null;
  const at = equipmentAt(place, a.equipment);
  const d = at === a.equipment ? base : dashboard({ ...a, equipment: at });

  // Con un programa activo, el entreno sale del programa: la sesión de hoy, otra de esta semana (?sesion=2) o, en un
  // día de descanso, la próxima (adelantarla). El exprés y ?dia= (rutina normal) siguen disponibles.
  const planAt = (eqAt: Equipment): PlannedDay => {
    const x = eqAt === a.equipment ? base : dashboard({ ...a, equipment: eqAt });
    const done = (p: PlannedDay) => (eqAt === "ninguno" && a.equipment !== "ninguno" && isTrainingDay(p) ? travelDay(p, p.program ? undefined : x.opts.minutes, needsGear) : p);
    if (expres) return expressDay(Number(expres), x.week + x.today.dow);
    if (dia != null && n >= 0 && n <= 6) return done(planDay(n, x.week, x.engineSched, x.opts));
    if (firstPlan) return firstPlan;
    if (prog) {
      const k = Number(sesion);
      const pick = sesion ? prog.run.weekSessions.find((w) => w.day === k) : null;
      const next = prog.run.next;
      const cur = prog.plan.program;
      const today = cur && eqAt !== a.equipment ? prog.run.weekSessions.find((w) => w.day === cur.day)?.session : null;
      return done(pick ? plannedFromSession(prog, prog.icon, pick.session, prog.run.week, x.today.dow, eqAt, exInfo)
        : cur && today ? plannedFromSession(prog, prog.icon, today, cur.week, x.today.dow, eqAt, exInfo)
        : prog.plan.key ? prog.plan
        : next ? plannedFromSession(prog, prog.icon, next.session, next.week, x.today.dow, eqAt, exInfo)
        : prog.plan);
    }
    // Día de descanso sin programa: quien toca Empezar (el primer entreno, un recordatorio) adelanta la próxima sesión
    // en vez de llegar a una pantalla vacía.
    return done(isTrainingDay(x.plan) ? x.plan : nextSessionPlan(x) ?? x.plan);
  };
  const plan = planAt(at);
  // Primer entreno en casa con gym en el perfil (?casa=1): ejercicios y alternativas sin equipo; el perfil no cambia.
  const homeFirst = casa === "1" && !!firstPlan && offersHomeFirst(d.equipment);
  const eq = homeFirst ? "ninguno" : d.equipment;
  const template = plan.key ?? plan.tpl ?? (expres ? `expres${expres}` : "descanso");

  // Se pregunta una vez, antes de abrir. Si hoy ya hay un entreno de esta sesión a medias, se vuelve a ese; si ya lo hizo, o
  // viene a cambiar un ejercicio, va directo.
  if (canPlace && !place && !cambiar && (plan.program?.exercises ?? plan.exercises).length > 0) {
    const draftKey = `bb.session.v2.${d.today.iso}.${template}`;
    const [done, open] = await Promise.all([templatesDoneToday(v), loadDrafts(v)]);
    const cur = open.find((x) => x.key === draftKey || x.key.startsWith(`${draftKey}.`));
    if (cur && /[?&]donde=/.test(cur.url)) redirect(cur.url);
    if (!cur && (repetir === "1" || !done.includes(template))) {
      const options = placeOrder(a.equipment).map((p) => { const x = planAt(equipmentAt(p, a.equipment)); return { place: p, href: placeHref(params, p), exercises: (x.program?.exercises ?? x.exercises).length, mins: x.mins ?? null }; });
      return <>{isComebackKind(e) ? <FunnelTracker view="email_click" props={{ kind: e }} /> : null}<DondeEntrenas options={options} title={plan.name} draftKey={draftKey} usualHref={options[0].href} /></>;
    }
  }

  // Ejercicios del día con su configuración, tempo y nota (los de un programa pueden ser de la biblioteca).
  const slots = (plan.program?.exercises ?? plan.exercises).map((e) => ({ id: e.id as string, cfg: e.cfg, muscle: e.muscle, slot: (e.cfg as SlotCfg).slot, tempo: e.tempo, note: e.note }));

  const optionIds = slots.map((e) => {
    if (!isEngine(e.id)) return [] as ExerciseId[];
    const pool = (e.slot ? SLOTS[e.slot] : ALTS[e.id] ?? []).map((x) => forEquipment(x, eq, d.opts.level));
    const home = eq === "gym" || eq === "mixto" ? HOME[e.id] : undefined; // opción "en casa / sin máquina" también en el gym
    return [e.id, ...pool.filter((x) => x !== e.id), ...(home ? [home] : [])].filter((x, i, arr) => arr.indexOf(x) === i).slice(0, 5) as ExerciseId[];
  });
  // Ejercicios de la biblioteca: el del programa y alternativas del mismo patrón con el equipo de la persona.
  const libMain = slots.map((e) => (e.id.startsWith("ds:") ? getLibEx(e.id.slice(3)) : null));
  const libAlts = slots.map((e, i) => (libMain[i] ? similar(libMain[i]!, eq, 3) : isEngine(e.id) ? libraryAlternatives(e.id, eq) : []));
  // Todo lo que no depende entre sí se pide en paralelo.
  const [g, hist, doneTemplates, drafts] = await Promise.all([
    getDaily(v, a.startWeight, a.currentWeight),
    getHistory(v, [...new Set([...optionIds.flat(), ...libMain.filter(Boolean).map((x) => `ds:${x!.id}`), ...libAlts.flat().map((x) => `ds:${x.id}`)])]),
    slots.length ? templatesDoneToday(v) : Promise.resolve([] as string[]),
    slots.length ? loadDrafts(v) : Promise.resolve([]),
  ]);

  /** Tempo y nota del programa delante de la indicación del motor. */
  const withProgramNote = (rx: Prescription, s: (typeof slots)[number]): Prescription => {
    const pre = [s.tempo ? (es ? programTempoNote(voice, s.tempo) : `${cap(tempoTextEn(voice, s.tempo))}.`) : "", translateContent(locale, s.note ?? "")].filter(Boolean).join(" ");
    return pre ? { ...rx, note: `${pre} ${rx.note}` } : rx;
  };
  const mode = (rx: Prescription): Prescription => {
    if (modo === "suave" && rx.type !== "deload") return { ...rx, sets: Math.max(2, rx.sets - 1), reps: rx.reps.slice(0, Math.max(2, rx.sets - 1)), note: `${(es ? modeNote : modeNoteEn)(voice, "suave")} ${rx.note}` };
    if (modo === "fuerte" && rx.type !== "cal") return { ...rx, note: `${(es ? modeNote : modeNoteEn)(voice, "fuerte")} ${rx.note}` };
    return rx;
  };
  /** La indicación del motor dicha en el registro de la persona (mismos números). */
  const voiced = (rx: Prescription, cfg: SlotCfg, inc: number): Prescription => ({ ...rx, note: es ? rxNote(voice, rx, cfg, { weighted: inc > 0 }) : rxNoteEn(voice, rx, cfg, { weighted: inc > 0, weight: rx.kg == null ? null : wFmt(rx.kg, langOf(locale, units)) }) });
  const build = (id: ExerciseId, cfg: SlotCfg, s: (typeof slots)[number]): PlayerExercise => {
    const h = hist[id] ?? [];
    const best = Math.max(0, ...h.flat().map((x) => (x.kg ? e1rm(x.kg, x.reps) : 0)));
    const rx = mode(withProgramNote(voiced(prescribe(id, cfg, h, { deload: d.deload }), cfg, EX[id].inc), s));
    return { id, name: EX[id].n, muscle: EX[id].m, cfg: PER_SIDE.has(id) && cfg.perSide == null ? { ...cfg, perSide: true } : cfg, tech: explain.engine(id), bw: EX[id].inc === 0, barbell: BARBELL.has(id), load: loadKindOf(id, { inc: EX[id].inc }), rx, best, lastSets: h.at(-1) ?? null, ...(s.tempo ? { tempo: s.tempo } : {}) };
  };
  // Ejercicio de la biblioteca: solo su propia animación (nunca la del ejercicio del plan: una variante es otro movimiento).
  const buildLib = (x: LibEx, s: (typeof slots)[number]): PlayerExercise => {
    const id = `ds:${x.id}`, h = hist[id] ?? [], inc = incFor(x.eq);
    const best = Math.max(0, ...h.flat().map((r) => (r.kg ? e1rm(r.kg, r.reps) : 0)));
    return { id, name: x.n, en: x.en, muscle: s.muscle || cap(esLib(MUSCLE, x.t)), cfg: s.cfg, bw: inc === 0, barbell: x.eq === "barbell" || x.eq === "olympic barbell", load: loadKindOf(id, { inc, eq: x.eq }),
      rx: mode(withProgramNote(voiced(prescribe(id, s.cfg, h, { deload: d.deload, inc }), s.cfg, inc), s)), best, lastSets: h.at(-1) ?? null, ...(s.tempo ? { tempo: s.tempo } : {}),
      tech: explain.lib(x) };
  };
  const options = slots.map((s, i) => {
    const main = libMain[i];
    if (main) return [buildLib(main, s), ...libAlts[i].map((x) => buildLib(x, s))];
    return [...optionIds[i].map((id) => build(id, s.cfg, s)), ...libAlts[i].map((x) => buildLib(x, s))];
  });
  // "Cambiar por este" desde la biblioteca: ubica el ejercicio del plan y agrega la variante si no estaba entre las opciones.
  let preswap: { slot: number; option: number } | null = null;
  if (cambiar && por && cambiar.length <= 40 && por.length <= 40) {
    const slot = slots.findIndex((e, i) => e.id === cambiar || options[i].some((o) => o.id === cambiar));
    if (slot >= 0) {
      let option = options[slot].findIndex((o) => o.id === por);
      if (option < 0 && por.startsWith("ds:")) {
        const x = getLibEx(por.slice(3));
        if (x) { options[slot].push(buildLib(x, slots[slot])); option = options[slot].length - 1; }
      }
      if (option > 0) preswap = { slot, option };
    }
  }
  // Programa con su propia coach (Coach Platanita): mientras dura, ella presenta cada entreno (también el exprés) y
  // aparece haciendo cada ejercicio que tiene ilustración.
  const coach = prog ? coachOf(prog.meta.experience) : null;
  if (coach && coach.id !== "banana") for (const list of options) for (const o of list) o.art = coachArt(coach, o.id);
  // Coach Platanita presenta la sesión del programa antes de la primera serie (el motor no trae gancho para estas).
  const sess = plan.program && prog ? prog.run.weekSessions.find((w) => w.day === plan.program!.day)?.session : undefined;
  const intro = coach && coach.id !== "banana" && sess?.focus ? `${translateContent(locale, sess.focus).replace(/\.?$/, ".")} ${tr(locale)("Son unos {n} minutos, a tu ritmo.", { n: plan.mins ?? prog?.meta.sessionMinutes ?? 25 })}` : undefined;
  const title = plan.name;
  const doneToday = options.length > 0 && doneTemplates.includes(template);
  const firstSession = !!firstPlan && !expres && dia == null;
  // Cierre del entreno (#286, #288): sin programa (el programa ya muestra su semana en Hoy), la meta semanal contando este
  // entreno y los próximos días sugeridos según su plan. Si sigue con la hora por defecto, "Recuérdame esos días".
  let week: WeekPlan | null = null;
  if (!prog) {
    const goal = weeklyGoal({ trainDays: a.trainDays, regDay: registrationDay(a.createdAt, v.tz), monday: weekMonday(d.today.iso) });
    const count = weekCount(g.trainedDays, d.today.iso) + (g.trainedToday ? 0 : 1);
    const next = suggestDays(d.engineSched, d.today.iso, count, goal);
    const prefs = next.dows.length ? await getNotificationPrefs().catch(() => null) : null;
    week = { count, goal, week: next.week, days: dayList(next.dows, locale), n: next.dows.length, remind: prefs?.prefs.reminder_time === DEFAULT_PREFS.reminder_time };
  }
  // El coach se presenta en el cierre del primer entreno (#198), solo en los primeros días desde el registro.
  const coachPrompt = firstSession && inCoachPromptWindow({ registeredAt: a.createdAt, now: new Date(), demo: v.demo }) ? { home: eq === "casa" || eq === "ninguno" } : null;
  // Entró por el botón de un correo de regreso (#320, ?e=regreso_rN): se cuenta el clic con el kind, sin datos personales.
  const emailClick = isComebackKind(e) ? <FunnelTracker view="email_click" props={{ kind: e }} /> : null;
  return <>{emailClick}<Player drafts={drafts} week={week} firstSession={firstSession} firstOffer={firstOffer} firstSetAsk={!!firstOffer && !pend && stripeOfferedTo(v.role)} condoNudge={condoNudge} askTestimonial={askTestimonial} coachPrompt={coachPrompt} variant={homeFirst ? "casa-primero" : at !== a.equipment ? `donde-${place}` : undefined} nutritionUpsell={nutritionUpsell} voice={voice} hook={plan.hook} intro={intro} mins={plan.mins ?? null} template={template} title={title} icon={plan.icon} cardio={plan.cardio} options={options} dateKey={d.today.iso} mode={modo === "suave" || modo === "fuerte" ? modo : "normal"}
    doneToday={doneToday} repeat={repetir === "1"} preswap={preswap} ballast={!(plan.program && prog && !prog.meta.adapt)} coach={coach && coach.id !== "banana" ? { name: coach.name, avatar: coach.avatar } : null} gam={{ xp: g.xp, streak: g.streak.days, todayDone: g.streak.todayDone, sex: a.sex }} /></>;
}
