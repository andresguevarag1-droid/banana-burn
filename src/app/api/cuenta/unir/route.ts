// Unir "Continuar con Apple" con la cuenta que la persona ya tenía (src/lib/unir-cuenta.ts).
//   preparar: con la sesión de la cuenta nueva. Deja la prueba de que es suya, antes de cambiar de sesión.
//   terminar: con la sesión de su cuenta de siempre. Borra la cuenta nueva para que Apple quede libre.
import { cookies } from "next/headers";
import { createClient, getViewer } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { deleteAccountData } from "@/lib/admin-account";
import { isSameOrigin } from "@/lib/security";
import { hitLimit } from "@/lib/security/limits";
import { logError } from "@/lib/log";
import { JOIN_COOKIE, JOIN_TTL_S, appleOnlySub, joinSecret, safeToRemove, signJoin, verifyJoin } from "@/lib/unir-cuenta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json({ ok: false }, 403);
  const v = await getViewer();
  if (!v || v.demo) return json({ ok: false }, 401);
  if (!(await hitLimit("cuenta:unir", v.id)).ok) return json({ ok: false }, 429);
  const b = (await req.json().catch(() => null)) as { paso?: unknown; sub?: unknown } | null;
  const admin = adminClient(), secret = joinSecret(), jar = await cookies();
  if (!admin || !secret) return json({ ok: false }, 503);

  if (b?.paso === "preparar") {
    const { data } = await (await createClient()).auth.getUser();
    // `apple`: si después se puede ofrecer conectar Apple. Si no, solo cambia de cuenta y no se borra nada.
    const apple = !!appleOnlySub(data.user) && (await safeToRemove(admin, v.id));
    if (apple) jar.set(JOIN_COOKIE, signJoin(v.id, secret), { path: "/api/cuenta/unir", httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", maxAge: JOIN_TTL_S });
    return json({ ok: true, apple });
  }

  if (b?.paso === "terminar" && typeof b.sub === "string") {
    const old = verifyJoin(jar.get(JOIN_COOKIE)?.value, secret);
    if (!old || old === v.id) return json({ ok: false }, 409);
    const { data } = await admin.auth.admin.getUserById(old);
    // El Apple que acaba de confirmar en su teléfono tiene que ser el de la cuenta nueva.
    if (appleOnlySub(data.user) !== b.sub || !(await safeToRemove(admin, old))) return json({ ok: false }, 409);
    // Sin revocar en Apple: es la misma persona y su Apple sigue en uso, ahora en esta cuenta.
    const r = await deleteAccountData(admin, old, "unir", { keepApple: true });
    if (!r.ok) { logError("unir", "delete_failed", { step: r.step }); return json({ ok: false }, r.status); }
    jar.set(JOIN_COOKIE, "", { path: "/api/cuenta/unir", maxAge: 0 });
    return json({ ok: true });
  }
  return json({ ok: false }, 400);
}
