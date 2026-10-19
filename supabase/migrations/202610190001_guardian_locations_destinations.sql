create table if not exists public.location_shares (
  id uuid primary key default gen_random_uuid(),
  responsible_id uuid not null references public.users(id) on delete cascade,
  dependent_id uuid not null references public.users(id) on delete cascade,
  is_enabled boolean not null default false,
  last_latitude double precision,
  last_longitude double precision,
  last_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (responsible_id, dependent_id)
);

create table if not exists public.guardian_destinations (
  id uuid primary key default gen_random_uuid(),
  responsible_id uuid not null references public.users(id) on delete cascade,
  dependent_id uuid not null references public.users(id) on delete cascade,
  poi_id integer,
  destination_name text not null,
  latitude double precision not null,
  longitude double precision not null,
  message text,
  status text not null default 'PENDING' check (status in ('PENDING', 'ACCEPTED', 'IN_PROGRESS', 'ARRIVED', 'CANCELLED', 'EXPIRED')),
  sent_at timestamptz not null default now(),
  accepted_at timestamptz,
  started_at timestamptz,
  arrived_at timestamptz,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists location_shares_responsible_id_idx on public.location_shares(responsible_id);
create index if not exists location_shares_dependent_id_idx on public.location_shares(dependent_id);
create index if not exists guardian_destinations_responsible_status_idx on public.guardian_destinations(responsible_id, status);
create index if not exists guardian_destinations_dependent_status_idx on public.guardian_destinations(dependent_id, status);

alter table public.location_shares enable row level security;
alter table public.guardian_destinations enable row level security;

drop policy if exists location_shares_responsible_read on public.location_shares;
create policy location_shares_responsible_read on public.location_shares
  for select to authenticated
  using (
    auth.uid() = responsible_id
    and is_enabled = true
    and exists (
      select 1 from public.guardian_relationships relationship
      where relationship.responsible_id = auth.uid()
        and relationship.dependent_id = location_shares.dependent_id
        and relationship.status = 'ACTIVE'
    )
  );

drop policy if exists location_shares_dependent_manage on public.location_shares;
create policy location_shares_dependent_manage on public.location_shares
  for update to authenticated
  using (auth.uid() = dependent_id)
  with check (auth.uid() = dependent_id);

drop policy if exists guardian_destinations_responsible_manage on public.guardian_destinations;
create policy guardian_destinations_responsible_manage on public.guardian_destinations
  for all to authenticated
  using (
    auth.uid() = responsible_id
    and exists (
      select 1 from public.guardian_relationships relationship
      where relationship.responsible_id = auth.uid()
        and relationship.dependent_id = guardian_destinations.dependent_id
        and relationship.status = 'ACTIVE'
    )
  )
  with check (
    auth.uid() = responsible_id
    and exists (
      select 1 from public.guardian_relationships relationship
      where relationship.responsible_id = auth.uid()
        and relationship.dependent_id = guardian_destinations.dependent_id
        and relationship.status = 'ACTIVE'
    )
  );

drop policy if exists guardian_destinations_dependent_read on public.guardian_destinations;
create policy guardian_destinations_dependent_read on public.guardian_destinations
  for select to authenticated
  using (auth.uid() = dependent_id);

drop policy if exists guardian_destinations_dependent_update on public.guardian_destinations;
create policy guardian_destinations_dependent_update on public.guardian_destinations
  for update to authenticated
  using (auth.uid() = dependent_id)
  with check (auth.uid() = dependent_id);

create or replace function public.prevent_guardian_link_change()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if old.responsible_id is distinct from new.responsible_id
     or old.dependent_id is distinct from new.dependent_id then
    raise exception 'Guardian ownership cannot be changed';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists prevent_location_share_link_change on public.location_shares;
create trigger prevent_location_share_link_change
before update on public.location_shares
for each row execute procedure public.prevent_guardian_link_change();

drop trigger if exists prevent_destination_link_change on public.guardian_destinations;
create trigger prevent_destination_link_change
before update on public.guardian_destinations
for each row execute procedure public.prevent_guardian_link_change();
