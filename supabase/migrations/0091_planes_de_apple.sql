-- 0091: planes comprados con Apple en la app de iPhone. Aditiva y repetible: se puede correr varias veces.
-- Un plan de Apple es una fila más de `subscriptions` (provider = 'apple'), así que el acceso sale de la misma regla que un
-- plan de la web. Lo cobra, renueva, cancela y devuelve Apple; aquí solo se guarda su estado.
-- A propósito NO se agrega 'apple' a payment_methods, charge_keys, refund_requests, billing_documents, billing_consents,
-- card_fingerprints ni affiliate_commissions: esas tablas son de los cobros propios, y así la base rechaza cualquier intento
-- de cobrar, devolver o comisionar un plan de Apple como si fuera de la web.

alter table public.subscriptions drop constraint if exists subscriptions_provider_ok;
alter table public.subscriptions add constraint subscriptions_provider_ok check (provider in ('onvo', 'tilopay', 'stripe', 'apple')) not valid;

-- Su identificador lleva prefijo propio (como "str:" o "tlp:"): nunca se confunde con el de otro procesador.
-- provider_subscription_id ya es único: una compra de Apple solo puede estar en una cuenta.
alter table public.subscriptions drop constraint if exists subscriptions_apple_id_ok;
alter table public.subscriptions add constraint subscriptions_apple_id_ok
  check ((provider = 'apple') = (coalesce(provider_subscription_id, '') like 'apl:%')) not valid;
