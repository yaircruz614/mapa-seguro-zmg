-- Corrección idempotente de firma RPC y exposición PostgREST para vinculación y confirmación
-- de perfiles dependientes (evita PGRST202 en funciones de 0 parámetros y garantiza columnas base).

-- 1. Garantizar columnas mínimas requeridas en el proyecto conectado (idempotente).
alter table public.users
  add column if not exists auth_user_id uuid unique references auth.users(id) on delete cascade,
  add column if not exists created_by_responsible_id uuid references public.users(id) on delete set null,
  add column if not exists link_code_hash text,
  add column if not exists link_code_expires_at timestamptz;

update public.users
   set auth_user_id = id
 where auth_user_id is null
   and exists (
     select 1
     from auth.users
     where auth.users.id = public.users.id
   );

create unique index if not exists users_active_link_code_hash_idx
  on public.users(link_code_hash)
  where link_code_hash is not null;

alter table public.student_profiles
  add column if not exists confirmed_at timestamptz,
  add column if not exists confirmed_by uuid references public.users(id) on delete set null;

alter table public.assisted_profiles
  add column if not exists confirmed_at timestamptz,
  add column if not exists confirmed_by uuid references public.users(id) on delete set null;

-- 2. Garantizar función auxiliar de autorización de responsables (PARENT y TUTOR).
create or replace function public.current_user_is_responsible()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users
    where id = auth.uid()
      and role in ('PARENT'::public.user_role, 'TUTOR'::public.user_role)
      and coalesce(is_suspended, false) = false
  );
$$;

revoke all on function public.current_user_is_responsible() from public;
grant execute on function public.current_user_is_responsible() to authenticated, service_role;

-- 3. Trigger de autocaptura en estado PENDING cuando el propio dependiente edita sus datos.
create or replace function public.enforce_dependent_self_edit_pending()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() = new.user_id then
    if tg_op = 'INSERT' and nullif(btrim(coalesce(new.full_name, '')), '') is null then
      new.profile_status := 'INCOMPLETE';
    else
      new.profile_status := 'PENDING';
    end if;
    new.confirmed_at := null;
    new.confirmed_by := null;
  end if;
  return new;
end;
$$;

drop trigger if exists student_profiles_self_edit_pending_trigger on public.student_profiles;
create trigger student_profiles_self_edit_pending_trigger
before insert or update on public.student_profiles
for each row execute procedure public.enforce_dependent_self_edit_pending();

drop trigger if exists assisted_profiles_self_edit_pending_trigger on public.assisted_profiles;
create trigger assisted_profiles_self_edit_pending_trigger
before insert or update on public.assisted_profiles
for each row execute procedure public.enforce_dependent_self_edit_pending();

create or replace function public.enforce_guardian_relationship_integrity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.responsible_id is distinct from new.responsible_id
     or old.dependent_id is distinct from new.dependent_id
     or old.created_by is distinct from new.created_by then
    raise exception 'Guardian relationship ownership cannot be changed';
  end if;
  if old.status in ('PENDING', 'REVOKED')
     and new.status = 'ACTIVE'
     and auth.uid() = old.responsible_id
     and coalesce(current_setting('app.linking_with_code', true), '') <> 'true'
     and not public.current_user_is_admin() then
    raise exception 'Guardian cannot unilaterally activate a pending or revoked relationship';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists enforce_guardian_relationship_integrity_trigger on public.guardian_relationships;
create trigger enforce_guardian_relationship_integrity_trigger
before update on public.guardian_relationships
for each row execute procedure public.enforce_guardian_relationship_integrity();

-- 4. Eliminar sobrecarga sin argumentos y definir firma con parámetro nombrado compatible con PostgREST JSON POST.
drop function if exists public.generate_dependent_link_code();

create or replace function public.generate_dependent_link_code(
  p_ttl_minutes integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_role public.user_role;
  v_auth_user_id uuid;
  v_is_suspended boolean;
  v_safe_ttl integer := greatest(5, least(coalesce(p_ttl_minutes, 20), 30));
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_clean_code text := '';
  v_formatted_code text;
  v_expires_at timestamptz := now() + make_interval(mins => v_safe_ttl);
  v_idx integer;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión para generar un código de vinculación.'
      using errcode = '42501';
  end if;

  select role, auth_user_id, coalesce(is_suspended, false)
    into v_role, v_auth_user_id, v_is_suspended
    from public.users
   where id = v_user_id
   for update;

  if not found or v_is_suspended or v_auth_user_id is null or v_role not in ('STUDENT'::public.user_role, 'ASSISTED'::public.user_role) then
    raise exception 'Solo una cuenta activa de menor o persona asistida puede generar códigos de vinculación.'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.guardian_relationships
    where dependent_id = v_user_id
      and status = 'ACTIVE'
  ) then
    raise exception 'Tu perfil ya cuenta con una persona responsable vinculada.'
      using errcode = '22023';
  end if;

  for i in 1..8 loop
    v_idx := floor(random() * length(v_alphabet))::integer + 1;
    v_clean_code := v_clean_code || substr(v_alphabet, v_idx, 1);
  end loop;

  update public.users
     set link_code_hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_clean_code, 'UTF8')), 'hex'),
         link_code_expires_at = v_expires_at,
         updated_at = now()
   where id = v_user_id;

  v_formatted_code := substr(v_clean_code, 1, 4) || '-' || substr(v_clean_code, 5, 4);

  return jsonb_build_object(
    'code', v_formatted_code,
    'expires_at', v_expires_at
  );
end;
$$;

-- 5. Asegurar redeem_dependent_link_code y confirm_dependent_profile con firmas nombradas explícitas.
create or replace function public.redeem_dependent_link_code(
  p_link_code text,
  p_relationship text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_responsible_id uuid := auth.uid();
  v_clean_code text := upper(regexp_replace(coalesce(p_link_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_relationship text := nullif(btrim(coalesce(p_relationship, '')), '');
  v_code_hash text;
  v_dependent_id uuid;
  v_dependent_role public.user_role;
  v_expires_at timestamptz;
  v_relationship_id uuid;
begin
  if v_responsible_id is null then
    raise exception 'Debes iniciar sesión para vincular un perfil dependiente.'
      using errcode = '42501';
  end if;

  if not public.current_user_is_responsible() then
    raise exception 'Solo una cuenta responsable (padre, madre o tutor) puede vincular perfiles dependientes.'
      using errcode = '42501';
  end if;

  if length(v_clean_code) <> 8 then
    raise exception 'Ingresa un código de vinculación válido de 8 caracteres.'
      using errcode = '22023';
  end if;

  if v_relationship is null or char_length(v_relationship) > 80 then
    raise exception 'Indica el vínculo o parentesco con la persona dependiente.'
      using errcode = '22023';
  end if;

  v_code_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_clean_code, 'UTF8')), 'hex');

  select id, role, link_code_expires_at
    into v_dependent_id, v_dependent_role, v_expires_at
    from public.users
   where link_code_hash = v_code_hash
     and auth_user_id is not null
     and role in ('STUDENT'::public.user_role, 'ASSISTED'::public.user_role)
     and coalesce(is_suspended, false) = false
     and id <> v_responsible_id
   for update;

  if not found or v_expires_at is null or v_expires_at <= now() then
    raise exception 'El código de vinculación no es válido, ya fue utilizado o expiró.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.guardian_relationships
    where dependent_id = v_dependent_id
      and responsible_id <> v_responsible_id
      and status = 'ACTIVE'
  ) then
    raise exception 'Este perfil ya cuenta con una persona responsable activa vinculada.'
      using errcode = '22023';
  end if;

  update public.users
     set link_code_hash = null,
         link_code_expires_at = null,
         updated_at = now()
   where id = v_dependent_id;

  perform set_config('app.linking_with_code', 'true', true);

  insert into public.guardian_relationships (
    responsible_id,
    dependent_id,
    relationship,
    status,
    created_by
  )
  values (
    v_responsible_id,
    v_dependent_id,
    v_relationship,
    'ACTIVE',
    v_responsible_id
  )
  on conflict (responsible_id, dependent_id) do update
    set relationship = excluded.relationship,
        status = 'ACTIVE',
        updated_at = now()
  returning id into v_relationship_id;

  if v_dependent_role = 'STUDENT' then
    insert into public.student_profiles (user_id, parent_id, profile_status, confirmed_at, confirmed_by)
    values (v_dependent_id, v_responsible_id, 'PENDING', null, null)
    on conflict (user_id) do update
      set parent_id = coalesce(public.student_profiles.parent_id, excluded.parent_id),
          profile_status = 'PENDING',
          confirmed_at = null,
          confirmed_by = null;
  else
    insert into public.assisted_profiles (user_id, profile_status, confirmed_at, confirmed_by, updated_at)
    values (v_dependent_id, 'PENDING', null, null, now())
    on conflict (user_id) do update
      set profile_status = 'PENDING',
          confirmed_at = null,
          confirmed_by = null,
          updated_at = now();
  end if;

  return jsonb_build_object(
    'dependent_id', v_dependent_id,
    'relationship_id', v_relationship_id,
    'role', v_dependent_role::text,
    'status', 'ACTIVE',
    'profile_status', 'PENDING'
  );
end;
$$;

create or replace function public.confirm_dependent_profile(
  p_dependent_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_responsible_id uuid := auth.uid();
  v_relationship_id uuid;
  v_dependent_role public.user_role;
  v_full_name text;
  v_birth_date date;
  v_confirmed_at timestamptz := now();
begin
  if v_responsible_id is null then
    raise exception 'Debes iniciar sesión para confirmar un perfil dependiente.'
      using errcode = '42501';
  end if;

  if not public.current_user_is_responsible() then
    raise exception 'No tienes permisos para confirmar perfiles dependientes.'
      using errcode = '42501';
  end if;

  if p_dependent_id is null then
    raise exception 'Perfil dependiente no válido.'
      using errcode = '22023';
  end if;

  select gr.id, u.role
    into v_relationship_id, v_dependent_role
    from public.guardian_relationships gr
    join public.users u on u.id = gr.dependent_id
   where gr.responsible_id = v_responsible_id
     and gr.dependent_id = p_dependent_id
     and gr.status = 'ACTIVE'
     and u.role in ('STUDENT'::public.user_role, 'ASSISTED'::public.user_role)
   for update of gr;

  if not found then
    raise exception 'No tienes autorización sobre este perfil dependiente.'
      using errcode = '42501';
  end if;

  if v_dependent_role = 'STUDENT' then
    select nullif(btrim(coalesce(full_name, '')), ''), birth_date
      into v_full_name, v_birth_date
      from public.student_profiles
     where user_id = p_dependent_id
     for update;

    if v_full_name is null or char_length(v_full_name) < 2 then
      raise exception 'Completa el nombre completo del menor antes de confirmar el perfil.'
        using errcode = '22023';
    end if;

    if v_birth_date is null or v_birth_date > current_date or age(current_date, v_birth_date) >= interval '18 years' then
      raise exception 'Revisa y completa una fecha de nacimiento válida (menor de 18 años) antes de confirmar.'
        using errcode = '22023';
    end if;

    update public.student_profiles
       set profile_status = 'ACTIVE',
           confirmed_at = v_confirmed_at,
           confirmed_by = v_responsible_id
     where user_id = p_dependent_id;
  else
    select nullif(btrim(coalesce(full_name, '')), ''), birth_date
      into v_full_name, v_birth_date
      from public.assisted_profiles
     where user_id = p_dependent_id
     for update;

    if v_full_name is null or char_length(v_full_name) < 2 then
      raise exception 'Completa el nombre completo de la persona asistida antes de confirmar el perfil.'
        using errcode = '22023';
    end if;

    if v_birth_date is not null and (v_birth_date > current_date or v_birth_date < date '1900-01-01') then
      raise exception 'La fecha de nacimiento registrada no es válida; corrígela antes de confirmar.'
        using errcode = '22023';
    end if;

    update public.assisted_profiles
       set profile_status = 'ACTIVE',
           confirmed_at = v_confirmed_at,
           confirmed_by = v_responsible_id,
           updated_at = v_confirmed_at
     where user_id = p_dependent_id;
  end if;

  return jsonb_build_object(
    'dependent_id', p_dependent_id,
    'relationship_id', v_relationship_id,
    'role', v_dependent_role::text,
    'status', 'ACTIVE',
    'profile_status', 'ACTIVE',
    'confirmed_at', v_confirmed_at
  );
end;
$$;

-- 6. Permisos explícitos de ejecución para sesiones autenticadas en PostgREST y recarga inmediata de esquema.
grant usage on schema public to authenticated, service_role;

revoke all on function public.generate_dependent_link_code(integer) from public;
grant execute on function public.generate_dependent_link_code(integer) to authenticated, service_role;

revoke all on function public.redeem_dependent_link_code(text, text) from public;
grant execute on function public.redeem_dependent_link_code(text, text) to authenticated, service_role;

revoke all on function public.confirm_dependent_profile(uuid) from public;
grant execute on function public.confirm_dependent_profile(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
