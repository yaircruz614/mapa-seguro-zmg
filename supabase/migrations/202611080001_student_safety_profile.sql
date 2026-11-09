alter table public.student_profiles
  add column if not exists full_name text,
  add column if not exists preferred_name text,
  add column if not exists birth_date date,
  add column if not exists city text,
  add column if not exists contact_phone text,
  add column if not exists blood_type text,
  add column if not exists allergies text,
  add column if not exists medications text,
  add column if not exists medical_conditions text,
  add column if not exists support_needs text,
  add column if not exists emergency_notes text,
  add column if not exists profile_status text not null default 'INCOMPLETE'
    check (profile_status in ('INCOMPLETE', 'PENDING', 'ACTIVE'));

drop policy if exists student_profiles_own on public.student_profiles;
create policy student_profiles_own on public.student_profiles
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists student_profiles_guardian_read on public.student_profiles;
create policy student_profiles_guardian_read on public.student_profiles
  for select to authenticated
  using (
    exists (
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
    exists (
      select 1
      from public.guardian_relationships
      where guardian_relationships.dependent_id = student_profiles.user_id
        and guardian_relationships.responsible_id = auth.uid()
        and guardian_relationships.status = 'ACTIVE'
    )
  )
  with check (
    exists (
      select 1
      from public.guardian_relationships
      where guardian_relationships.dependent_id = student_profiles.user_id
        and guardian_relationships.responsible_id = auth.uid()
        and guardian_relationships.status = 'ACTIVE'
    )
  );

drop policy if exists guardian_relationships_dependent_read on public.guardian_relationships;
create policy guardian_relationships_dependent_read on public.guardian_relationships
  for select to authenticated
  using (auth.uid() = dependent_id);
