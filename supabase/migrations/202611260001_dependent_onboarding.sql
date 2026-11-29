-- Alta segura de perfiles dependientes (STUDENT y ASSISTED) por responsables (PARENT y TUTOR)
-- sin crear cuentas de Supabase Auth ni activar compartición de ubicación por defecto.

-- 1. Permitir perfiles dependientes administrados en public.users sin requerir fila en auth.users,
--    conservando el borrado en cascada para cuentas autenticadas mediante auth_user_id.
do $$
declare
  fk_record record;
begin
  for fk_record in
    select c.conname
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid
     and a.attnum = any(c.conkey)
    where c.conrelid = 'public.users'::regclass
      and c.contype = 'f'
      and c.confrelid = 'auth.users'::regclass
      and a.attname = 'id'
  loop
    execute format('alter table public.users drop constraint if exists %I', fk_record.conname);
  end loop;
end $$;

alter table public.users
  alter column id set default gen_random_uuid();

alter table public.users
  add column if not exists auth_user_id uuid unique references auth.users(id) on delete cascade,
  add column if not exists created_by_responsible_id uuid references public.users(id) on delete set null;

create index if not exists users_created_by_responsible_id_idx
  on public.users(created_by_responsible_id);

update public.users
   set auth_user_id = id
 where auth_user_id is null
   and exists (
     select 1
     from auth.users
     where auth.users.id = public.users.id
   );

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'users_managed_dependent_role_check'
      and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_managed_dependent_role_check
      check (
        auth_user_id is not null
        or (
          role in ('STUDENT'::public.user_role, 'ASSISTED'::public.user_role)
          and created_by_responsible_id is not null
        )
      );
  end if;
end $$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, auth_user_id)
  values (new.id, new.id)
  on conflict (id) do update
    set auth_user_id = excluded.auth_user_id;
  return new;
end;
$$;

-- 2. Función auxiliar para verificar rol responsable activo (PARENT o TUTOR).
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
grant execute on function public.current_user_is_responsible() to authenticated;

-- 3. Integridad e inmutabilidad de vínculos en guardian_relationships.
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

-- 4. Políticas RLS de mínimo privilegio para lectura y gestión de dependientes.
alter table public.users enable row level security;
alter table public.guardian_relationships enable row level security;
alter table public.student_profiles enable row level security;
alter table public.assisted_profiles enable row level security;

drop policy if exists users_guardian_read_dependents on public.users;
create policy users_guardian_read_dependents on public.users
  for select to authenticated
  using (
    public.current_user_is_responsible()
    and exists (
      select 1
      from public.guardian_relationships gr
      where gr.dependent_id = users.id
        and gr.responsible_id = auth.uid()
        and gr.status = 'ACTIVE'
    )
  );

drop policy if exists guardian_relationships_owner_all on public.guardian_relationships;
drop policy if exists guardian_relationships_responsible_read on public.guardian_relationships;
drop policy if exists guardian_relationships_responsible_insert on public.guardian_relationships;
drop policy if exists guardian_relationships_responsible_update on public.guardian_relationships;
drop policy if exists guardian_relationships_responsible_delete on public.guardian_relationships;

create policy guardian_relationships_responsible_read on public.guardian_relationships
  for select to authenticated
  using (
    auth.uid() = responsible_id
    and public.current_user_is_responsible()
  );

create policy guardian_relationships_responsible_insert on public.guardian_relationships
  for insert to authenticated
  with check (
    auth.uid() = responsible_id
    and created_by = auth.uid()
    and dependent_id <> auth.uid()
    and public.current_user_is_responsible()
    and exists (
      select 1
      from public.users u
      where u.id = guardian_relationships.dependent_id
        and u.role in ('STUDENT'::public.user_role, 'ASSISTED'::public.user_role)
        and (
          (
            u.auth_user_id is null
            and u.created_by_responsible_id = auth.uid()
            and guardian_relationships.status = 'ACTIVE'
          )
          or (
            u.auth_user_id is not null
            and guardian_relationships.status = 'PENDING'
          )
        )
    )
  );

create policy guardian_relationships_responsible_update on public.guardian_relationships
  for update to authenticated
  using (
    auth.uid() = responsible_id
    and public.current_user_is_responsible()
  )
  with check (
    auth.uid() = responsible_id
    and created_by = auth.uid()
    and public.current_user_is_responsible()
  );

create policy guardian_relationships_responsible_delete on public.guardian_relationships
  for delete to authenticated
  using (
    auth.uid() = responsible_id
    and public.current_user_is_responsible()
  );

drop policy if exists student_profiles_guardian_read on public.student_profiles;
create policy student_profiles_guardian_read on public.student_profiles
  for select to authenticated
  using (
    public.current_user_is_responsible()
    and exists (
      select 1
      from public.guardian_relationships
      where guardian_relationships.dependent_id = student_profiles.user_id
        and guardian_relationships.responsible_id = auth.uid()
        and guardian_relationships.status = 'ACTIVE'
    )
  );

drop policy if exists student_profiles_guardian_update on public.student_profiles;
create policy student_profiles_guardian_update on public.student_profiles
  for update to authenticated
  using (
    public.current_user_is_responsible()
    and exists (
      select 1
      from public.guardian_relationships
      where guardian_relationships.dependent_id = student_profiles.user_id
        and guardian_relationships.responsible_id = auth.uid()
        and guardian_relationships.status = 'ACTIVE'
    )
  )
  with check (
    public.current_user_is_responsible()
    and exists (
      select 1
      from public.guardian_relationships
      where guardian_relationships.dependent_id = student_profiles.user_id
        and guardian_relationships.responsible_id = auth.uid()
        and guardian_relationships.status = 'ACTIVE'
    )
  );

drop policy if exists assisted_profiles_guardian_read on public.assisted_profiles;
create policy assisted_profiles_guardian_read on public.assisted_profiles
  for select to authenticated
  using (
    public.current_user_is_responsible()
    and exists (
      select 1
      from public.guardian_relationships
      where guardian_relationships.dependent_id = assisted_profiles.user_id
        and guardian_relationships.responsible_id = auth.uid()
        and guardian_relationships.status = 'ACTIVE'
    )
  );

drop policy if exists assisted_profiles_guardian_update on public.assisted_profiles;
create policy assisted_profiles_guardian_update on public.assisted_profiles
  for update to authenticated
  using (
    public.current_user_is_responsible()
    and exists (
      select 1
      from public.guardian_relationships
      where guardian_relationships.dependent_id = assisted_profiles.user_id
        and guardian_relationships.responsible_id = auth.uid()
        and guardian_relationships.status = 'ACTIVE'
    )
  )
  with check (
    public.current_user_is_responsible()
    and exists (
      select 1
      from public.guardian_relationships
      where guardian_relationships.dependent_id = assisted_profiles.user_id
        and guardian_relationships.responsible_id = auth.uid()
        and guardian_relationships.status = 'ACTIVE'
    )
  );

-- 5. Funciones RPC transaccionales para alta y edición segura de dependientes.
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
      profile_status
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
      'ACTIVE'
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
          profile_status = 'ACTIVE';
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
      now()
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
          updated_at = now();
  end if;

  return jsonb_build_object(
    'dependent_id', v_dependent_id,
    'relationship_id', v_relationship_id,
    'role', p_dependent_role,
    'status', 'ACTIVE'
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
         updated_at = now()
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
           profile_status = 'ACTIVE'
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
           updated_at = now()
     where user_id = p_dependent_id;
  end if;

  return jsonb_build_object(
    'dependent_id', p_dependent_id,
    'relationship_id', v_relationship_id,
    'role', v_dependent_role::text,
    'status', 'ACTIVE'
  );
end;
$$;

revoke all on function public.create_dependent_profile(
  text, text, text, text, date, text, text, text, text, text, text, text, text, text, jsonb, jsonb, jsonb, text
) from public;
grant execute on function public.create_dependent_profile(
  text, text, text, text, date, text, text, text, text, text, text, text, text, text, jsonb, jsonb, jsonb, text
) to authenticated;

revoke all on function public.update_dependent_profile(
  uuid, text, text, text, date, text, text, text, text, text, text, text, text, text, jsonb, jsonb, jsonb, text
) from public;
grant execute on function public.update_dependent_profile(
  uuid, text, text, text, date, text, text, text, text, text, text, text, text, text, jsonb, jsonb, jsonb, text
) to authenticated;
