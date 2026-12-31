-- 0089: bloquear personas en la comunidad (App Store 1.2: contenido de otras personas).
-- Quien bloquea y quien queda bloqueado dejan de verse: publicaciones, comentarios, perfil, Descubrir y rankings; tampoco
-- se pueden seguir, comentar ni dar bananas. El equipo de moderación sigue viendo todo. Aditiva y se puede repetir.
-- El código funciona antes y después de correrla (antes, "Bloquear" avisa que no se pudo y ofrece reportar).
create table if not exists public.user_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index if not exists user_blocks_blocked on public.user_blocks (blocked);
alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from public, anon, authenticated;
grant select on public.user_blocks to authenticated;
-- Cada quien ve solo a quién bloqueó. Nadie puede saber desde aquí quién lo bloqueó.
drop policy if exists "bloqueos: los míos" on public.user_blocks;
create policy "bloqueos: los míos" on public.user_blocks for select to authenticated using (blocker = auth.uid());

/** ¿Hay un bloqueo, en cualquier dirección, entre quien mira y esta persona? */
create or replace function public.is_blocked_between(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_blocks where blocker = auth.uid() and blocked = p_user)
      or exists (select 1 from public.user_blocks where blocker = p_user and blocked = auth.uid());
$$;
revoke all on function public.is_blocked_between(uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid) to authenticated, service_role;

/** Bloquea y corta los seguimientos entre las dos personas. No depende del plan: protegerse no se cobra. */
create or replace function public.block_user(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  if p_user is null or p_user = auth.uid() or not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'persona inválida' using errcode = '22023';
  end if;
  if (select count(*) from public.user_blocks where blocker = auth.uid()) >= 1000 then
    raise exception 'demasiados bloqueos' using errcode = '54000';
  end if;
  insert into public.user_blocks (blocker, blocked) values (auth.uid(), p_user) on conflict do nothing;
  delete from public.follows where (follower = auth.uid() and followee = p_user) or (follower = p_user and followee = auth.uid());
end $$;
revoke all on function public.block_user(uuid) from public, anon;
grant execute on function public.block_user(uuid) to authenticated;

create or replace function public.unblock_user(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  delete from public.user_blocks where blocker = auth.uid() and blocked = p_user;
end $$;
revoke all on function public.unblock_user(uuid) from public, anon;
grant execute on function public.unblock_user(uuid) to authenticated;

/** Mi lista de personas bloqueadas, con el nombre que tenían visible en la comunidad. */
create or replace function public.my_blocks()
returns table (user_id uuid, username text, full_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select b.blocked, p.username, p.full_name, b.created_at
  from public.user_blocks b join public.profiles p on p.id = b.blocked
  where b.blocker = auth.uid()
  order by b.created_at desc;
$$;
revoke all on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

-- ───────────── Dónde se aplica ─────────────
-- Publicaciones, y con ellas sus bananas y comentarios. Igual que en 0014 más la línea del bloqueo.
create or replace function public.can_see_post(p_user uuid, p_visibility text, p_hidden boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then false
    when p_user = auth.uid() then true
    when public.is_blocked_between(p_user) and not public.is_staff() then false
    when p_hidden then public.is_staff()
    when coalesce(public.profile_visibility(p_user), 'privado') = 'privado' then public.is_staff()
    when p_visibility = 'publico' then true
    when p_visibility = 'seguidores' then exists (select 1 from public.follows where follower = auth.uid() and followee = p_user)
    else public.is_staff()
  end;
$$;

-- Comentarios de una persona bloqueada en publicaciones de otras.
drop policy if exists "comments: ver" on public.comments;
create policy "comments: ver" on public.comments for select using (
  (not hidden and not public.is_blocked_between(user_id)
    and exists (select 1 from public.posts p where p.id = post_id and public.can_see_post(p.user_id, p.visibility, p.hidden)))
  or public.is_staff());

drop policy if exists "follows: seguir" on public.follows;
create policy "follows: seguir" on public.follows for insert with check (
  follower = auth.uid() and not public.is_blocked_between(followee)
  and coalesce(public.profile_visibility(followee), 'privado') <> 'privado');

-- Misma vista de 0009 más el bloqueo. Conserva security_barrier (0038) y sigue de solo lectura.
create or replace view public.public_profiles with (security_invoker = false, security_barrier = true) as
  select id, username, full_name, bio, visibility from public.profiles
  where username is not null and (visibility <> 'privado' or id = auth.uid()) and not public.is_blocked_between(id);

-- Perfil, cifras, rankings y Descubrir: las mismas funciones con una condición más.
create or replace function public.community_profile(p_username text)
returns table (id uuid, username text, full_name text, bio text, visibility text, followers bigint, following bigint, i_follow boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.full_name, p.bio, p.visibility,
    (select count(*) from follows f where f.followee = p.id),
    (select count(*) from follows f where f.follower = p.id),
    exists (select 1 from follows f where f.follower = auth.uid() and f.followee = p.id)
  from profiles p
  where auth.uid() is not null and p.username = lower(p_username) and (p.visibility <> 'privado' or p.id = auth.uid())
    and not public.is_blocked_between(p.id);
$$;

create or replace function public.community_profile_stats(p_user uuid)
returns table (workouts_total bigint, workouts_week bigint, prs_total bigint, total_xp bigint, last_days date[])
language sql stable security definer set search_path = public as $$
  with wk as (select * from public._community_week())
  select
    (select count(*) from workouts w where w.user_id = p.id),
    (select count(distinct w.day) from workouts w, wk where w.user_id = p.id and w.day >= wk.d),
    (select count(*) from xp_events x where x.user_id = p.id and x.kind = 'pr'),
    (select coalesce(sum(x.xp), 0) from xp_events x where x.user_id = p.id)::bigint,
    (select coalesce(array_agg(distinct w.day order by w.day desc), '{}') from workouts w where w.user_id = p.id and w.day >= current_date - 60)
  from profiles p
  where auth.uid() is not null and p.id = p_user and not public.is_blocked_between(p.id)
    and (p.id = auth.uid() or (p.share_workouts and (
      p.visibility = 'publico'
      or (p.visibility = 'seguidores' and exists (select 1 from follows f where f.follower = auth.uid() and f.followee = p.id)))));
$$;

create or replace function public.community_board(p_scope text default 'siguiendo')
returns table (user_id uuid, username text, full_name text, workouts bigint, xp bigint, total_xp bigint, pos bigint)
language sql stable security definer set search_path = public as $$
  with wk as (select * from public._community_week()),
  mine as (select country from profiles where id = auth.uid()),
  pool as (
    select p.id, p.username, p.full_name from profiles p
    where auth.uid() is not null and not public.is_blocked_between(p.id) and (
      p.id = auth.uid()
      or (coalesce(p_scope, 'siguiendo') = 'siguiendo'
          and p.visibility <> 'privado' and p.share_workouts
          and exists (select 1 from follows f where f.follower = auth.uid() and f.followee = p.id))
      or (p_scope in ('global', 'pais')
          and p.visibility = 'publico' and p.share_workouts and p.username is not null and p.suspended_at is null
          and (p_scope = 'global' or p.country is not distinct from (select country from mine)))
    )
  ),
  scored as (
    select pool.id, pool.username, pool.full_name,
      (select count(distinct w.day) from workouts w, wk where w.user_id = pool.id and w.day >= wk.d) as workouts,
      (select coalesce(sum(x.xp), 0) from xp_events x, wk where x.user_id = pool.id and x.created_at >= wk.ts)::bigint as xp
    from pool
  ),
  ranked as (
    select s.*, rank() over (order by s.xp desc) as pos from scored s where s.xp > 0 or s.id = auth.uid()
  )
  select r.id, r.username, r.full_name, r.workouts, r.xp,
    (select coalesce(sum(x.xp), 0) from xp_events x where x.user_id = r.id)::bigint,
    r.pos
  from ranked r
  where r.pos <= 50 or r.id = auth.uid()
  order by r.pos, r.username
  limit 51;
$$;

create or replace function public.community_people(p_filter text default 'todos')
returns table (id uuid, username text, full_name text, bio text, same_country boolean, same_goal boolean, active_days bigint, total_xp bigint, followers bigint)
language sql stable security definer set search_path = public as $$
  with mine as (select country, goal_type from profiles where id = auth.uid()),
  people as (
    select p.id, p.username, p.full_name, p.bio, p.share_workouts,
      (p.country is not null and p.country = (select country from mine)) as same_country,
      (p.goal_type = (select goal_type from mine)) as same_goal
    from profiles p
    where auth.uid() is not null and p.id <> auth.uid() and p.username is not null
      and p.visibility = 'publico' and p.suspended_at is null and not public.is_blocked_between(p.id)
      and not exists (select 1 from follows f where f.follower = auth.uid() and f.followee = p.id)
  ),
  scored as (
    select pe.id, pe.username, pe.full_name, pe.bio, pe.same_country, pe.same_goal,
      case when pe.share_workouts then (select count(distinct w.day) from workouts w where w.user_id = pe.id and w.day >= current_date - 14) else 0 end as active_days,
      case when pe.share_workouts then (select coalesce(sum(x.xp), 0) from xp_events x where x.user_id = pe.id)::bigint end as total_xp,
      (select count(*) from follows f where f.followee = pe.id) as followers
    from people pe
  )
  select s.id, s.username, s.full_name, s.bio, s.same_country, s.same_goal, s.active_days, s.total_xp, s.followers
  from scored s
  where case coalesce(p_filter, 'todos')
    when 'cerca' then s.same_country
    when 'objetivo' then s.same_goal
    when 'activos' then s.active_days > 0
    else true end
  order by s.active_days desc, s.followers desc, s.username
  limit 24;
$$;

create or replace function public.weekly_leaderboard()
returns table (user_id uuid, username text, full_name text, workouts bigint, xp bigint)
language sql stable security definer set search_path = public as $$
  with me as (
    select coalesce((select np.timezone from notification_prefs np where np.user_id = auth.uid() and np.timezone is not null
                       and exists (select 1 from pg_timezone_names z where z.name = np.timezone)), 'America/Costa_Rica') as tz
  ), wk as (
    -- Lunes 00:00 en la zona de quien mira: como fecha (workouts.day es fecha local) y como instante (xp_events.created_at).
    select date_trunc('week', now() at time zone me.tz)::date as d,
           (date_trunc('week', now() at time zone me.tz) at time zone me.tz) as ts
    from me
  ), circle as (select auth.uid() as id union select followee from follows where follower = auth.uid())
  select p.id, p.username, p.full_name,
    (select count(distinct w.day) from workouts w, wk where w.user_id = p.id and w.day >= wk.d),
    (select coalesce(sum(x.xp), 0) from xp_events x, wk where x.user_id = p.id and x.created_at >= wk.ts)
  from profiles p join circle c on c.id = p.id
  where auth.uid() is not null and not public.is_blocked_between(p.id) and (p.id = auth.uid() or (p.visibility <> 'privado' and p.share_workouts))
  order by 5 desc limit 50;
$$;

create or replace function public.run_weekly_board()
returns table (pos int, name text, km numeric, me boolean)
language plpgsql stable security definer set search_path = public as $$
declare mon date := date_trunc('week', (now() at time zone 'America/Costa_Rica'))::date;
begin
  if auth.uid() is null or not exists (select 1 from public.run_board b where b.user_id = auth.uid()) then return; end if;
  return query
    select (row_number() over (order by sum(r.distance_m) desc, b.created_at))::int,
           coalesce(nullif(p.username, ''), nullif(split_part(coalesce(p.full_name, ''), ' ', 1), ''), 'Corredor')::text,
           round(sum(r.distance_m) / 1000.0, 1), b.user_id = auth.uid()
      from public.run_board b
      join public.runs r on r.user_id = b.user_id and r.day between mon and mon + 6
      left join public.profiles p on p.id = b.user_id
     where not public.is_blocked_between(b.user_id)
     group by b.user_id, b.created_at, p.username, p.full_name
     order by 1
     limit 50;
end $$;
