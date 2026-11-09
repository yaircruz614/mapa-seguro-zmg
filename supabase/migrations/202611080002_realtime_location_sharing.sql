alter table public.location_shares
  add column if not exists status text not null default 'PENDING'
    check (status in ('PENDING', 'ACTIVE', 'PAUSED', 'REJECTED', 'REVOKED', 'EXPIRED')),
  add column if not exists sharing_mode text not null default 'CONTINUOUS'
    check (sharing_mode in ('CONTINUOUS', 'TEMPORARY', 'EMERGENCY')),
  add column if not exists consented_by uuid references public.users(id),
  add column if not exists consented_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists last_accuracy double precision,
  add column if not exists device_permission_status text not null default 'UNKNOWN'
    check (device_permission_status in ('UNKNOWN', 'GRANTED', 'DENIED', 'UNAVAILABLE'));

update public.location_shares
set status = case when is_enabled then 'ACTIVE' else 'PAUSED' end
where status = 'PENDING' and is_enabled;

drop policy if exists location_shares_responsible_read on public.location_shares;
create policy location_shares_responsible_read on public.location_shares
  for select to authenticated
  using (
    auth.uid() = responsible_id
    and exists (
      select 1 from public.guardian_relationships relationship
      where relationship.responsible_id = auth.uid()
        and relationship.dependent_id = location_shares.dependent_id
        and relationship.status = 'ACTIVE'
    )
  );

drop policy if exists location_shares_dependent_manage on public.location_shares;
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
declare share_id uuid;
begin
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
  insert into public.location_shares (responsible_id, dependent_id, sharing_mode, status, is_enabled)
  values (auth.uid(), requested_dependent_id, requested_mode, 'PENDING', false)
  on conflict (responsible_id, dependent_id) do update
    set sharing_mode = excluded.sharing_mode,
        status = case when location_shares.status = 'REVOKED' then 'PENDING' else location_shares.status end,
        is_enabled = case when location_shares.status = 'REVOKED' then false else location_shares.is_enabled end,
        updated_at = now()
  returning id into share_id;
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
begin
  if requested_device_status not in ('UNKNOWN', 'GRANTED', 'DENIED', 'UNAVAILABLE') then
    raise exception 'Invalid device permission status';
  end if;
  update public.location_shares
  set is_enabled = should_enable,
      status = case when should_enable then 'ACTIVE' else 'PAUSED' end,
      consented_by = case when should_enable then auth.uid() else consented_by end,
      consented_at = case when should_enable then now() else consented_at end,
      device_permission_status = requested_device_status,
      updated_at = now()
  where id = requested_share_id
    and dependent_id = auth.uid()
    and status in ('PENDING', 'ACTIVE', 'PAUSED');
  if not found then raise exception 'Location share is not available'; end if;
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
begin
  if requested_latitude not between -90 and 90 or requested_longitude not between -180 and 180
     or requested_accuracy < 0 then
    raise exception 'Invalid location payload';
  end if;
  update public.location_shares
  set last_latitude = requested_latitude,
      last_longitude = requested_longitude,
      last_accuracy = requested_accuracy,
      last_updated_at = now(),
      device_permission_status = 'GRANTED',
      updated_at = now()
  where id = requested_share_id
    and dependent_id = auth.uid()
    and status = 'ACTIVE'
    and is_enabled = true;
  if not found then raise exception 'Active location share required'; end if;
end;
$$;

create or replace function public.revoke_location_share(requested_share_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.location_shares
  set status = 'REVOKED', is_enabled = false, updated_at = now()
  where id = requested_share_id
    and (responsible_id = auth.uid() or dependent_id = auth.uid());
  if not found then raise exception 'Location share not found'; end if;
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

do $$
begin
  begin
    alter publication supabase_realtime add table public.location_shares;
  exception
    when duplicate_object then null;
  end;
end;
$$;
