import { NextResponse } from "next/server";
import { SOCIOS, SOCIO_COOKIE, SOCIO_COOKIE_DAYS, socioLanding } from "@/lib/socios";

export const dynamic = "force-dynamic";

/**
 * 0082: el enlace que H2U manda por WhatsApp a cada cliente que compra una botella (bananaburn.app/h2u). Deja la cookie del
 * socio (la bienvenida la lee para ofrecer los 7 días gratis con la tarjeta guardada) y abre el cuestionario con su promesa.
 */
export function GET(req: Request) {
  const s = SOCIOS.h2u;
  const res = NextResponse.redirect(new URL(socioLanding(s), req.url), 307);
  res.cookies.set(SOCIO_COOKIE, s.id, { maxAge: SOCIO_COOKIE_DAYS * 86_400, path: "/", sameSite: "lax", secure: true, httpOnly: true });
  return res;
}
