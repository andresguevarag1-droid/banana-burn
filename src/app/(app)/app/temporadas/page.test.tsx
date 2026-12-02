import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SEASONS_T1, SEASONS_T2 } from "@/lib/seasons";

const state = vi.hoisted(() => ({ annual: null as null | { subId: string; periodStart: string }, hasAnnual: false, owned: [] as string[], today: "2026-11-01", seasons: "t1" as "t1" | "t2" | "none", paid: true, mine: [] as unknown[] }));
vi.mock("@/lib/supabase/server", () => ({ getViewer: async () => ({ demo: true, plan: "completo", role: "free" }) }));
vi.mock("@/lib/seasons-server", () => ({ getSeasonsView: async () => ({ ...state, access: true, owned: new Set(state.owned), seasons: state.seasons === "t1" ? SEASONS_T1 : state.seasons === "t2" ? SEASONS_T2 : [] }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/tilopay", () => ({ tilopayOfferedTo: () => false }));
vi.mock("@/lib/pay-provider", () => ({ providerFor: () => "onvo" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), redirect: vi.fn() }));
import Temporadas from "./page";
const render = async (pago?: string) => renderToStaticMarkup(await Temporadas({ searchParams: Promise.resolve({ pago }) }));
beforeEach(() => { state.annual = null; state.hasAnnual = false; state.owned = []; state.today = "2026-11-01"; state.seasons = "t1"; state.paid = true; state.mine = []; });

it("Temporada 1: cada compra con su precio, el anual y las fechas oficiales", async () => {
  const html = await render();
  for (const price of ["US$14.99", "US$16.99", "US$18.99", "US$89.99"]) expect(html).toContain(price);
  for (const date of ["9 de noviembre", "3 de enero", "22 de noviembre"]) expect(html).toContain(date);
  expect(html).toContain("Sumar la temporada por");
  expect(html).toContain("plan=completo&amp;pago=anual");
});
it("Temporada 1: el canje del anual solo mientras está disponible", async () => {
  state.annual = { subId: "annual", periodStart: "2026-11-01" }; state.hasAnnual = true;
  expect(await render()).toContain("Elegir mi temporada gratis");
  state.annual = null;
  expect(await render()).not.toContain("Elegir mi temporada gratis");
});
it("Temporada 1: lo comprado sigue a mano y la compra cierra después del plazo", async () => {
  state.today = "2026-11-23"; state.owned = [SEASONS_T1[0].slug];
  const html = await render();
  expect(html).toContain("Ver mi temporada");
  expect(html).toContain("Inscripciones cerradas");
  expect(html).not.toContain("Sumar la temporada por");
});
it("Temporada 2: incluida en el plan, sin precio, con Quema y un toque para unirse", async () => {
  state.seasons = "t2"; state.today = "2026-12-02";
  const html = await render();
  expect(html).toContain("Elige tu temporada");
  expect(html).toContain("Incluida en tu plan");
  expect(html).toContain("Unirme a Quema");
  expect(html).toContain("Unirme a Running");
  expect(html).not.toMatch(/US\$1[468]\.99/);
  expect(html).not.toContain("Sumar la temporada por");
  for (const date of ["4 de enero", "28 de febrero"]) expect(html).toContain(date);
});
it("Temporada 2: sin plan pagado manda a activar el plan; la T1 en curso sigue visible", async () => {
  state.seasons = "t2"; state.today = "2026-12-02"; state.paid = false; state.mine = [SEASONS_T1[0]];
  const html = await render();
  expect(html).toContain("Activa tu plan para unirte");
  expect(html).not.toContain("Unirme a Quema");
  expect(html).toContain("Tu temporada en curso");
  expect(html).toContain(`/app/temporadas/${SEASONS_T1[0].slug}`);
});
it("textos de recuperación: enlace de pago vencido y catálogo vacío", async () => {
  state.seasons = "none";
  const html = await render("vencido");
  expect(html).toContain('role="alert"');
  expect(html).toContain("Todavía no hay temporadas disponibles");
  expect(html).toContain("/app/entrenar");
});
