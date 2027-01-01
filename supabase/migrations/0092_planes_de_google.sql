-- 0092: planes comprados con Google Play en la app de Android. Aditiva y repetible: se puede correr varias veces.
-- Igual que los de Apple (0091): una fila más de `subscriptions` (provider = 'google'), y lo cobra, renueva, cancela y devuelve
-- Google. A propósito NO se agrega 'google' a payment_methods, charge_keys, refund_requests, billing_documents,
-- billing_consents, card_fingerprints ni affiliate_commissions: así la base rechaza cobrarlo o devolverlo como si fuera de la web.

alter table public.subscriptions drop constraint if exists subscriptions_provider_ok;
alter table public.subscriptions add constraint subscriptions_provider_ok check (provider in ('onvo', 'tilopay', 'stripe', 'apple', 'google')) not valid;

-- Su identificador lleva prefijo propio, como el de Apple ("apl:").
alter table public.subscriptions drop constraint if exists subscriptions_google_id_ok;
alter table public.subscriptions add constraint subscriptions_google_id_ok
  check ((provider = 'google') = (coalesce(provider_subscription_id, '') like 'gpl:%')) not valid;
