-- Ejecutar y confirmar esta consulta por separado antes de 202609210002_admin_rbac.sql.
-- PostgreSQL no permite usar un valor de enum recién creado en la misma transacción.
alter type public.user_role add value if not exists 'ADMIN';