-- Sistema de alertas SOS / solicitud rápida de ayuda para perfiles dependientes (STUDENT / ASSISTED)
-- y habilitación idempotente de Supabase Realtime para alertas, destinos, vínculos y confirmación de perfiles.
-- Mantiene intactas las reglas de consentimiento de public.location_shares.

-- 1. Tabla public.safety_alerts con validación estricta de coordenadas opcionales y estados.
create table if not exists public.safety_alerts (
  id uuid primary key default gen_random_uuid(),
  dependent_id uuid not null references public.users(id) on delete cascade,
  alert_type text not null default 'SOS'
    check (alert_type in ('SOS', 'HELP_REQUEST')),
  status text not null default 'ACTIVE'
    check (status in ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED')),
  message text
    check (message is null or char_length(message) <= 300),
  latitude double precision
    check (latitude is null or (latitude >= -90 and latitude <= 90)),
  longitude double precision
    check (longitude is null or (longitude >= -180 and longitude <= 180)),
  accuracy double precision
    check (accuracy is null or (accuracy >= 0 and accuracy <= 10000)),
  acknowledged_by uuid references public.users(id) on delete set null,
  acknowledged_at timestamptz,
  resolved_by uuid references public.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint safety_alerts_coordinates_pair_check check (
    (latitude is null and longitude is null)
    or (latitude is not null and longitude is not null)
  )
);

create index if not exists safety_alerts_dependent_status_created_idx
  on public.safety_alerts(dependent_id, status, created_at desc);

create index if not exists safety_alerts_status_created_idx
  on public.safety_alerts(status, created_at desc);

-- 2. Row Level Security de mínimo privilegio (lectura solo para el dependiente dueño o responsables con vínculo ACTIVE).
alter table public.safety_alerts enable row level security;

drop policy if exists safety_alerts_dependent_select on public.safety_alerts;
create policy safety_alerts_dependent_select
  on public.safety_alerts
  for select
  to authenticated
  using (auth.uid() = dependent_id);

drop policy if exists safety_alerts_responsible_select on public.safety_alerts;
create policy safety_alerts_responsible_select
  on public.safety_alerts
  for select
  to authenticated
  using (
    public.current_user_is_responsible()
    and exists (
      select 1
      from public.guardian_relationships gr
      where gr.dependent_id = safety_alerts.dependent_id
        and gr.responsible_id = auth.uid()
        and gr.status = 'ACTIVE'
    )
  );

grant select on public.safety_alerts to authenticated;

-- 3. RPC nombrada para emitir una alerta SOS / solicitud de ayuda sin activar ni modificar location_shares.
create or replace function public.trigger_safety_alert(
  p_alert_type text default 'SOS',
  p_message text default null,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_accuracy double precision default null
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
  v_type text := upper(btrim(coalesce(p_alert_type, 'SOS')));
  v_clean_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_accuracy double precision := case
    when p_latitude is null or p_longitude is null then null
    else p_accuracy
  end;
  v_existing_id uuid;
  v_existing_created_at timestamptz;
  v_alert_id uuid;
  v_created_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión para enviar una alerta de ayuda.'
      using errcode = '42501';
  end if;

  select role, auth_user_id, coalesce(is_suspended, false)
    into v_role, v_auth_user_id, v_is_suspended
    from public.users
   where id = v_user_id;

  if not found
     or v_is_suspended
     or v_auth_user_id is null
     or v_role not in ('STUDENT'::public.user_role, 'ASSISTED'::public.user_role) then
    raise exception 'Solo una cuenta activa de menor o persona asistida puede emitir alertas SOS.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.guardian_relationships gr
    where gr.dependent_id = v_user_id
      and gr.status = 'ACTIVE'
  ) then
    raise exception 'Necesitas tener una persona responsable vinculada activamente para enviar una alerta SOS.'
      using errcode = '22023';
  end if;

  if v_type not in ('SOS', 'HELP_REQUEST') then
    raise exception 'El tipo de alerta solicitado no es válido.'
      using errcode = '22023';
  end if;

  if v_clean_message is not null and char_length(v_clean_message) > 300 then
    raise exception 'El mensaje opcional de la alerta no puede exceder 300 caracteres.'
      using errcode = '22023';
  end if;

  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'Las coordenadas de ubicación adjuntas están incompletas.'
      using errcode = '22023';
  end if;

  if p_latitude is not null and (p_latitude < -90 or p_latitude > 90 or p_longitude < -180 or p_longitude > 180) then
    raise exception 'Las coordenadas de ubicación adjuntas están fuera de rango.'
      using errcode = '22023';
  end if;

  if v_accuracy is not null and (v_accuracy < 0 or v_accuracy > 10000) then
    v_accuracy := null;
  end if;

  -- Evita duplicados accidentales si el usuario pulsa repetidamente en menos de 30 segundos.
  select id, created_at
    into v_existing_id, v_existing_created_at
    from public.safety_alerts
   where dependent_id = v_user_id
     and status = 'ACTIVE'
     and created_at >= now() - interval '30 seconds'
   order by created_at desc
   limit 1
   for update;

  if v_existing_id is not null then
    update public.safety_alerts
       set message = coalesce(v_clean_message, message),
           latitude = coalesce(p_latitude, latitude),
           longitude = coalesce(p_longitude, longitude),
           accuracy = coalesce(v_accuracy, accuracy),
           updated_at = now()
     where id = v_existing_id;

    return jsonb_build_object(
      'alert_id', v_existing_id,
      'dependent_id', v_user_id,
      'alert_type', v_type,
      'status', 'ACTIVE',
      'created_at', v_existing_created_at,
      'deduplicated', true
    );
  end if;

  insert into public.safety_alerts (
    dependent_id,
    alert_type,
    status,
    message,
    latitude,
    longitude,
    accuracy
  )
  values (
    v_user_id,
    v_type,
    'ACTIVE',
    v_clean_message,
    p_latitude,
    p_longitude,
    v_accuracy
  )
  returning id, created_at into v_alert_id, v_created_at;

  return jsonb_build_object(
    'alert_id', v_alert_id,
    'dependent_id', v_user_id,
    'alert_type', v_type,
    'status', 'ACTIVE',
    'created_at', v_created_at,
    'deduplicated', false
  );
end;
$$;

-- 4. RPC nombrada para que el responsable vinculado marque la alerta en atención o resuelta,
--    o para que el propio dependiente cierre su alerta cuando ya esté a salvo.
create or replace function public.update_safety_alert_status(
  p_alert_id uuid,
  p_next_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_suspended boolean;
  v_next text := upper(btrim(coalesce(p_next_status, '')));
  v_alert public.safety_alerts%rowtype;
  v_is_owner_dependent boolean := false;
  v_is_linked_responsible boolean := false;
  v_now timestamptz := now();
  v_ack_by uuid;
  v_ack_at timestamptz;
  v_res_by uuid;
  v_res_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión para actualizar una alerta.'
      using errcode = '42501';
  end if;

  select coalesce(is_suspended, false)
    into v_is_suspended
    from public.users
   where id = v_user_id;

  if not found or v_is_suspended then
    raise exception 'Tu cuenta no tiene permisos activos para actualizar alertas.'
      using errcode = '42501';
  end if;

  if p_alert_id is null or v_next not in ('ACKNOWLEDGED', 'RESOLVED') then
    raise exception 'El estado de alerta solicitado no es válido.'
      using errcode = '22023';
  end if;

  select *
    into v_alert
    from public.safety_alerts
   where id = p_alert_id
   for update;

  if not found then
    raise exception 'No tienes autorización para actualizar esta alerta.'
      using errcode = '42501';
  end if;

  v_is_owner_dependent := (v_alert.dependent_id = v_user_id);
  v_is_linked_responsible := (
    public.current_user_is_responsible()
    and exists (
      select 1
      from public.guardian_relationships gr
      where gr.dependent_id = v_alert.dependent_id
        and gr.responsible_id = v_user_id
        and gr.status = 'ACTIVE'
    )
  );

  if not v_is_owner_dependent and not v_is_linked_responsible then
    raise exception 'No tienes autorización para actualizar esta alerta.'
      using errcode = '42501';
  end if;

  if v_is_owner_dependent and not v_is_linked_responsible and v_next <> 'RESOLVED' then
    raise exception 'Solo tu persona responsable puede marcar la alerta como en atención.'
      using errcode = '42501';
  end if;

  if v_alert.status = 'RESOLVED' then
    raise exception 'Esta alerta ya fue marcada como resuelta.'
      using errcode = '22023';
  end if;

  if v_next = 'ACKNOWLEDGED' then
    v_ack_by := coalesce(v_alert.acknowledged_by, v_user_id);
    v_ack_at := coalesce(v_alert.acknowledged_at, v_now);
    v_res_by := null;
    v_res_at := null;
  else
    v_ack_by := case
      when v_alert.acknowledged_by is not null then v_alert.acknowledged_by
      when v_is_linked_responsible then v_user_id
      else null
    end;
    v_ack_at := case
      when v_alert.acknowledged_at is not null then v_alert.acknowledged_at
      when v_is_linked_responsible then v_now
      else null
    end;
    v_res_by := v_user_id;
    v_res_at := v_now;
  end if;

  update public.safety_alerts
     set status = v_next,
         acknowledged_by = v_ack_by,
         acknowledged_at = v_ack_at,
         resolved_by = v_res_by,
         resolved_at = v_res_at,
         updated_at = v_now
   where id = p_alert_id;

  return jsonb_build_object(
    'alert_id', p_alert_id,
    'dependent_id', v_alert.dependent_id,
    'status', v_next,
    'acknowledged_by', v_ack_by,
    'acknowledged_at', v_ack_at,
    'resolved_by', v_res_by,
    'resolved_at', v_res_at,
    'updated_at', v_now
  );
end;
$$;

revoke all on function public.trigger_safety_alert(text, text, double precision, double precision, double precision) from public;
revoke all on function public.update_safety_alert_status(uuid, text) from public;
grant execute on function public.trigger_safety_alert(text, text, double precision, double precision, double precision) to authenticated, service_role;
grant execute on function public.update_safety_alert_status(uuid, text) to authenticated, service_role;

-- 5. Habilitar Supabase Realtime de forma idempotente para alertas, destinos, vínculos y perfiles dependientes.
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'safety_alerts',
    'guardian_destinations',
    'guardian_relationships',
    'student_profiles',
    'assisted_profiles'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
