alter table public.parent_profiles
  add column if not exists full_name text,
  add column if not exists preferred_name text,
  add column if not exists phone text,
  add column if not exists city text,
  add column if not exists address text,
  add column if not exists emergency_contact_name text,
  add column if not exists emergency_contact_phone text,
  add column if not exists notification_preferences jsonb not null default '{}'::jsonb,
  add column if not exists privacy_preferences jsonb not null default '{}'::jsonb;

create table if not exists public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  responsible_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  phone text not null,
  relationship text,
  priority integer not null default 1 check (priority > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.guardian_relationships (
  id uuid primary key default gen_random_uuid(),
  responsible_id uuid not null references public.users(id) on delete cascade,
  dependent_id uuid not null references public.users(id) on delete cascade,
  relationship text not null,
  status text not null default 'PENDING' check (status in ('PENDING', 'ACTIVE', 'PAUSED', 'REVOKED')),
  created_by uuid not null references public.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (responsible_id, dependent_id)
);

create index if not exists emergency_contacts_responsible_id_idx
  on public.emergency_contacts(responsible_id);
create index if not exists guardian_relationships_responsible_id_idx
  on public.guardian_relationships(responsible_id);
create index if not exists guardian_relationships_dependent_id_idx
  on public.guardian_relationships(dependent_id);

alter table public.emergency_contacts enable row level security;
alter table public.guardian_relationships enable row level security;

drop policy if exists emergency_contacts_owner_all on public.emergency_contacts;
create policy emergency_contacts_owner_all on public.emergency_contacts
  for all to authenticated
  using (auth.uid() = responsible_id)
  with check (auth.uid() = responsible_id);

drop policy if exists guardian_relationships_owner_all on public.guardian_relationships;
create policy guardian_relationships_owner_all on public.guardian_relationships
  for all to authenticated
  using (auth.uid() = responsible_id)
  with check (auth.uid() = responsible_id and created_by = auth.uid());
