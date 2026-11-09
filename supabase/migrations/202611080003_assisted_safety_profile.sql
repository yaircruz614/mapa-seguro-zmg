-- Perfil de seguridad para personas que requieren apoyo.

alter type public.user_role add value if not exists 'ASSISTED';

create table if not exists public.assisted_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  full_name text,
  preferred_name text,
  birth_date date,
  city text,
  contact_phone text,
  blood_type text,
  allergies text,
  medications text,
  medical_conditions text,
  support_needs text,
  emergency_notes text,
  communication_preferences jsonb not null default '[]'::jsonb,
  accessibility_needs jsonb not null default '[]'::jsonb,
  mobility_needs jsonb not null default '[]'::jsonb,
  orientation_notes text,
  profile_status text not null default 'INCOMPLETE'
    check (profile_status in ('INCOMPLETE', 'PENDING', 'ACTIVE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.assisted_profiles (user_id)
select id from public.users
where role = 'ASSISTED'
on conflict (user_id) do nothing;

create or replace function public.create_role_profile()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.role = 'TUTOR' then
    insert into public.tutor_profiles (user_id) values (new.id) on conflict do nothing;
  elsif new.role = 'STUDENT' then
    insert into public.student_profiles (user_id) values (new.id) on conflict do nothing;
  elsif new.role = 'PARENT' then
    insert into public.parent_profiles (user_id) values (new.id) on conflict do nothing;
  elsif new.role = 'ASSISTED' then
    insert into public.assisted_profiles (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end;
$$;

alter table public.assisted_profiles enable row level security;

drop policy if exists assisted_profiles_own on public.assisted_profiles;
create policy assisted_profiles_own on public.assisted_profiles
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists assisted_profiles_guardian_read on public.assisted_profiles;
create policy assisted_profiles_guardian_read on public.assisted_profiles
  for select to authenticated
  using (
    exists (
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
    exists (
      select 1
      from public.guardian_relationships
      where guardian_relationships.dependent_id = assisted_profiles.user_id
        and guardian_relationships.responsible_id = auth.uid()
        and guardian_relationships.status = 'ACTIVE'
    )
  )
  with check (
    exists (
      select 1
      from public.guardian_relationships
      where guardian_relationships.dependent_id = assisted_profiles.user_id
        and guardian_relationships.responsible_id = auth.uid()
        and guardian_relationships.status = 'ACTIVE'
    )
  );
