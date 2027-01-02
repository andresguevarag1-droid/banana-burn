import Link from "next/link";
import { MonkeyBanana } from "@/components/icons";
import { getT } from "@/lib/i18n/server";

/**
 * Dentro de la app: un reto, perfil, ejercicio o enlace que ya no existe. Las páginas de /app la devuelven con
 * `return <NoDisponible />` y NO llaman a notFound(): con el layout de la app, después de un notFound() cualquier toque
 * (el menú, un refresco) tumba el router de Next (error 310 de React) y deja la pantalla en "Application error".
 */
export async function NoDisponible() {
  const t = await getT();
  return (
    <div className="mx-auto w-full max-w-sm py-10 text-center animate-rise">
      <span className="mx-auto grid size-24 place-items-center rounded-[2rem] bg-banana-soft text-banana-ink"><MonkeyBanana className="size-16" /></span>
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-ink text-balance">{t("Esta página ya no está disponible")}</h1>
      <p className="mt-2 text-muted text-pretty">{t("El enlace cambió o el contenido se retiró. Tu plan y tu progreso siguen guardados.")}</p>
      <Link href="/app" className="btn-primary mt-6 h-13 w-full">{t("Volver a Hoy")}</Link>
    </div>
  );
}
