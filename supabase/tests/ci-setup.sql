-- CI ONLY. Stands in for the roles and auth.uid() Supabase provides, so the
-- real migrations can run on throwaway Postgres. Never run this on a
-- Supabase project, where all of it already exists.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('test.uid', true), '')::uuid
$$;
grant usage on schema public, auth to anon, authenticated, service_role;
