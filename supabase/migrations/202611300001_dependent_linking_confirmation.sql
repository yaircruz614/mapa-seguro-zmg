-- Vinculación por código temporal de un solo uso para cuentas STUDENT / ASSISTED
-- y flujo de revisión, confirmación y edición continua por responsables (PARENT / TUTOR),
-- sin crear tablas nuevas ni alterar permisos de ubicación (location_shares).

-- 1. Columnas mínimas para código temporal hasheado (uso único) y auditoría de confirmación.
alter table public.users
  add column if not exists link_code_hash text,
  add column if not exists link_code_expires_at timestamptz;

create unique index if not exists users_active_link_code_hash_idx
  on public.users(link_code_hash)
  where link_code_hash is not null;

alter table public.student_profiles
  add column if not exists confirmed_at timestamptz,
  add column if not exists confirmed_by uuid references public.users(id) on delete set null;

alter table public.assisted_profiles
  add column if not exists confirmed_at timestamptz,
  add column if not exists confirmed_by uuid references public.users(id) on delete set null;

-- 2. Si el propio dependiente (STUDENT o ASSISTED) captura o edita sus datos,
--    el perfil pasa siempre a PENDING hasta que un responsable vinculado lo revise y confirme.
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

-- 3. Permitir activación de vínculo únicamente mediante canje verificado de código temporal.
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

-- 4. Generación de código temporal de un solo uso (20 min) por el dependiente autenticado.
create or replace function public.generate_dependent_link_code()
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
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_clean_code text := '';
  v_formatted_code text;
  v_expires_at timestamptz := now() + interval '20 minutes';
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

-- 5. Canje atómico de código temporal por un responsable autorizado (PARENT o TUTOR).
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

  -- Invalidar código inmediatamente (uso único)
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

  -- Asegurar que el perfil requiera revisión y confirmación explícita del responsable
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

-- 6. Confirmación sin cambios de los datos previamente capturados por el dependiente.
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

-- 7. Actualizar create_dependent_profile y update_dependent_profile para registrar también confirmed_at y confirmed_by.
create or replace function public.create_dependent_profile(
  p_dependent_role text,
  p_full_name text,
  p_relationship text,
  p_preferred_name text default null,
  p_birth_date date default null,
  p_city text default null,
  p_contact_phone text default null,
  p_blood_type text default null,
  p_allergies text default null,
  p_medications text default null,
  p_medical_conditions text default null,
  p_support_needs text default null,
  p_emergency_notes text default null,
  p_education_level text default null,
  p_communication_preferences jsonb default '[]'::jsonb,
  p_accessibility_needs jsonb default '[]'::jsonb,
  p_mobility_needs jsonb default '[]'::jsonb,
  p_orientation_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_responsible_id uuid := auth.uid();
  v_dependent_id uuid;
  v_relationship_id uuid;
  v_full_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_relationship text := nullif(btrim(coalesce(p_relationship, '')), '');
  v_blood_type text := nullif(btrim(coalesce(p_blood_type, '')), '');
  v_comm jsonb := coalesce(p_communication_preferences, '[]'::jsonb);
  v_access jsonb := coalesce(p_accessibility_needs, '[]'::jsonb);
  v_mobility jsonb := coalesce(p_mobility_needs, '[]'::jsonb);
  v_now timestamptz := now();
begin
  if v_responsible_id is null then
    raise exception 'Debes iniciar sesión para registrar una persona dependiente.'
      using errcode = '42501';
  end if;

  if not public.current_user_is_responsible() then
    raise exception 'No tienes permisos para registrar personas dependientes.'
      using errcode = '42501';
  end if;

  if p_dependent_role is null or p_dependent_role not in ('STUDENT', 'ASSISTED') then
    raise exception 'Selecciona una categoría de dependiente válida.'
      using errcode = '22023';
  end if;

  if v_full_name is null or char_length(v_full_name) < 2 or char_length(v_full_name) > 160 then
    raise exception 'Escribe el nombre completo de la persona dependiente.'
      using errcode = '22023';
  end if;

  if v_relationship is null or char_length(v_relationship) > 80 then
    raise exception 'Indica el vínculo o parentesco con la persona dependiente.'
      using errcode = '22023';
  end if;

  if v_blood_type is not null and v_blood_type not in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') then
    raise exception 'Selecciona un tipo de sangre válido.'
      using errcode = '22023';
  end if;

  if p_birth_date is not null and (p_birth_date > current_date or p_birth_date < date '1900-01-01') then
    raise exception 'La fecha de nacimiento no es válida o está en el futuro.'
      using errcode = '22023';
  end if;

  if p_dependent_role = 'STUDENT' then
    if p_birth_date is null then
      raise exception 'La fecha de nacimiento es obligatoria para registrar un menor o estudiante.'
        using errcode = '22023';
    end if;
    if age(current_date, p_birth_date) >= interval '18 years' then
      raise exception 'La fecha de nacimiento debe corresponder a una persona menor de 18 años.'
        using errcode = '22023';
    end if;
  end if;

  if jsonb_typeof(v_comm) <> 'array'
     or jsonb_typeof(v_access) <> 'array'
     or jsonb_typeof(v_mobility) <> 'array'
     or exists (select 1 from jsonb_array_elements(v_comm) e where jsonb_typeof(e) <> 'string')
     or exists (select 1 from jsonb_array_elements(v_access) e where jsonb_typeof(e) <> 'string')
     or exists (select 1 from jsonb_array_elements(v_mobility) e where jsonb_typeof(e) <> 'string') then
    raise exception 'Las opciones de apoyo tienen un formato no válido.'
      using errcode = '22023';
  end if;

  v_dependent_id := gen_random_uuid();

  insert into public.users (id, auth_user_id, role, created_by_responsible_id)
  values (v_dependent_id, null, p_dependent_role::public.user_role, v_responsible_id);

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
  returning id into v_relationship_id;

  if p_dependent_role = 'STUDENT' then
    insert into public.student_profiles (
      user_id,
      parent_id,
      full_name,
      preferred_name,
      birth_date,
      city,
      contact_phone,
      blood_type,
      allergies,
      medications,
      medical_conditions,
      support_needs,
      emergency_notes,
      education_level,
      profile_status,
      confirmed_at,
      confirmed_by
    )
    values (
      v_dependent_id,
      v_responsible_id,
      v_full_name,
      nullif(btrim(coalesce(p_preferred_name, '')), ''),
      p_birth_date,
      nullif(btrim(coalesce(p_city, '')), ''),
      nullif(btrim(coalesce(p_contact_phone, '')), ''),
      v_blood_type,
      nullif(btrim(coalesce(p_allergies, '')), ''),
      nullif(btrim(coalesce(p_medications, '')), ''),
      nullif(btrim(coalesce(p_medical_conditions, '')), ''),
      nullif(btrim(coalesce(p_support_needs, '')), ''),
      nullif(btrim(coalesce(p_emergency_notes, '')), ''),
      nullif(btrim(coalesce(p_education_level, '')), ''),
      'ACTIVE',
      v_now,
      v_responsible_id
    )
    on conflict (user_id) do update
      set parent_id = excluded.parent_id,
          full_name = excluded.full_name,
          preferred_name = excluded.preferred_name,
          birth_date = excluded.birth_date,
          city = excluded.city,
          contact_phone = excluded.contact_phone,
          blood_type = excluded.blood_type,
          allergies = excluded.allergies,
          medications = excluded.medications,
          medical_conditions = excluded.medical_conditions,
          support_needs = excluded.support_needs,
          emergency_notes = excluded.emergency_notes,
          education_level = excluded.education_level,
          profile_status = 'ACTIVE',
          confirmed_at = v_now,
          confirmed_by = v_responsible_id;
  else
    insert into public.assisted_profiles (
      user_id,
      full_name,
      preferred_name,
      birth_date,
      city,
      contact_phone,
      blood_type,
      allergies,
      medications,
      medical_conditions,
      support_needs,
      emergency_notes,
      communication_preferences,
      accessibility_needs,
      mobility_needs,
      orientation_notes,
      profile_status,
      confirmed_at,
      confirmed_by,
      updated_at
    )
    values (
      v_dependent_id,
      v_full_name,
      nullif(btrim(coalesce(p_preferred_name, '')), ''),
      p_birth_date,
      nullif(btrim(coalesce(p_city, '')), ''),
      nullif(btrim(coalesce(p_contact_phone, '')), ''),
      v_blood_type,
      nullif(btrim(coalesce(p_allergies, '')), ''),
      nullif(btrim(coalesce(p_medications, '')), ''),
      nullif(btrim(coalesce(p_medical_conditions, '')), ''),
      nullif(btrim(coalesce(p_support_needs, '')), ''),
      nullif(btrim(coalesce(p_emergency_notes, '')), ''),
      v_comm,
      v_access,
      v_mobility,
      nullif(btrim(coalesce(p_orientation_notes, '')), ''),
      'ACTIVE',
      v_now,
      v_responsible_id,
      v_now
    )
    on conflict (user_id) do update
      set full_name = excluded.full_name,
          preferred_name = excluded.preferred_name,
          birth_date = excluded.birth_date,
          city = excluded.city,
          contact_phone = excluded.contact_phone,
          blood_type = excluded.blood_type,
          allergies = excluded.allergies,
          medications = excluded.medications,
          medical_conditions = excluded.medical_conditions,
          support_needs = excluded.support_needs,
          emergency_notes = excluded.emergency_notes,
          communication_preferences = excluded.communication_preferences,
          accessibility_needs = excluded.accessibility_needs,
          mobility_needs = excluded.mobility_needs,
          orientation_notes = excluded.orientation_notes,
          profile_status = 'ACTIVE',
          confirmed_at = v_now,
          confirmed_by = v_responsible_id,
          updated_at = v_now;
  end if;

  return jsonb_build_object(
    'dependent_id', v_dependent_id,
    'relationship_id', v_relationship_id,
    'role', p_dependent_role,
    'status', 'ACTIVE',
    'profile_status', 'ACTIVE',
    'confirmed_at', v_now
  );
end;
$$;

create or replace function public.update_dependent_profile(
  p_dependent_id uuid,
  p_full_name text,
  p_relationship text,
  p_preferred_name text default null,
  p_birth_date date default null,
  p_city text default null,
  p_contact_phone text default null,
  p_blood_type text default null,
  p_allergies text default null,
  p_medications text default null,
  p_medical_conditions text default null,
  p_support_needs text default null,
  p_emergency_notes text default null,
  p_education_level text default null,
  p_communication_preferences jsonb default '[]'::jsonb,
  p_accessibility_needs jsonb default '[]'::jsonb,
  p_mobility_needs jsonb default '[]'::jsonb,
  p_orientation_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_responsible_id uuid := auth.uid();
  v_dependent_role public.user_role;
  v_relationship_id uuid;
  v_full_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_relationship text := nullif(btrim(coalesce(p_relationship, '')), '');
  v_blood_type text := nullif(btrim(coalesce(p_blood_type, '')), '');
  v_comm jsonb := coalesce(p_communication_preferences, '[]'::jsonb);
  v_access jsonb := coalesce(p_accessibility_needs, '[]'::jsonb);
  v_mobility jsonb := coalesce(p_mobility_needs, '[]'::jsonb);
  v_now timestamptz := now();
begin
  if v_responsible_id is null then
    raise exception 'Debes iniciar sesión para actualizar un perfil dependiente.'
      using errcode = '42501';
  end if;

  if not public.current_user_is_responsible() then
    raise exception 'No tienes permisos para actualizar personas dependientes.'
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

  if v_full_name is null or char_length(v_full_name) < 2 or char_length(v_full_name) > 160 then
    raise exception 'Escribe el nombre completo de la persona dependiente.'
      using errcode = '22023';
  end if;

  if v_relationship is null or char_length(v_relationship) > 80 then
    raise exception 'Indica el vínculo o parentesco con la persona dependiente.'
      using errcode = '22023';
  end if;

  if v_blood_type is not null and v_blood_type not in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') then
    raise exception 'Selecciona un tipo de sangre válido.'
      using errcode = '22023';
  end if;

  if p_birth_date is not null and (p_birth_date > current_date or p_birth_date < date '1900-01-01') then
    raise exception 'La fecha de nacimiento no es válida o está en el futuro.'
      using errcode = '22023';
  end if;

  if v_dependent_role = 'STUDENT' then
    if p_birth_date is null then
      raise exception 'La fecha de nacimiento es obligatoria para registrar un menor o estudiante.'
        using errcode = '22023';
    end if;
    if age(current_date, p_birth_date) >= interval '18 years' then
      raise exception 'La fecha de nacimiento debe corresponder a una persona menor de 18 años.'
        using errcode = '22023';
    end if;
  end if;

  if jsonb_typeof(v_comm) <> 'array'
     or jsonb_typeof(v_access) <> 'array'
     or jsonb_typeof(v_mobility) <> 'array'
     or exists (select 1 from jsonb_array_elements(v_comm) e where jsonb_typeof(e) <> 'string')
     or exists (select 1 from jsonb_array_elements(v_access) e where jsonb_typeof(e) <> 'string')
     or exists (select 1 from jsonb_array_elements(v_mobility) e where jsonb_typeof(e) <> 'string') then
    raise exception 'Las opciones de apoyo tienen un formato no válido.'
      using errcode = '22023';
  end if;

  update public.guardian_relationships
     set relationship = v_relationship,
         updated_at = v_now
   where id = v_relationship_id
     and responsible_id = v_responsible_id;

  if v_dependent_role = 'STUDENT' then
    update public.student_profiles
       set full_name = v_full_name,
           preferred_name = nullif(btrim(coalesce(p_preferred_name, '')), ''),
           birth_date = p_birth_date,
           city = nullif(btrim(coalesce(p_city, '')), ''),
           contact_phone = nullif(btrim(coalesce(p_contact_phone, '')), ''),
           blood_type = v_blood_type,
           allergies = nullif(btrim(coalesce(p_allergies, '')), ''),
           medications = nullif(btrim(coalesce(p_medications, '')), ''),
           medical_conditions = nullif(btrim(coalesce(p_medical_conditions, '')), ''),
           support_needs = nullif(btrim(coalesce(p_support_needs, '')), ''),
           emergency_notes = nullif(btrim(coalesce(p_emergency_notes, '')), ''),
           education_level = nullif(btrim(coalesce(p_education_level, '')), ''),
           profile_status = 'ACTIVE',
           confirmed_at = v_now,
           confirmed_by = v_responsible_id
     where user_id = p_dependent_id;
  else
    update public.assisted_profiles
       set full_name = v_full_name,
           preferred_name = nullif(btrim(coalesce(p_preferred_name, '')), ''),
           birth_date = p_birth_date,
           city = nullif(btrim(coalesce(p_city, '')), ''),
           contact_phone = nullif(btrim(coalesce(p_contact_phone, '')), ''),
           blood_type = v_blood_type,
           allergies = nullif(btrim(coalesce(p_allergies, '')), ''),
           medications = nullif(btrim(coalesce(p_medications, '')), ''),
           medical_conditions = nullif(btrim(coalesce(p_medical_conditions, '')), ''),
           support_needs = nullif(btrim(coalesce(p_support_needs, '')), ''),
           emergency_notes = nullif(btrim(coalesce(p_emergency_notes, '')), ''),
           communication_preferences = v_comm,
           accessibility_needs = v_access,
           mobility_needs = v_mobility,
           orientation_notes = nullif(btrim(coalesce(p_orientation_notes, '')), ''),
           profile_status = 'ACTIVE',
           confirmed_at = v_now,
           confirmed_by = v_responsible_id,
           updated_at = v_now
     where user_id = p_dependent_id;
  end if;

  return jsonb_build_object(
    'dependent_id', p_dependent_id,
    'relationship_id', v_relationship_id,
    'role', v_dependent_role::text,
    'status', 'ACTIVE',
    'profile_status', 'ACTIVE',
    'confirmed_at', v_now
  );
end;
$$;

revoke all on function public.generate_dependent_link_code() from public;
grant execute on function public.generate_dependent_link_code() to authenticated;

revoke all on function public.redeem_dependent_link_code(text, text) from public;
grant execute on function public.redeem_dependent_link_code(text, text) to authenticated;

revoke all on function public.confirm_dependent_profile(uuid) from public;
grant execute on function public.confirm_dependent_profile(uuid) to authenticated;

-- Forzar recarga inmediata de caché de esquema en PostgREST (evita error PGRST202).
notify pgrst, 'reload schema';
