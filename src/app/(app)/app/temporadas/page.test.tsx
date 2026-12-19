import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SEASONS_T1, SEASONS_T2 } from "@/lib/seasons";
import type { SportMode } from "@/lib/modo-deporte";

// 19 dic 2026: la página es el hub del Modo deporte (extra mensual sin fechas). La Temporada 1 comprada sigue visible.
const state = vi.hoisted(() => ({ paid: true, mine: [] as unknown[], mode: null as null | Partial<SportMode>, today: "2026-12-20" }));
vi.mock("@/lib/supabase/server", () => ({ getViewer: async () => ({ demo: true, plan: "completo", role: "free" }) }));
vi.mock("@/lib/seasons-server", () => ({ getSeasonsView: async () => ({ ...state, access: true, owned: new Set(), seasons: SEASONS_T2, annual: null, hasAnnual: false }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/components/workout/workout.module.css", () => ({ default: {} }));
vi.mock("@/lib/primeros-pasos-server", () => ({ getLearnState: async () => ({ keys: [], blocked: false }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), redirect: vi.fn() }));
import Temporadas from "./page";
const render = async (pago?: string) => renderToStaticMarkup(await Temporadas({ searchParams: Promise.resolve({ pago }) }));
const future = "2027-01-20T12:00:00.000Z";
beforeEach(() => { state.paid = true; state.mine = []; state.mode = null; state.today = "2026-12-20"; });

it("sin Modo deporte: los 4 deportes con su precio mensual y un toque para activarlo, sin fechas oficiales", async () => {
  const html = await render();
  expect(html).toContain("Modo deporte");
  expect(html).toContain("+$2.99/mes");
  expect(html).toContain("Activar Modo Quema por $2.99 USD al mes");
  expect(html).toContain("Activar Modo Running por $2.99 USD al mes");
  expect(html).not.toMatch(/Incluida en tu plan|Inscripciones cerradas|4 de enero/);
});
it("sin plan pagado manda a activar el plan; la Temporada 1 comprada sigue visible", async () => {
  state.paid = false; state.mine = [SEASONS_T1[0]];
  const html = await render();
  expect(html).toContain("Activa tu plan para sumarlo");
  expect(html).not.toContain("Activar Modo Quema");
  expect(html).toContain("Tu Temporada 1");
  expect(html).toContain(`/app/temporadas/${SEASONS_T1[0].slug}`);
});
it("con el modo pagado: semana del ciclo, renovación y cancelar; cambiar de deporte no cuesta", async () => {
  state.mode = { id: 1, sport: "running", status: "activo", source: "stripe", startedOn: "2026-12-13", cycle: 1, periodEnd: future, cancelAtPeriodEnd: false };
  const html = await render();
  expect(html).toContain("Tu Modo Running");
  expect(html).toContain("Semana 2 de 8");
  expect(html).toContain("Se renueva el 20 de enero");
  expect(html).toContain("Cambiar a Modo Quema");
  expect(html).not.toContain("+$2.99/mes");
});
it("al terminar las 8 semanas ofrece el ciclo siguiente", async () => {
  state.today = "2027-02-20";
  state.mode = { id: 1, sport: "cross", status: "activo", source: "regalo", startedOn: "2026-12-20", cycle: 1, periodEnd: null, cancelAtPeriodEnd: false };
  const html = await render();
  expect(html).toContain("Ciclo 1 terminado");
  expect(html).toContain("Empezar mi ciclo 2");
  expect(html).toContain("De regalo, sin cobro.");
});
it("cobro rechazado: avisa que se reintenta", async () => {
  state.mode = { id: 1, sport: "raquetas", status: "past_due", source: "stripe", startedOn: "2026-12-13", cycle: 1, periodEnd: "2026-12-19T12:00:00.000Z", cancelAtPeriodEnd: false };
  expect(await render()).toContain("Tu banco rechazó el último cobro");
});
it("enlace de pago vencido", async () => {
  const html = await render("vencido");
  expect(html).toContain('role="alert"');
});
