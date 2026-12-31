// Dar o retirar el permiso de enviar datos al proveedor externo del Coach y de la foto de comida.
import { getViewer } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/security";
import { hitLimit } from "@/lib/security/limits";
import { isAiKind } from "@/lib/permiso-ia";
import { setAiConsent } from "@/lib/permiso-ia-server";

export const runtime = "nodejs";
const json = (ok: boolean, status = 200) => Response.json({ ok }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json(false, 403);
  const v = await getViewer();
  if (!v) return json(false, 401);
  const b = (await req.json().catch(() => null)) as { kind?: unknown; ok?: unknown } | null;
  if (!b || !isAiKind(b.kind) || typeof b.ok !== "boolean") return json(false, 400);
  if (!(await hitLimit("cuenta:permiso", v.id)).ok) return json(false, 429);
  return (await setAiConsent(v, b.kind, b.ok)) ? json(true) : json(false, 503);
}
