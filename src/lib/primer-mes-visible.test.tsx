// 26 dic 2026: Mi plan y el muro dicen el mismo primer mes que cobra la página de pago ($4.99, no $9.99).
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/app" }));
import { SubscriptionManager } from "@/app/(app)/app/suscripcion/manager";
import { Pricing } from "@/components/pricing";
import { netUsd } from "./embudo-plata";

const manager = (half: boolean) => renderToStaticMarkup(<SubscriptionManager current={{ plan: "free", billing: null, status: "none", endsAt: null, fromSubscription: false, cancellable: false }} intent={{ plan: "entreno", billing: "mes" }} payments demo={false} firstMonthHalf={half} />);
describe("precio del primer mes", () => {
  it("Mi plan", () => {
    expect(manager(true)).toContain("tu primer mes, luego $9.99 al mes");
    expect(manager(true)).toContain("$4.99");
    expect(manager(false)).not.toContain("$4.99");
  });
  it("muro de planes", () => {
    const h = renderToStaticMarkup(<Pricing compact loggedIn initialBilling="mes" firstMonthHalf />);
    expect(h).toContain("$4.99"); expect(h).toContain("Desde el segundo mes, $9.99 al mes");
    expect(renderToStaticMarkup(<Pricing compact loggedIn initialBilling="mes" />)).not.toContain("$4.99");
  });
});
it("la comisión de Stripe coincide con el cobro real: $0.52 en $4.99", () => {
  const n = netUsd(499, "stripe");
  expect(4.99 / 1.13 - n.net).toBeCloseTo(0.52, 1);
});
