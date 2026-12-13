// Embudo (5 nov): de 21 que terminaron la bienvenida, 11 llegaron a Hoy y nunca abrieron el entreno. Al terminar la
// bienvenida ya no van a Hoy: se les pregunta "¿Entrenamos ahora?". Sí en casa, sí en el gym, o "ahora no" con la hora del
// recordatorio, para que nadie se vaya sin decidir.
import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { isDemoMode } from "@/lib/env";
import { necesitaClave } from "@/lib/registro-sin-clave";
import { NowOrLater } from "./now-or-later";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Tu primer entreno") };
}

export default async function PrimerEntreno({ searchParams }: { searchParams: Promise<{ pago?: string; prueba?: string }> }) {
  const sp = await searchParams;
  const paid = sp.pago === "1";
  // 0082: empezó los días gratis de un socio (H2U): confirma que hoy no se cobró nada.
  const trial = sp.prueba === "1";
  // REGISTRO_SIN_CLAVE: la cuenta se creó solo con el correo. Se le pide la contraseña aquí, con la sesión abierta.
  // En modo demo no hay Supabase: la pantalla se muestra sin pedir contraseña.
  const data = isDemoMode ? { user: null } : (await (await createClient()).auth.getUser()).data;
  const sinClave = necesitaClave(data.user?.user_metadata);
  // #357: viene de pagar en la bienvenida: confirma el pago antes de preguntar si entrena ahora.
  return <NowOrLater paid={paid} trial={trial} clavePara={sinClave ? data.user?.email ?? null : null} />;
}
