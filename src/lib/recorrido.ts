// Recorrido de cada persona (26 dic 2026): qué pantallas abre, cuánto tiempo se queda, qué toca y dónde se va, desde el
// anuncio hasta el pago. Reglas puras: el navegador (recorrido-tracker.tsx) manda los eventos y /admin/embudo/recorrido los lee.
//
// Privacidad: un identificador al azar por navegador, sin IP, nombre ni correo. Nunca lo que la persona escribe, ni qué
// respuesta eligió en preguntas sobre ella (sexo, edad, medicamentos): ahí solo queda que tocó una opción.
import type { FunnelEvent } from "@/app/api/track/event";

export const VISITOR_KEY = "bb.vid", SESSION_KEY = "bb.sid";
/** Media hora sin actividad empieza otra visita. */
export const SESSION_IDLE_MS = 30 * 60_000;
export const ID = /^[a-z0-9]{8,32}$/;

/** Ruta sin parámetros ni identificadores: "/app/comunidad/3f2a…" → "/app/comunidad/:id". */
export function cleanPath(path: string): string {
  return path.split(/[?#]/)[0].split("/").map((s) => (s.length > 32 || /\d{5,}/.test(s) || /^[0-9a-f-]{16,}$/i.test(s) ? ":id" : s)).join("/").slice(0, 100) || "/";
}
/** El panel no se mide: es el equipo. */
export const isTracked = (path: string) => !path.startsWith("/admin");

/** Pantallas donde una opción tocada dice algo de su cuerpo o su salud. */
const SENSITIVE = /^\/(bienvenida|empezar|en\/start|app\/glp1|app\/perfil|app\/nutricion|app\/progreso|app\/coach)/;
/** Texto corto de un botón, sin números (pesos, teléfonos) ni correos. */
export const cleanLabel = (s: string) => (/@/.test(s) ? "" : s.replace(/\s+/g, " ").replace(/\d+([.,]\d+)?/g, "#").trim().slice(0, 40));

type El = { tag: string; text: string; aria: string | null; href: string | null; option: boolean };
/** Qué se guarda de un toque: a dónde lleva un enlace, el texto fijo de un botón o "opción" si es una respuesta. */
export function tapOf(el: El, path: string): string | null {
  if (el.option) return "opción";
  if (el.href) { try { const u = new URL(el.href, "https://x.invalid"); return u.host === "x.invalid" || /(^|\.)bananaburn\.app$/.test(u.host) ? `enlace ${cleanPath(u.pathname)}` : `enlace a ${u.protocol.startsWith("http") ? u.host.slice(0, 40) : u.protocol.replace(":", "")}`; } catch { return "enlace"; } }
  const label = cleanLabel(el.aria || el.text);
  if (!label) return null;
  return SENSITIVE.test(path) && !/^(continuar|siguiente|atrás|cerrar|guardar|saltar|continue|next|back|close|save|skip|ver|empezar)\b/i.test(label) ? "botón" : label;
}

/** De dónde llegó, solo en la primera pantalla de la visita. */
export function sourceOf(search: string, referrer: string): Record<string, string> {
  const q = new URLSearchParams(search), out: Record<string, string> = {};
  for (const [k, p] of [["src", "utm_source"], ["camp", "utm_campaign"], ["ad", "utm_content"]] as const) { const v = q.get(p); if (v && /^[\w .:|-]{1,60}$/.test(v)) out[k] = v; }
  if (!out.src) { if (q.get("fbclid")) out.src = "facebook"; else try { const h = new URL(referrer).host; if (h && !/bananaburn\.app$/.test(h)) out.src = h.slice(0, 60); } catch { /* directo */ } }
  return out;
}

// ───────────── Lectura (panel) ─────────────
export type Ev = { id: number; user_id: string | null; name: string; path: string | null; props: Record<string, unknown>; created_at: string };
export type Visit = { sid: string; vid: string; userId: string | null; start: string; end: string; secs: number; events: Ev[]; source: Record<string, string>; screens: number; last: string; reached: string };

const SCREEN: [RegExp, string][] = [
  [/^\/$/, "Inicio"], [/^\/en\/?$/, "Inicio (inglés)"], [/^\/(empezar|en\/start)/, "Cuestionario"], [/^\/bienvenida/, "Bienvenida y tarjeta"], [/^\/entrar/, "Entrar o crear cuenta"], [/^\/pago\/checkout/, "Pantalla de pago"], [/^\/pago\/exito/, "Pago aprobado"], [/^\/pago/, "Pago"],
  [/^\/app$/, "Hoy"], [/^\/app\/entreno/, "Haciendo el entreno"], [/^\/app\/entrenar/, "Entrenar"], [/^\/app\/primer-entreno/, "¿Entrenamos ahora?"], [/^\/app\/coach/, "Coach"], [/^\/app\/progreso/, "Progreso"], [/^\/app\/nutricion/, "Nutrición"], [/^\/app\/comunidad/, "Comunidad"], [/^\/app\/suscripcion/, "Mi plan"], [/^\/app\/perfil/, "Perfil"], [/^\/app\/retos/, "Retos"], [/^\/app\/correr/, "Correr"], [/^\/app\/ejercicios/, "Biblioteca de ejercicios"], [/^\/app\/niveles/, "Niveles"], [/^\/app\/novedades/, "Novedades"], [/^\/app\/temporadas/, "Modo deporte"],
  [/^\/h2u/, "Enlace de H2U"], [/^\/condominios/, "Condominios (administradores)"], [/^\/c\//, "Enlace de condominio"], [/^\/terminos/, "Términos"], [/^\/privacidad/, "Privacidad"],
];
export const screenLabel = (path: string | null) => (path ? SCREEN.find(([r]) => r.test(path))?.[1] ?? path : "Sin dato");

const FIELD: Record<string, string> = { numero: "número incompleto o inválido", vencimiento: "falta el vencimiento o no sirve", codigo: "falta el código de seguridad", postal: "falta el código postal", otro: "faltó un dato", config: "falla del formulario, no de la persona" };

const n = (v: unknown) => (typeof v === "number" ? v : 0), s = (v: unknown) => (typeof v === "string" ? v : "");
const QUIZ: Record<string, string> = { edad: "la edad", meta: "la meta", nombre: "su nombre", sexo: "el sexo", nacimiento: "la fecha de nacimiento", medidas: "peso y estatura", dias: "los días", minutos: "los minutos", guia: "la guía", freno: "qué lo frena" };
const REASON: Record<string, string> = { datos: "faltaban datos de la tarjeta", conexion: "se cayó la conexión", sin_confirmar: "el banco no confirmó", error: "error de la tarjeta" };
/** Un evento en palabras. null: no aporta a la lectura (repite lo que ya dice la pantalla). */
export function eventLabel(e: Pick<Ev, "name" | "path" | "props">): string | null {
  const p = e.props;
  switch (e.name as FunnelEvent) {
    case "screen_view": return `Abrió ${screenLabel(e.path)}`;
    case "screen_leave": return p.away === true ? `Salió de la app (${secsText(n(p.secs))} en ${screenLabel(e.path)})` : null;
    case "screen_back": return `Volvió después de ${secsText(n(p.secs))}`;
    case "tap": return `Tocó «${s(p.el)}»`;
    case "cta_click": return `Tocó el botón ${s(p.cta)}`;
    case "quiz_step": return `Cuestionario: pantalla ${n(p.step) + 1} de 7`;
    case "quiz_micro": return QUIZ[s(p.id)] ? `Cuestionario: le preguntamos ${QUIZ[s(p.id)]}` : null;
    case "quiz_exit": return `Se fue del cuestionario en la pantalla ${n(p.step) + 1}, a los ${secsText(n(p.secs))}`;
    case "plan_ready_view": return "Vio su plan listo";
    case "signup_submit": return "Dejó su correo para crear la cuenta";
    case "signup_error": return "La cuenta no se pudo crear";
    case "profile_done": return "Cuenta creada";
    case "card_step_view": return "Llegó a la tarjeta";
    case "card_form_start": return "Empezó a llenar la tarjeta";
    case "card_complete": return "Llenó todos los datos de la tarjeta";
    case "card_submit": return "Tocó pagar";
    case "card_stage": return p.paso === "banco" ? "Stripe aceptó la tarjeta" : "Envió su tarjeta a Stripe";
    case "card_express": return p.paso === "cerrado" ? "Cerró el pago de un toque" : p.paso === "tocado" ? "Tocó el pago de un toque" : "Vio el pago de un toque";
    case "card_step_error": if (p.reason === "datos" && FIELD[s(p.campo)]) return `No pudo guardar la tarjeta: ${FIELD[s(p.campo)]}`; return `El pago no pasó${REASON[s(p.reason)] ? `: ${REASON[s(p.reason)]}` : ""}`;
    case "card_form_fail": return "El formulario de la tarjeta no cargó";
    case "checkout_view": return "Abrió la pantalla de pago";
    case "card_saved": return "Dejó su tarjeta";
    case "purchase_success": return "Pago confirmado";
    case "plan_wall_view": return "Vio que necesita un plan";
    case "email_click": return `Llegó desde un correo (${s(p.kind)})`;
    case "workout_open": return p.resumed === true ? "Retomó su entreno" : "Abrió su entreno";
    case "workout_first_set": return "Hizo la primera serie";
    case "set_done": return `Serie ${n(p.n)} de ${n(p.total)}`;
    case "rest_skip": return "Saltó el descanso";
    case "exercise_swap": return "Cambió un ejercicio";
    case "help_open": return "Abrió cómo se hace el ejercicio";
    case "workout_summary": return "Llegó al resumen del entreno";
    case "workout_saved": return `Guardó su entreno (${n(p.done)} series)`;
    case "workout_leave": return `Salió del entreno con ${n(p.done)} de ${n(p.total)} series`;
    case "app_installed": return "Instaló la app";
    case "push_enabled": return "Activó los avisos";
    default: return null;
  }
}
export function secsText(x: number): string {
  const v = Math.max(0, Math.round(x));
  return v < 60 ? `${v} s` : v < 3600 ? `${Math.floor(v / 60)} min${v % 60 ? ` ${v % 60} s` : ""}` : `${Math.floor(v / 3600)} h ${Math.floor((v % 3600) / 60)} min`;
}

/** Hasta dónde llegó, del paso más lejano al más cercano. */
const STAGES: [string, string[]][] = [
  ["Pagó o dejó su tarjeta", ["purchase_success", "card_saved"]], ["Guardó un entreno", ["workout_saved"]], ["Hizo series", ["set_done", "workout_first_set"]], ["Tocó pagar", ["card_submit"]], ["Llenó la tarjeta", ["card_complete"]], ["Empezó la tarjeta", ["card_form_start"]],
  ["Vio la tarjeta", ["card_step_view", "checkout_view"]], ["Creó la cuenta", ["profile_done"]], ["Vio su plan", ["plan_ready_view"]], ["Cuestionario", ["quiz_micro", "quiz_step"]],
];
export const stageOf = (names: Set<string>) => STAGES.find(([, k]) => k.some((x) => names.has(x)))?.[0] ?? "Solo miró";
export const STAGE_NAMES = [...STAGES.map(([k]) => k), "Solo miró"];

/** Agrupa los eventos en visitas, la más reciente primero. Lo hecho antes de crear la cuenta queda con su dueño (mismo navegador). */
export function visitsOf(events: Ev[]): Visit[] {
  const owner = new Map<string, string>();
  for (const e of events) if (e.user_id && s(e.props.vid)) owner.set(s(e.props.vid), e.user_id);
  const by = new Map<string, Ev[]>();
  for (const e of [...events].sort((a, b) => a.id - b.id)) { const k = s(e.props.sid); if (k) by.set(k, [...(by.get(k) ?? []), e]); }
  return [...by.entries()].map(([sid, evs]) => {
    const vid = s(evs[0].props.vid), views = evs.filter((e) => e.name === "screen_view");
    const src = views.find((e) => e.props.src || e.props.camp)?.props ?? {};
    return {
      sid, vid, userId: evs.find((e) => e.user_id)?.user_id ?? owner.get(vid) ?? null, start: evs[0].created_at, end: evs.at(-1)!.created_at,
      secs: evs.filter((e) => e.name === "screen_leave").reduce((a, e) => a + n(e.props.secs), 0), events: evs, screens: views.length, last: screenLabel(views.at(-1)?.path ?? evs.at(-1)!.path),
      source: Object.fromEntries(["src", "camp", "ad"].filter((k) => s(src[k])).map((k) => [k, s(src[k])])), reached: stageOf(new Set(evs.map((e) => e.name))),
    };
  }).sort((a, b) => b.start.localeCompare(a.start));
}
