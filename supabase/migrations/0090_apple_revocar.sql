-- 0090: llave para desconectar "Continuar con Apple" al borrar la cuenta (App Store 5.1.1(v)).
-- Un refresh token de Apple por persona. Solo lo lee y escribe el servidor (service_role); cae en cascada con la cuenta.
-- Aditiva y se puede repetir. El código funciona antes y después de correrla. Ver src/lib/apple-revoke.ts.
create table if not exists public.apple_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null check (char_length(refresh_token) between 10 and 4096),
  updated_at timestamptz not null default now()
);
alter table public.apple_tokens enable row level security;
revoke all on public.apple_tokens from public, anon, authenticated;
grant select, insert, update, delete on public.apple_tokens to service_role;
