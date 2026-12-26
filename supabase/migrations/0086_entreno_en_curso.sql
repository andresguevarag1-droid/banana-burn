-- 0086: entreno en curso, respaldado en la nube serie por serie (26 dic 2026).
-- Antes, el avance de un entreno sin terminar vivía solo en el teléfono: si la persona no volvía ese día, cambiaba de
-- navegador (Instagram → Safari) o borraba los datos, se perdía. Aquí queda una fila por entreno abierto, que se borra al
-- guardarlo. Si nadie lo termina, el cron de las 7:00 a. m. lo guarda con las series que sí hizo.
-- Se puede correr más de una vez.
create table if not exists public.workout_drafts (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (char_length(key) <= 140),
  day date not null,
  template text not null check (char_length(template) <= 80),
  title text check (char_length(title) <= 60),
  url text check (char_length(url) <= 300),
  started_at timestamptz not null,
  saved_at timestamptz not null,
  done int not null check (done between 1 and 300),
  total int not null check (total between 1 and 300),
  state jsonb not null check (pg_column_size(state) <= 32768),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index if not exists workout_drafts_updated on public.workout_drafts (updated_at);
alter table public.workout_drafts enable row level security;
drop policy if exists "entreno en curso: cada quien el suyo" on public.workout_drafts;
create policy "entreno en curso: cada quien el suyo" on public.workout_drafts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.workout_drafts from anon;
grant select, insert, update, delete on public.workout_drafts to authenticated, service_role;
comment on table public.workout_drafts is 'Entreno sin terminar, respaldado serie por serie. Se borra al guardar el entreno.';
