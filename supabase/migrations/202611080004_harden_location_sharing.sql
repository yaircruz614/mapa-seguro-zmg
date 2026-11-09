-- Endurece permisos, revocación y lectura de ubicaciones compartidas.

create index if not exists location_shares_responsible_dependent_idx
  on public.location_shares(responsible_id, dependent_id);

drop policy if exists location_shares_responsible_read on public.location_shares;
create policy location_shares_responsible_read on public.location_shares
  for select to authenticated
  using (
    auth.uid() = responsible_id
    and status = 'ACTIVE'
    and is_enabled = true
    and exists (
      select 1
      from public.guardian_relationships relationship
      where relationship.id is not null
        and relationship.responsible_id = location_shares.responsible_id
        and relationship.dependent_id = location_shares.dependent_id
        and relationship.status = 'ACTIVE'
    )
  );

drop policy if exists location_shares_dependent_read on public.location_shares;
create policy location_shares_dependent_read on public.location_shares
  for select to authenticated
  using (auth.uid() = dependent_id);

create or replace function public.request_location_share(
  requested_dependent_id uuid,
  requested_mode text default 'CONTINUOUS'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  share_id uuid;
  existing_status text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if requested_mode not in ('CONTINUOUS', 'TEMPORARY', 'EMERGENCY') then
    raise exception 'Invalid sharing mode';
  end if;
  if not exists (
    select 1 from public.guardian_relationships
    where responsible_id = auth.uid()
      and dependent_id = requested_dependent_id
      and status = 'ACTIVE'
  ) then
    raise exception 'Active guardian relationship required';
  end if;

  select id, status
    into share_id, existing_status
    from public.location_shares
   where responsible_id = auth.uid()
     and dependent_id = requested_dependent_id
   for update;

  if existing_status = 'REVOKED' then
    raise exception 'Revoked location access cannot be reactivated';
  end if;

  if share_id is null then
    insert into public.location_shares (responsible_id, dependent_id, sharing_mode, status, is_enabled)
    values (auth.uid(), requested_dependent_id, requested_mode, 'PENDING', false)
    returning id into share_id;
  else
    update public.location_shares
       set sharing_mode = requested_mode,
           updated_at = now()
     where id = share_id;
  end if;

  return share_id;
end;
$$;

create or replace function public.set_location_consent(
  requested_share_id uuid,
  should_enable boolean,
  requested_device_status text default 'GRANTED'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  share_record public.location_shares%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if requested_device_status not in ('UNKNOWN', 'GRANTED', 'DENIED', 'UNAVAILABLE') then
    raise exception 'Invalid device permission status';
  end if;

  select *
    into share_record
    from public.location_shares
   where id = requested_share_id
     and dependent_id = auth.uid()
   for update;

  if not found or share_record.status = 'REVOKED' then
    raise exception 'Location share is not available';
  end if;
  if not exists (
    select 1 from public.guardian_relationships
    where responsible_id = share_record.responsible_id
      and dependent_id = auth.uid()
      and status = 'ACTIVE'
  ) then
    raise exception 'Active guardian relationship required';
  end if;
  if should_enable and share_record.status not in ('PENDING', 'ACTIVE', 'PAUSED') then
    raise exception 'Location share cannot be activated from this state';
  end if;

  update public.location_shares
     set is_enabled = should_enable,
         status = case when should_enable then 'ACTIVE' else 'PAUSED' end,
         consented_by = case when should_enable then auth.uid() else consented_by end,
         consented_at = case when should_enable then now() else consented_at end,
         device_permission_status = requested_device_status,
         updated_at = now()
   where id = requested_share_id;
end;
$$;

create or replace function public.publish_location(
  requested_share_id uuid,
  requested_latitude double precision,
  requested_longitude double precision,
  requested_accuracy double precision
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  share_record public.location_shares%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if requested_latitude not between -90 and 90
     or requested_longitude not between -180 and 180
     or requested_accuracy < 0
     or requested_accuracy > 10000 then
    raise exception 'Invalid location payload';
  end if;

  select *
    into share_record
    from public.location_shares
   where id = requested_share_id
     and dependent_id = auth.uid()
     and status = 'ACTIVE'
     and is_enabled = true
   for update;

  if not found then
    raise exception 'Active location share required';
  end if;
  if not exists (
    select 1 from public.guardian_relationships
    where responsible_id = share_record.responsible_id
      and dependent_id = auth.uid()
      and status = 'ACTIVE'
  ) then
    raise exception 'Active guardian relationship required';
  end if;

  update public.location_shares
     set last_latitude = requested_latitude,
         last_longitude = requested_longitude,
         last_accuracy = requested_accuracy,
         last_updated_at = now(),
         device_permission_status = 'GRANTED',
         updated_at = now()
   where id = requested_share_id;
end;
$$;

create or replace function public.revoke_location_share(requested_share_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  update public.location_shares
     set status = 'REVOKED',
         is_enabled = false,
         last_latitude = null,
         last_longitude = null,
         last_accuracy = null,
         last_updated_at = null,
         updated_at = now()
   where id = requested_share_id
     and (
       (responsible_id = auth.uid() and exists (
         select 1 from public.guardian_relationships
         where guardian_relationships.id is not null
           and guardian_relationships.responsible_id = auth.uid()
           and guardian_relationships.dependent_id = location_shares.dependent_id
           and guardian_relationships.status = 'ACTIVE'
       ))
       or dependent_id = auth.uid()
     );
  if not found then
    raise exception 'Location share not found';
  end if;
end;
$$;

revoke all on function public.request_location_share(uuid, text) from public;
revoke all on function public.set_location_consent(uuid, boolean, text) from public;
revoke all on function public.publish_location(uuid, double precision, double precision, double precision) from public;
revoke all on function public.revoke_location_share(uuid) from public;
grant execute on function public.request_location_share(uuid, text) to authenticated;
grant execute on function public.set_location_consent(uuid, boolean, text) to authenticated;
grant execute on function public.publish_location(uuid, double precision, double precision, double precision) to authenticated;
grant execute on function public.revoke_location_share(uuid) to authenticated;
