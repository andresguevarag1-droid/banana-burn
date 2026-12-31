// Después de "Continuar con Apple" en la app: guarda lo necesario para revocar el acceso si la persona borra su cuenta.
import { createClient, getViewer } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { isSameOrigin } from "@/lib/security";
import { hitLimit } from "@/lib/security/limits";
import { saveAppleToken } from "@/lib/apple-revoke";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (ok: boolean, status = 200) => Response.json({ ok }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json(false, 403);
  const v = await getViewer();
  if (!v || v.demo) return json(false, 401);
  const code = ((await req.json().catch(() => null)) as { code?: unknown } | null)?.code;
  if (typeof code !== "string" || !/^[\w.-]{10,1024}$/.test(code)) return json(false, 400);
  if (!(await hitLimit("cuenta:apple", v.id)).ok) return json(false, 429);
  const { data } = await (await createClient()).auth.getUser();
  const sub = data.user?.identities?.find((i) => i.provider === "apple")?.identity_data?.sub;
  const admin = adminClient();
  if (typeof sub !== "string" || !admin) return json(false, 409);
  return json(await saveAppleToken(admin, v.id, sub, code));
}
