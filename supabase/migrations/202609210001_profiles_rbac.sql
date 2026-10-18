-- Mapa seguro ZMG: usuarios, onboarding, perfiles y RBAC.
-- Ejecutar en Supabase SQL Editor o con Supabase CLI.

do $$
begin
  create type public.user_role as enum ('TUTOR', 'STUDENT', 'PARENT');
exception
  when duplicate_object then null;
end $$;

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tutor_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  specialties text[] not null default '{}',
  hourly_rate numeric(10, 2) check (hourly_rate is null or hourly_rate >= 0),
  is_verified boolean not null default false
);

create table public.student_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  education_level text,
  goals text,
  parent_id uuid references public.users(id) on delete set null
);

create table public.parent_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  relationship text
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.users (id) values (new.id);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

insert into public.users (id)
select id from auth.users
on conflict (id) do nothing;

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
  end if;
  return new;
end;
$$;

drop trigger if exists on_user_role_selected on public.users;
create trigger on_user_role_selected
after insert or update of role on public.users
for each row when (new.role is not null)
execute procedure public.create_role_profile();

create or replace function public.prevent_role_change()
returns trigger
language plpgsql
as $$
begin
  if old.role is not null and new.role is distinct from old.role then
    raise exception 'A user role cannot be changed after onboarding';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists before_user_role_update on public.users;
create trigger before_user_role_update
before update on public.users
for each row execute procedure public.prevent_role_change();

alter table public.users enable row level security;
alter table public.tutor_profiles enable row level security;
alter table public.student_profiles enable row level security;
alter table public.parent_profiles enable row level security;

drop policy if exists users_read_own on public.users;
create policy users_read_own on public.users for select to authenticated using (auth.uid() = id);
drop policy if exists users_complete_onboarding on public.users;
create policy users_complete_onboarding on public.users for update to authenticated
using (auth.uid() = id and role is null)
with check (auth.uid() = id and role is not null);

drop policy if exists tutor_profiles_own on public.tutor_profiles;
create policy tutor_profiles_own on public.tutor_profiles for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists student_profiles_own on public.student_profiles;
create policy student_profiles_own on public.student_profiles for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists parent_profiles_own on public.parent_profiles;
create policy parent_profiles_own on public.parent_profiles for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
