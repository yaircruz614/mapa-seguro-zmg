-- Extensión del RBAC para el superusuario.
-- No almacena credenciales: crea el admin con el script seed separado.
-- Ejecuta primero 202609210002a_add_admin_role.sql y pulsa Run.
-- Supabase debe confirmar el nuevo valor del enum antes de usarlo en esta migración.

alter table public.users add column if not exists is_suspended boolean not null default false;

create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users
    where id = auth.uid() and role = 'ADMIN'::public.user_role
  );
$$;

revoke all on function public.current_user_is_admin() from public;
grant execute on function public.current_user_is_admin() to authenticated;

-- Sustituye las políticas de usuarios por políticas propias y administrativas.
drop policy if exists users_read_own on public.users;
drop policy if exists users_complete_onboarding on public.users;
drop policy if exists users_admin_all on public.users;
create policy users_read_own on public.users for select to authenticated
using (auth.uid() = id or public.current_user_is_admin());
create policy users_complete_onboarding on public.users for update to authenticated
using (auth.uid() = id and role is null)
with check (auth.uid() = id and role is not null);
create policy users_admin_all on public.users for all to authenticated
using (public.current_user_is_admin())
with check (public.current_user_is_admin());

-- Permisos administrativos sobre perfiles satélite existentes.
drop policy if exists tutor_profiles_admin_all on public.tutor_profiles;
create policy tutor_profiles_admin_all on public.tutor_profiles for all to authenticated
using (public.current_user_is_admin()) with check (public.current_user_is_admin());
drop policy if exists student_profiles_admin_all on public.student_profiles;
create policy student_profiles_admin_all on public.student_profiles for all to authenticated
using (public.current_user_is_admin()) with check (public.current_user_is_admin());
drop policy if exists parent_profiles_admin_all on public.parent_profiles;
create policy parent_profiles_admin_all on public.parent_profiles for all to authenticated
using (public.current_user_is_admin()) with check (public.current_user_is_admin());

-- Campos de verificación usados por el panel. Se crean solo si existe el perfil tutor.
alter table public.tutor_profiles add column if not exists background_check_status text not null default 'PENDING';
alter table public.tutor_profiles add constraint tutor_background_check_status_valid
check (background_check_status in ('PENDING', 'APPROVED', 'REJECTED'));

-- Tablas opcionales para instalaciones que ya gestionen POIs/reportes en PostgreSQL.
do $$
begin
  if to_regclass('public.pois') is not null then
    execute 'alter table public.pois enable row level security';
    execute 'drop policy if exists pois_admin_all on public.pois';
    execute 'create policy pois_admin_all on public.pois for all to authenticated using (public.current_user_is_admin()) with check (public.current_user_is_admin())';
  end if;
  if to_regclass('public.reports') is not null then
    execute 'alter table public.reports enable row level security';
    execute 'drop policy if exists reports_admin_all on public.reports';
    execute 'create policy reports_admin_all on public.reports for all to authenticated using (public.current_user_is_admin()) with check (public.current_user_is_admin())';
  end if;
end $$;
