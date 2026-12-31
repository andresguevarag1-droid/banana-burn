-- 0088: permiso para enviar datos al proveedor externo del Coach y de la foto de comida (App Store 5.1.2(i)).
-- Una fila por persona y función: cuándo aceptó y cuándo lo retiró. Aditiva y se puede repetir. El código funciona antes
-- y después de correrla (sin la tabla, el permiso vive en una cookie de este dispositivo). Ver src/lib/permiso-ia-server.ts.
create table if not exists public.ai_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('coach', 'foto')),
  granted_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.ai_consents enable row level security;
revoke all on public.ai_consents from public, anon, authenticated;
grant select on public.ai_consents to authenticated;
drop policy if exists "permiso de datos: propio" on public.ai_consents;
create policy "permiso de datos: propio" on public.ai_consents for select to authenticated using (user_id = auth.uid());

-- Solo se escribe por aquí: la fecha la pone la base, no el navegador.
create or replace function public.set_ai_consent(p_kind text, p_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('coach', 'foto') or p_ok is null then raise exception 'permiso inválido' using errcode = '22023'; end if;
  insert into public.ai_consents as c (user_id, kind, granted_at, revoked_at)
  values (auth.uid(), p_kind, case when p_ok then now() end, case when p_ok then null else now() end)
  on conflict (user_id, kind) do update set
    granted_at = case when p_ok then now() else c.granted_at end,
    revoked_at = case when p_ok then null else now() end,
    updated_at = now();
end $$;
revoke all on function public.set_ai_consent(text, boolean) from public, anon;
grant execute on function public.set_ai_consent(text, boolean) to authenticated;
