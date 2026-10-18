-- Ejecutar después de 202609210002a_add_admin_role.sql.
alter type public.user_role add value if not exists 'ASSISTED';
