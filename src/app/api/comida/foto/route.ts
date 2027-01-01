// Lee la foto de una comida y devuelve sus alimentos con gramos y macros. La foto solo vive en la memoria de esta
// petición: no se guarda, no se registra y nunca va a la base. Solo con nutrición (Entreno + Nutrición, prueba o cortesía).
import Anthropic from "@anthropic-ai/sdk";
import { getViewer } from "@/lib/supabase/server";
import { AI_CONSENT_ERROR } from "@/lib/permiso-ia";
import { aiConsentMissing } from "@/lib/permiso-ia-server";
import { accessError } from "@/lib/entitlements";
import { clientIp, isSameOrigin, memoryRateLimit } from "@/lib/security";
import { hitLimit, tooMany } from "@/lib/security/limits";
import { AI_BUSY_MSG, addAiUsage, takeAiBudget } from "@/lib/ai-budget";
import { FOTO_FAILED, FOTO_LIMIT, FOTO_MAX_BYTES, FOTO_NO_FOOD } from "@/lib/foto-comida-reglas";
import { FOTO_DEMO, FOTO_SCHEMA, fotoBase, fotoSystem, photoItems, type FotoResult } from "@/lib/foto-comida";
import { foodDict } from "@/lib/i18n/food-names-server";
import { getLocale } from "@/lib/i18n/server";
import { tr } from "@/lib/i18n/t";

export const runtime = "nodejs";
export const maxDuration = 60;

const json = (b: FotoResult, status = 200) => Response.json(b, { status, headers: { "Cache-Control": "no-store" } });
const bad = (error: string, status: number) => json({ ok: false, error }, status);

/** Tipo real por los primeros bytes (no por lo que diga el navegador). */
function imageType(b: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return bad("Origen no permitido.", 403);
  const v = await getViewer();
  if (!v) return bad("Entra a tu cuenta para continuar.", 401);
  const denied = await accessError(v, "nutrition");
  if (denied) return bad(denied, 402);
  // Sin su permiso la foto ni se lee (App Store 5.1.2(i)).
  if (await aiConsentMissing(v, "foto")) return bad(AI_CONSENT_ERROR.foto, 403);
  if (Number(req.headers.get("content-length") ?? 0) > FOTO_MAX_BYTES + 10_000) return bad("Esa foto pesa demasiado. Prueba con otra.", 413);
  const file = (await req.formData().catch(() => null))?.get("foto");
  if (!(file instanceof Blob) || !file.size) return bad(FOTO_FAILED, 400);
  if (file.size > FOTO_MAX_BYTES) return bad("Esa foto pesa demasiado. Prueba con otra.", 413);
  const buf = Buffer.from(await file.arrayBuffer());
  const type = imageType(buf);
  if (!type) return bad("Ese archivo no es una foto que podamos leer. Prueba con otra.", 415);

  const locale = await getLocale(), base = fotoBase(foodDict(locale));
  if (v.demo) {
    if (!memoryRateLimit(`foto:${clientIp(req)}`, 30, 3600_000)) return bad(FOTO_LIMIT, 429);
    const t = tr(locale);
    const demo = JSON.parse(JSON.stringify(FOTO_DEMO), (_, x) => (typeof x === "string" ? t(x) : x));
    return json({ ok: true, ...photoItems(demo, v.country, base) });
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return bad("La lectura de fotos se está configurando. Mientras tanto, busca tu comida.", 503);
  // Primero el tope global: si hoy ya se llegó, no se le gasta una de sus fotos.
  if (!(await takeAiBudget("chat"))) return bad(AI_BUSY_MSG.replace("El coach", "La lectura de fotos"), 503);
  const lim = await hitLimit("comida:foto", v.id);
  if (!lim.ok) { await addAiUsage("chat", {}, { refund: true }); return tooMany(lim); }

  let raw: unknown;
  try {
    const client = new Anthropic({ apiKey: key, timeout: 45_000, maxRetries: 0 });
    const msg = await client.messages.create({
      model: process.env.COACH_MODEL || "claude-sonnet-5-5",
      max_tokens: 3000,
      system: fotoSystem(locale),
      output_config: { format: { type: "json_schema", schema: FOTO_SCHEMA } },
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: type, data: buf.toString("base64") } }, { type: "text", text: "Estima esta comida." }] }],
    });
    // Solo conteos (sin foto ni alimentos): para vigilar el costo por foto.
    console.info(JSON.stringify({ scope: "comida-foto", msg: "tokens", in: msg.usage.input_tokens, out: msg.usage.output_tokens, stop: msg.stop_reason }));
    await addAiUsage("chat", { in: msg.usage.input_tokens, out: msg.usage.output_tokens, cacheRead: msg.usage.cache_read_input_tokens ?? 0, cacheWrite: msg.usage.cache_creation_input_tokens ?? 0 });
    raw = JSON.parse(msg.content.map((c) => (c.type === "text" ? c.text : "")).join(""));
  } catch (e) {
    console.error("[comida-foto]", e instanceof Anthropic.APIError ? `APIError ${e.status}` : e instanceof Error ? e.name : "error");
    if (e instanceof Anthropic.APIError) await addAiUsage("chat", {}, { refund: true });
    return bad(FOTO_FAILED, 502);
  }
  const r = photoItems(raw, v.country, base);
  return r.items.length ? json({ ok: true, ...r }) : bad(FOTO_NO_FOOD, 422);
}
