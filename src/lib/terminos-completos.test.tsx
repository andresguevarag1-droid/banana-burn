import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Terminos from "@/app/(marketing)/terminos/page";
import { AUTO_ATTEMPTS, afterDecline } from "@/lib/trial";
import { RENEWAL_MAX_ATTEMPTS, renewalNext } from "@/lib/tilopay-renewal";

const page = (at = "2027-01-02T18:00:00Z") => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(at)); return renderToStaticMarkup(<Terminos />).replace(/<[^>]+>/g, " ").replace(/\s+/g, " "); };
afterEach(() => vi.useRealTimers());

describe("/terminos dice lo que hace la app (1 ene 2027)", () => {
  it("el primer cobro que no pasa: mismos intentos y mismos días que el cobro automático", () => {
    expect(page()).toContain(`lo intentamos hasta ${AUTO_ATTEMPTS} veces en total: ese día, 1 día después y 3 días después`);
    const now = new Date("2027-01-10T06:20:00Z");
    expect(afterDecline({ attempts: 1 }, now).status).toBe("retry_scheduled");
    expect(afterDecline({ attempts: AUTO_ATTEMPTS }, now)).toEqual({ status: "failed", nextAttemptAt: null });
  });
  it("la renovación que no pasa: un intento por día y después se cancela", () => {
    expect(page()).toContain(`hasta ${RENEWAL_MAX_ATTEMPTS} veces en total, una por día`);
    expect(renewalNext(RENEWAL_MAX_ATTEMPTS, "declined").do).toBe("cancel");
    expect(renewalNext(RENEWAL_MAX_ATTEMPTS - 1, "declined").do).toBe("retry");
  });
  it("explica retos premium, condominios, Invita y gana, borrar la cuenta y los límites de la foto", () => {
    const t = page();
    for (const x of ["Los Retos Premium se compran aparte de tu plan, con un pago único", "30 días desde que activan el beneficio", "Por cada 3 personas nuevas que pagan su primer plan ganas 1 mes gratis, o 3 meses", "dentro de los 60 días siguientes", "El máximo es de 12 premios", "con Borrar mi cuenta", "algo que te da alergia", "contrato estándar de Apple"]) expect(t, x).toContain(x);
  });
  it("cada sección sale una vez en el índice y la oferta vigente no dice sin tarjeta", () => {
    const html = (page(), renderToStaticMarkup(<Terminos />));
    const ids = [...html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(["retos-premium", "condominios", "invita", "compras-apple", "compras-google"]));
    expect(page()).not.toContain("sin tarjeta");
  });
});
