-- Crear el superusuario inicial de Mapa seguro ZMG / EDUNEX.
-- Recomendado: ejecutar en Supabase SQL Editor con pgcrypto habilitado.
-- Cambia la contraseña inmediatamente después del primer acceso.
-- Esta semilla usa "josuecruz" como identificador de login, pero Auth espera
-- normalmente un email válido; por eso se usa josuecruz@mapasegurozmg.local.

create extension if not exists pgcrypto;

do $$
declare
  admin_id uuid;
  admin_email text := 'josuecruz@mapasegurozmg.local';
begin
  select id into admin_id from auth.users where email = admin_email;

  if admin_id is null then
    admin_id := gen_random_uuid();
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token
    ) values (
      admin_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      admin_email,
      crypt('SuperAdmin_GDL_2026*', gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"username":"josuecruz","name":"Super Admin"}'::jsonb,
      now(), now(), ''
    );
  end if;

  insert into public.users (id, role, is_suspended)
  values (admin_id, 'ADMIN'::public.user_role, false)
  on conflict (id) do update
    set role = 'ADMIN'::public.user_role, is_suspended = false;
end $$;

-- Verificación: no devuelve la contraseña.
select id, email, raw_user_meta_data->>'username' as username
from auth.users
where email = 'josuecruz@mapasegurozmg.local';
