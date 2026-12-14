-- 0084: cuenta oficial "Coach Banana" (14 dic 2026).
-- Es la cuenta de theatlasresources@gmail.com: Andrés entra con ese correo para usarla a mano, y el equipo publica
-- como Coach Banana desde /admin/comunidad/coach (cada publicación la aprueba una persona).
-- Rol 'coach': lleva el sello "Equipo" (0083) y no puede administrar pagos ni roles.
-- Si la cuenta todavía no existe, no hace nada: créala entrando a la app con ese correo y vuelve a correr esto.
do $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = 'theatlasresources@gmail.com' limit 1;
  if v_id is null then
    raise notice 'No existe una cuenta con theatlasresources@gmail.com: créala y vuelve a correr esta migración.';
    return;
  end if;
  -- Libera el usuario "coachbanana" si alguien más lo tomara (no debería).
  update public.profiles set username = null where username = 'coachbanana' and id <> v_id;
  update public.profiles
     set role = 'coach',
         full_name = 'Coach Banana',
         username = 'coachbanana',
         bio = 'El coach oficial de Banana Burn. Tips de entreno, retos y respuestas a la tropa.',
         visibility = 'publico'
   where id = v_id;
end $$;
