// Borrado de cuentas (derecho de supresión). Una sola secuencia para el usuario (/api/cuenta/borrar) y el panel.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { detachPaymentMethod as stripeDetach } from "@/lib/stripe";

const BUCKET = "progreso";
const ID_BUCKET = "identidad";

export type DeleteResult = { ok: true } | { ok: false; status: number; error: string; step: "photos" | "auth" };

/**
 * Orden (si un paso falla, no se sigue):
 *  1. Quita su tarjeta en Stripe. Los cobros los hace nuestro motor desde la base: sus filas caen en cascada y no se cobra más.
 *  2. Borra todas sus fotos de Storage (carpeta `${uid}/` en 'progreso' y en 'identidad'): Storage no se borra en cascada.
 *  3. Quita datos personales de lo que no cae en cascada (scrub_deleted_user: cuerpo de webhooks, extractos de reportes).
 *  4. Borra el usuario en Auth; las tablas públicas caen en cascada (payment_events conserva el registro contable con user_id nulo).
 * `admin` debe ser el cliente con service_role.
 */
export async function deleteAccountData(admin: SupabaseClient, userId: string, scope = "cuenta"): Promise<DeleteResult> {
  // 1) Tarjeta guardada (0026): se desconecta en Stripe. Si no responde, se sigue: sin cuenta ni cobro programado nadie la
  //    vuelve a usar.
  const { data: card } = await admin.from("payment_methods").select("provider,provider_payment_method_id,status").eq("user_id", userId).maybeSingle();
  if (card?.provider === "stripe" && card.status === "active" && card.provider_payment_method_id) {
    await stripeDetach(card.provider_payment_method_id as string).catch(() => console.error(JSON.stringify({ scope, msg: "no se pudo desconectar la tarjeta en Stripe antes de borrar", userId })));
  }

  // 2) Fotos de progreso (paginado).
  try {
    for (let guard = 0; guard < 50; guard++) {
      const { data: files, error } = await admin.storage.from(BUCKET).list(userId, { limit: 100 });
      if (error) throw error;
      if (!files?.length) break;
      const { error: rmErr } = await admin.storage.from(BUCKET).remove(files.map((f) => `${userId}/${f.name}`));
      if (rmErr) throw rmErr;
      if (files.length < 100) break;
    }
  } catch {
    console.error(JSON.stringify({ scope, msg: "no se pudieron borrar las fotos", userId }));
    return { ok: false, status: 500, step: "photos", error: "No pudimos borrar las fotos. Intenta de nuevo o escríbenos a hola@bananaburn.app." };
  }

  // 2b) Fotos de verificación de identidad (bucket privado 'identidad', 0030). Documentos de identidad: no se sigue sin borrarlas.
  try {
    for (let guard = 0; guard < 5; guard++) {
      const { data: files, error } = await admin.storage.from(ID_BUCKET).list(userId, { limit: 100 });
      if (error) { if (/not found/i.test(error.message ?? "")) break; throw error; }
      if (!files?.length) break;
      const { error: rmErr } = await admin.storage.from(ID_BUCKET).remove(files.map((f) => `${userId}/${f.name}`));
      if (rmErr) throw rmErr;
      if (files.length < 100) break;
    }
  } catch {
    console.error(JSON.stringify({ scope, msg: "no se pudieron borrar las fotos de identidad", userId }));
    return { ok: false, status: 500, step: "photos", error: "No pudimos borrar las fotos de tu verificación. Intenta de nuevo o escríbenos a hola@bananaburn.app." };
  }

  // 2c) Capturas de soporte (bucket privado 'soporte', 0034). Los casos se borran en cascada; las capturas, aquí.
  //     Si falla no se detiene el borrado: quedan en una carpeta sin dueño que nadie puede leer (solo service_role).
  try {
    for (let guard = 0; guard < 5; guard++) {
      const { data: files, error } = await admin.storage.from("soporte").list(userId, { limit: 100 });
      if (error || !files?.length) break;
      const { error: rmErr } = await admin.storage.from("soporte").remove(files.map((f) => `${userId}/${f.name}`));
      if (rmErr || files.length < 100) break;
    }
  } catch {
    console.error(JSON.stringify({ scope, msg: "no se pudieron borrar las capturas de soporte", userId }));
  }

  // 3) Lo que sobrevive a la cascada (registro contable y moderación) se queda sin datos personales (0023).
  //    Si la función aún no existe en la base, se sigue: borrar la cuenta pesa más que este paso.
  try {
    const { error: scrubErr } = await admin.rpc("scrub_deleted_user", { p_user: userId });
    if (scrubErr) console.error(JSON.stringify({ scope, msg: "scrub_deleted_user falló", userId, code: scrubErr.code ?? null }));
  } catch {
    console.error(JSON.stringify({ scope, msg: "scrub_deleted_user falló", userId }));
  }

  // 4) Cuenta y datos en cascada.
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    console.error(JSON.stringify({ scope, msg: "deleteUser falló", userId, code: error.status ?? null }));
    return { ok: false, status: 500, step: "auth", error: "No se pudo borrar la cuenta." };
  }
  return { ok: true };
}
