-- 0079 (#357): garantía de 7 días. Idempotente. Correr antes del martes 1 de diciembre de 2026 (00:00 de Costa Rica).
--   Desde el 1 dic no hay prueba gratis: la cuenta nueva paga el primer mes (50 %) o el año al dejar la tarjeta. A cambio,
--   durante los 7 días siguientes a ese primer cobro puede pedir su devolución desde Mi plan: el plan se corta en el momento
--   y queda aquí la solicitud. El dinero lo devuelve el equipo a mano en el panel del procesador y la marca como reembolsada
--   en /admin/pagos. Una garantía por cuenta (índice único).
--   La escribe solo el servidor (service_role, garantia-server.ts). La persona lee la suya; el staff, todas.
--   Si no se corre: el botón "Pedir mi devolución" responde "No pudimos registrar tu solicitud" y no corta nada.

create table if not exists public.refund_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription_id bigint references public.subscriptions(id) on delete set null,
  provider text not null check (provider in ('onvo', 'tilopay')),
  reference text check (char_length(reference) <= 200),
  plan text not null check (plan in ('entreno', 'completo')),
  billing text not null check (billing in ('mes', 'anual')),
  amount_minor integer not null check (amount_minor > 0),
  paid_at timestamptz not null,
  reason text check (char_length(reason) <= 300),
  requested_at timestamptz not null default now(),
  status text not null default 'pendiente' check (status in ('pendiente', 'reembolsado', 'rechazado')),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  note text check (char_length(note) <= 300),
  check ((status = 'pendiente') = (resolved_at is null))
);
create unique index if not exists refund_requests_one_per_user on public.refund_requests (user_id);
create index if not exists refund_requests_pending_idx on public.refund_requests (requested_at desc) where status = 'pendiente';

alter table public.refund_requests enable row level security;
revoke all on public.refund_requests from public, anon, authenticated;
grant select on public.refund_requests to authenticated;
grant all on public.refund_requests to service_role;
drop policy if exists "garantia: leer la propia" on public.refund_requests;
create policy "garantia: leer la propia" on public.refund_requests for select to authenticated using (user_id = auth.uid() or public.is_staff());
