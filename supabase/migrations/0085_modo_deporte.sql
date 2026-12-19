-- 0085: Modo deporte (19 dic 2026). Idempotente: se puede correr más de una vez. Requiere 0048 y 0080 (temporadas).
--
-- Las temporadas dejan de tener fechas. Quien tiene un plan pagado suma el Modo deporte (Running, Raquetas, Cross o Quema)
-- por US$2.99 al mes, cobrado con la tarjeta que ya guardó, cuando quiera. Su rutina gira alrededor del deporte en ciclos
-- de 8 semanas que empiezan el día que lo activa (y el ciclo siguiente, el día que lo empieza). Cancela cuando quiera: sigue
-- hasta el fin del mes pagado.
--
-- Qué hace:
--   1. sport_modes: una fila por persona (deporte elegido, estado, mes pagado, reintentos y la autorización del cobro).
--      Solo el servidor escribe (service_role); cada persona lee la suya.
--   2. Regalo: quienes ya pagaban el plan antes de este cambio tenían la Temporada 2 incluida. Conservan un Modo deporte
--      sin costo (source = 'regalo', sin deporte elegido todavía).
--   3. program_start: en el contenido de la Temporada 2 (temporada-<deporte>-2) el inicio es el del Modo deporte de la
--      persona, no la fecha oficial; y sin Modo deporte vivo de ese deporte no se puede empezar.

-- ───────────── 1. Modo deporte ─────────────
create table if not exists public.sport_modes (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  sport text check (sport in ('running', 'raquetas', 'cross', 'quema')),
  status text not null default 'activo' check (status in ('activo', 'past_due', 'cancelado')),
  source text not null check (source in ('stripe', 'regalo')),
  price_minor int not null default 0 check (price_minor between 0 and 100000),
  started_on date,
  cycle int not null default 1 check (cycle between 1 and 1000),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  renewal_attempts int not null default 0 check (renewal_attempts between 0 and 10),
  next_renewal_attempt_at timestamptz,
  last_order text check (last_order is null or char_length(last_order) <= 120),
  last_error text check (last_error is null or char_length(last_error) <= 300),
  consent jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (source = 'regalo' or current_period_end is not null)
);
create index if not exists sport_modes_due on public.sport_modes (current_period_end) where status in ('activo', 'past_due') and source = 'stripe';
alter table public.sport_modes enable row level security;
drop policy if exists "modo deporte: cada quien lee el suyo" on public.sport_modes;
create policy "modo deporte: cada quien lee el suyo" on public.sport_modes for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.sport_modes from anon, authenticated;
grant select on public.sport_modes to authenticated;

-- ───────────── 2. Regalo para quienes ya pagaban ─────────────
insert into public.sport_modes (user_id, source, status)
select distinct s.user_id, 'regalo', 'activo'
from public.subscriptions s
where s.status = 'active' and s.created_at < '2026-12-20'::timestamptz
on conflict (user_id) do nothing;

-- ───────────── 3. program_start con el Modo deporte ─────────────
create or replace function public.program_start(p_slug text, p_day date, p_pause_current boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); c record; cur public.user_programs%rowtype; other public.user_programs%rowtype; s public.seasons%rowtype; md public.sport_modes%rowtype; v_start date;
begin
  if v_uid is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_day is null or not public._is_today_somewhere(p_day) then raise exception 'Fecha inválida' using errcode = '22023'; end if;
  select slug, kind, status, price_usd into c from public.challenges_catalog where slug = p_slug;
  if not found or c.kind <> 'programa' then raise exception 'Programa inválido' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('bb:programas:' || v_uid::text, 0));
  select * into cur from public.user_programs where user_id = v_uid and slug = p_slug;
  if c.status <> 'publicado' and cur.id is null and not (c.status = 'oculto' and public._owns_challenge(v_uid, p_slug)) then raise exception 'Este programa ya no está disponible' using errcode = '22023'; end if;
  if not public._has_app_access(v_uid) then raise exception 'Sin plan activo' using errcode = '42501'; end if;
  if c.price_usd > 0 and not public._owns_challenge(v_uid, p_slug) then raise exception 'Compra este programa para empezarlo' using errcode = '42501'; end if;
  if not exists (select 1 from public.program_sessions where slug = p_slug) then raise exception 'Este programa todavía no tiene sesiones' using errcode = 'P0001'; end if;
  select * into s from public.seasons where slug = p_slug;

  -- 0085: el contenido de la Temporada 2 es el del Modo deporte. Sin fechas: empieza el día del Modo deporte de la persona.
  if s.slug is not null and s.number >= 2 then
    select * into md from public.sport_modes where user_id = v_uid and status in ('activo', 'past_due') and p_slug = 'temporada-' || sport || '-2';
    if md.id is null then raise exception 'Activa el Modo deporte para empezar' using errcode = '42501'; end if;
    v_start := coalesce(md.started_on, p_day);
    if cur.id is not null and cur.status = 'activo' then return 'activo'; end if;
    for other in select * from public.user_programs where user_id = v_uid and status = 'activo' and slug <> p_slug loop
      if not coalesce(p_pause_current, false) then raise exception 'Ya tienes un programa activo' using errcode = 'P0001'; end if;
      update public.user_programs set status = 'pausado', paused_on = greatest(p_day, other.started_on), updated_at = now() where id = other.id;
    end loop;
    if cur.id is null then
      insert into public.user_programs (user_id, slug, status, started_on) values (v_uid, p_slug, 'activo', v_start);
      return 'empezado';
    end if;
    update public.user_programs set status = 'activo', started_on = v_start, paused_on = null, paused_days = 0, completed_at = null, updated_at = now() where id = cur.id;
    return 'reanudado';
  end if;

  -- 0048: una temporada terminada no se empieza ni se repite.
  if s.slug is not null and p_day > s.ends_on then raise exception 'Esta temporada ya terminó' using errcode = 'P0001'; end if;
  if s.slug is not null and cur.status = 'completado' then raise exception 'Esta temporada no se repite' using errcode = 'P0001'; end if;
  if cur.id is not null and cur.status = 'activo' then return 'activo'; end if;
  for other in select * from public.user_programs where user_id = v_uid and status = 'activo' and slug <> p_slug loop
    if not coalesce(p_pause_current, false) then raise exception 'Ya tienes un programa activo' using errcode = 'P0001'; end if;
    update public.user_programs set status = 'pausado', paused_on = greatest(p_day, other.started_on), updated_at = now() where id = other.id;
  end loop;
  if s.slug is not null then
    -- La semana de una temporada sigue el calendario oficial: inicio = fecha oficial y sin días en pausa.
    if cur.id is null then
      insert into public.user_programs (user_id, slug, status, started_on) values (v_uid, p_slug, 'activo', s.starts_on);
      return 'empezado';
    end if;
    update public.user_programs set status = 'activo', started_on = s.starts_on, paused_on = null, paused_days = 0, completed_at = null, updated_at = now() where id = cur.id;
    return 'reanudado';
  end if;
  if cur.id is null then
    insert into public.user_programs (user_id, slug, status, started_on) values (v_uid, p_slug, 'activo', p_day);
    return 'empezado';
  elsif cur.status = 'pausado' then
    update public.user_programs set status = 'activo', paused_days = least(3650, paused_days + greatest(0, p_day - coalesce(paused_on, p_day))), paused_on = null, updated_at = now() where id = cur.id;
    return 'reanudado';
  end if;
  update public.user_programs set status = 'activo', started_on = p_day, paused_on = null, paused_days = 0, completed_at = null, updated_at = now() where id = cur.id;
  return 'reiniciado';
end $$;
revoke execute on function public.program_start(text, date, boolean) from public, anon;
grant execute on function public.program_start(text, date, boolean) to authenticated;
