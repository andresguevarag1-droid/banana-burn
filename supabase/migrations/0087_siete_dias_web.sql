-- 0087: 7 días gratis para toda cuenta nueva (decisión del dueño, 30 dic 2026). Ver src/lib/socios.ts (socio "web").
-- Usa la misma prueba con tarjeta guardada en Stripe de 0082. Se corre ANTES de publicar el código. Se puede repetir.

-- 1) La prueba de la web se guarda en la misma tabla que la de H2U.
alter table public.partner_trials drop constraint if exists partner_trials_partner_ok;
alter table public.partner_trials add constraint partner_trials_partner_ok check (partner in ('h2u', 'web'));

-- 2) Una prueba por tarjeta en total: quien ya la usó con H2U no la repite por la web, ni al revés.
create unique index if not exists partner_trials_card_any on public.partner_trials (card_fingerprint) where card_fingerprint is not null;

-- 3) "7 días con todo incluido" también en la base: con el plan Entreno, la nutrición se abre mientras dura la prueba.
create or replace function public._has_nutrition_access(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and (
    now() < public._beta_ends_at()
    or exists (
      select 1 from public.profiles p where p.id = p_user and (
        p.role::text in ('coach','support','admin','superadmin')
        or p.plan in ('completo','pro')))
    or exists (
      select 1 from public.comp_grants g where g.user_id = p_user and g.revoked_at is null and g.starts_at <= now() and g.expires_at > now()
        and (g.plan = 'completo' or g.source = 'cortesia'))
    or exists (
      select 1 from public.subscriptions s where s.user_id = p_user and s.status = 'trialing' and s.current_period_end > now())
    or public._trial_live(p_user)
  );
$$;
revoke all on function public._has_nutrition_access(uuid) from public, anon, authenticated;
