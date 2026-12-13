-- 0082: pruebas gratis de socios (alianza H2U, dic 2026). Ver src/lib/socios.ts.
-- Quien llega con el enlace del socio guarda su tarjeta en Stripe sin cobro (SetupIntent) y tiene 7 días gratis con su
-- suscripción en "trialing". El día 8 el cron de Stripe cobra el primer mes con 50 % y luego renueva al precio normal.
-- Esta tabla guarda una fila por cuenta (una prueba por cuenta) y la huella de la tarjeta (una prueba por tarjeta).
-- Solo el servidor (service_role) la lee y la escribe: RLS activo y sin políticas.

create table if not exists public.partner_trials (
  id bigserial primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  partner text not null,
  subscription_id bigint references public.subscriptions(id) on delete set null,
  setup_intent_id text unique,
  card_fingerprint text,
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  reminder_sent_at timestamptz,
  first_charged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.partner_trials drop constraint if exists partner_trials_partner_ok;
alter table public.partner_trials add constraint partner_trials_partner_ok check (partner in ('h2u'));

-- Una prueba por tarjeta y por socio (la misma tarjeta en otra cuenta no vuelve a tener días gratis).
create unique index if not exists partner_trials_card_once on public.partner_trials (partner, card_fingerprint) where card_fingerprint is not null;
create index if not exists partner_trials_reminder_idx on public.partner_trials (trial_ends_at) where reminder_sent_at is null and first_charged_at is null;

alter table public.partner_trials enable row level security;
revoke all on public.partner_trials from anon, authenticated;
