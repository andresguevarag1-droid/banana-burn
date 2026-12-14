import Image from "next/image";
import Link from "next/link";
import { requireSection } from "@/lib/admin-auth";
import { adminClient } from "@/lib/supabase/admin";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { DemoNotice, Field, Notice, PageHeader, SubTabs, fmtDateTime, inputSm, link, panel, textareaSm } from "@/components/admin/ui";
import { POST_TAGS } from "@/lib/community-view";
import { publishAsCoach } from "../../actions";

export const metadata = { title: "Publicar como Coach Banana" };

type Recent = { id: number; body: string | null; created_at: string; hidden: boolean };

/** Últimas publicaciones de la cuenta oficial, para no repetir y ver qué salió. */
async function recentCoachPosts(): Promise<{ ready: boolean; posts: Recent[] }> {
  try {
    const db = adminClient();
    if (!db) return { ready: false, posts: [] };
    const { data: coach } = await db.from("profiles").select("id").eq("username", "coachbanana").maybeSingle();
    if (!coach) return { ready: false, posts: [] };
    const { data } = await db.from("posts").select("id,body,created_at,hidden").eq("user_id", coach.id).order("created_at", { ascending: false }).limit(8);
    return { ready: true, posts: (data ?? []) as Recent[] };
  } catch {
    return { ready: false, posts: [] };
  }
}

export default async function CoachPublish() {
  const v = await requireSection("comunidad");
  const { ready, posts } = v.demo ? { ready: true, posts: [] as Recent[] } : await recentCoachPosts();
  return (
    <div className="space-y-5">
      <PageHeader title="Publicar como Coach Banana" desc="La cuenta oficial de la comunidad. Lleva el sello Equipo y cada publicación sale solo cuando alguien del equipo toca Publicar." />
      <SubTabs label="Comunidad" items={[{ href: "/admin/comunidad", label: "Reportes", current: false }, { href: "/admin/comunidad/coach", label: "Coach Banana", current: true }]} />
      {v.demo && <DemoNotice what="las publicaciones" />}
      {!ready && <Notice tone="warn" title="Falta preparar la cuenta">Entra una vez a la app con theatlasresources@gmail.com y luego corre la migración 0084_coach_banana.sql en Supabase.</Notice>}

      <div className="grid items-start gap-3 lg:grid-cols-5">
        <section aria-labelledby="nuevo" className={`${panel} space-y-4 p-4 sm:p-5 lg:col-span-3`}>
          <div className="flex items-center gap-3">
            <span aria-hidden className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-2xl bg-banana"><Image src="/brand/mascota.jpg" alt="" width={48} height={48} className="size-12 object-cover" /></span>
            <div className="min-w-0">
              <h2 id="nuevo" className="flex flex-wrap items-center gap-2 text-base font-bold text-ink">Coach Banana <span className="chip h-6 bg-ink px-2 text-[11px] text-white">Equipo</span></h2>
              <p className="text-sm text-muted">@coachbanana</p>
            </div>
          </div>
          <ActionForm action={publishAsCoach} resetOnSuccess className="space-y-3">
            <Field label="Texto" htmlFor="coach-body" hint="Tono de Coach Banana: cercano, con tú, sin promesas de kilos ni antes y después.">
              <textarea id="coach-body" name="body" required minLength={2} maxLength={2000} rows={6} className={`${textareaSm} w-full`} placeholder="Reto de la semana: 3 entrenos de 12 minutos. ¿Quién se apunta?" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tipo" htmlFor="coach-tag">
                <select id="coach-tag" name="tag" defaultValue="ninguno" className={`${inputSm} w-full`}>
                  <option value="ninguno">Sin etiqueta</option>
                  {POST_TAGS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </Field>
              <Field label="Quién lo ve" htmlFor="coach-vis">
                <select id="coach-vis" name="visibility" defaultValue="publico" className={`${inputSm} w-full`}>
                  <option value="publico">Toda la comunidad</option>
                  <option value="seguidores">Solo seguidores</option>
                </select>
              </Field>
            </div>
            <div className="flex justify-end"><Submit pendingText="Publicando…">Publicar como Coach Banana</Submit></div>
          </ActionForm>
        </section>

        <section aria-labelledby="recientes" className={`${panel} space-y-3 p-4 sm:p-5 lg:col-span-2`}>
          <h2 id="recientes" className="text-base font-bold text-ink">Últimas publicaciones</h2>
          {posts.length === 0 ? <p className="text-sm text-muted">Todavía no publica nada.</p> : (
            <ul className="space-y-2">
              {posts.map((p) => (
                <li key={p.id} className="rounded-xl bg-paper/60 p-3">
                  <p className="line-clamp-3 text-sm text-ink whitespace-pre-line break-words">{p.body}</p>
                  <p className="mt-1 text-xs text-muted tabular-nums">{fmtDateTime(p.created_at)}{p.hidden ? " · Oculta" : ""}</p>
                </li>
              ))}
            </ul>
          )}
          <Link href="/app/comunidad" className={`inline-block text-sm ${link}`}>Ver la comunidad</Link>
        </section>
      </div>
    </div>
  );
}
