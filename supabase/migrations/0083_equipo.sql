-- 0083: sello "Equipo Banana Burn" en la comunidad (14 dic 2026).
-- community_flair (0030) devuelve además `team`: true si la persona es parte del equipo (rol coach, support, admin o
-- superadmin). Es información pública a propósito: quien modera o responde en la comunidad se identifica como del equipo.
-- Igual que 0030 en todo lo demás (verificado, nivel de perfil e insignia, con la misma regla de visibilidad).
drop function if exists public.community_flair(uuid[]);
create function public.community_flair(p_ids uuid[])
returns table (user_id uuid, team boolean, verified boolean, tier int, total_xp bigint, featured text, featured_label text, featured_icon text, featured_cover text)
language sql stable security definer set search_path = public as $$
  select p.id, p.role in ('coach', 'support', 'admin', 'superadmin'), public._is_verified(p.id),
    case when vis.ok then coalesce(f.tier, 1)::int end,
    case when vis.ok then (select coalesce(sum(x.xp), 0) from public.xp_events x where x.user_id = p.id)::bigint end,
    case when vis.ok then f.featured end,
    case when vis.ok and (f.featured like 'prog:%' or f.featured like 'reto:%') then
      (select coalesce(case when f.featured like 'prog:%' then nullif(c.reward_title, '') end, c.badge) from public.challenges_catalog c where c.slug = split_part(f.featured, ':', 2)) end,
    case when vis.ok and (f.featured like 'prog:%' or f.featured like 'reto:%') then (select c.icon from public.challenges_catalog c where c.slug = split_part(f.featured, ':', 2)) end,
    case when vis.ok and (f.featured like 'prog:%' or f.featured like 'reto:%') then (select c.cover from public.challenges_catalog c where c.slug = split_part(f.featured, ':', 2)) end
  from public.profiles p
  left join public.profile_flair f on f.user_id = p.id
  cross join lateral (select (p.id = auth.uid() or (p.visibility <> 'privado' and p.share_workouts)) as ok) vis
  where auth.uid() is not null and p.id = any (p_ids[1:100]);
$$;
revoke execute on function public.community_flair(uuid[]) from public, anon;
grant execute on function public.community_flair(uuid[]) to authenticated;
