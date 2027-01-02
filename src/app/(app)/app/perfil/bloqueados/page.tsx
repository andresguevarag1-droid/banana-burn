import Link from "next/link";
import { getViewer } from "@/lib/supabase/server";
import { getBlocked } from "@/lib/community";
import { getT } from "@/lib/i18n/server";
import { ArrowLeft } from "@/components/icons";
import { Avatar } from "@/components/community/avatar";
import { UnblockButton } from "@/components/community/block";

export const generateMetadata = async () => ({ title: (await getT())("Personas bloqueadas") });

export default async function Bloqueados() {
  const v = (await getViewer())!;
  const t = await getT();
  const { ready, list } = await getBlocked(v);
  return (
    <div className="max-w-2xl space-y-5 animate-enter">
      <Link href="/app/perfil#comunidad" className="tap inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />{t("Mi perfil")}</Link>
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{t("Personas bloqueadas")}</h1>
        <p className="mt-1 text-sm text-muted text-pretty">{t("No ven lo que publicas y tú no ves lo que publican. Si desbloqueas a alguien, no vuelven a seguirse solos.")}</p>
      </header>
      {list.length > 0 ? (
        <ul className="card divide-y divide-line px-4">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-3">
              <Avatar name={p.name} />
              <span className="min-w-0 flex-1"><span className="block break-words font-bold leading-tight text-ink">{p.name}</span>{p.username && <span className="block truncate text-xs text-faint">@{p.username}</span>}</span>
              <UnblockButton userId={p.id} name={p.name} />
            </li>
          ))}
        </ul>
      ) : <p className="card p-5 text-sm text-body">{t(ready ? "No has bloqueado a nadie. Puedes hacerlo desde el perfil, una publicación o un comentario de esa persona." : "No pudimos cargar tu lista. Intenta de nuevo en un momento.")}</p>}
      <section className="card p-5" aria-labelledby="ayuda-comunidad">
        <h2 id="ayuda-comunidad" className="font-extrabold text-ink">{t("¿Alguien te molesta?")}</h2>
        <p className="mt-1 text-sm text-muted text-pretty">{t("Reporta su perfil, publicación o comentario y el equipo lo revisa. También puedes escribirnos.")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/app/soporte" className="btn-primary h-11 px-5 text-sm">{t("Contactar a soporte")}</Link>
          <a href="mailto:hola@bananaburn.app" className="btn-ghost h-11 px-5 text-sm">hola@bananaburn.app</a>
        </div>
      </section>
    </div>
  );
}
