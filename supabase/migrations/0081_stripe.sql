-- 0081: Stripe como tercer procesador (tarjetas de fuera de Costa Rica, Apple Pay y Google Pay), cuenta de Atlas Solutions CR LLC.
-- Cobra con nuestro propio motor (como Tilopay): el pago de hoy guarda la tarjeta y el cron cobra las renovaciones.
-- Esta migración solo acepta 'stripe' donde hoy se acepta 'onvo' o 'tilopay'. Sin STRIPE_ENABLED nada cambia.
-- Idempotente: quita y vuelve a poner cada check con su nombre (los automáticos de Postgres se buscan por definición).

do $$
declare r record;
begin
  -- Checks automáticos (sin nombre propio) que limitan el proveedor a onvo/tilopay en estas tablas.
  for r in
    select rel.relname, con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace n on n.oid = rel.relnamespace
    where n.nspname = 'public' and con.contype = 'c'
      and rel.relname in ('card_fingerprints', 'affiliate_commissions', 'charge_keys', 'refund_requests', 'billing_documents', 'billing_consents')
      and pg_get_constraintdef(con.oid) ~ '''tilopay'''
  loop
    execute format('alter table public.%I drop constraint %I', r.relname, r.conname);
  end loop;
end $$;

alter table public.payment_methods drop constraint if exists payment_methods_provider_ok;
alter table public.payment_methods add constraint payment_methods_provider_ok check (provider in ('onvo', 'tilopay', 'stripe'));

alter table public.subscriptions drop constraint if exists subscriptions_provider_ok;
alter table public.subscriptions add constraint subscriptions_provider_ok check (provider in ('onvo', 'tilopay', 'stripe')) not valid;

alter table public.card_fingerprints drop constraint if exists card_fingerprints_provider_ok;
alter table public.card_fingerprints add constraint card_fingerprints_provider_ok check (provider in ('onvo', 'tilopay', 'stripe'));

alter table public.affiliate_commissions drop constraint if exists affiliate_commissions_provider_ok;
alter table public.affiliate_commissions add constraint affiliate_commissions_provider_ok check (provider is null or provider in ('onvo', 'tilopay', 'stripe'));

alter table public.charge_keys drop constraint if exists charge_keys_procesador_ok;
alter table public.charge_keys add constraint charge_keys_procesador_ok check (procesador in ('onvo', 'tilopay', 'stripe'));

alter table public.refund_requests drop constraint if exists refund_requests_provider_ok;
alter table public.refund_requests add constraint refund_requests_provider_ok check (provider in ('onvo', 'tilopay', 'stripe'));

-- Los comprobantes electrónicos de Hacienda son de los cobros en Costa Rica (ONVO/Tilopay). Los de Stripe los cobra la LLC
-- de Estados Unidos: no se encolan (billing.ts), pero el check acepta 'stripe' por si el contador decide emitirlos.
alter table public.billing_documents drop constraint if exists billing_documents_provider_ok;
alter table public.billing_documents add constraint billing_documents_provider_ok check (provider in ('onvo', 'tilopay', 'stripe'));

alter table public.billing_consents drop constraint if exists billing_consents_processor_ok;
alter table public.billing_consents add constraint billing_consents_processor_ok check (processor in ('onvo', 'tilopay', 'stripe'));

-- Renovaciones de Stripe pendientes de cobro (mismo índice que Tilopay en 0042).
create index if not exists subscriptions_stripe_renewal_idx on public.subscriptions (current_period_end)
  where provider = 'stripe' and status in ('active', 'past_due');
