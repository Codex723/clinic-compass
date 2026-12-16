-- Clinic Compass — Supabase (Postgres) schema for the preview backend.
--
-- Design rules, from product/DATABASE.md:
--   * No patient data, no visit slips, no care-need stored against an
--     identity. Slips live on the device and do not exist here.
--   * Public may read areas / clinics / hours and SAFE report projections
--     only. Device token hashes are never readable by anon/authenticated.
--   * Public writes go only through guarded SECURITY DEFINER RPCs. There is
--     no INSERT policy on queue_reports or closure_flags for anyone.
--   * Clinic admins may update only their own clinic and its hours.
--   * Nobody updates or deletes reports through the API; a 7-day cleanup
--     function is the only deleter, and only service_role may run it.
--   * Times: opening hours are Africa/Lagos wall-clock "HH:MM" text;
--     report timestamps are timestamptz. '00:00'-'00:00' means 24 hours,
--     closes_at < opens_at means overnight (handled by the tested
--     open-now function in the app).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums
do $$ begin
  create type public.service_code as enum
    ('GENERAL', 'CHILD', 'MATERNAL', 'DENTAL', 'PHARMACY', 'LAB');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.queue_band as enum
    ('SHORT', 'MODERATE', 'LONG', 'VERY_LONG');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_source as enum ('LIVE', 'OFFLINE_SYNC', 'SEED');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- tables
create table if not exists public.areas (
  id          text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  name        text not null check (char_length(name) between 1 and 80),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  sort_order  integer not null default 0
);

create table if not exists public.clinics (
  id                text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  slug              text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,95}$'),
  name              text not null check (char_length(name) between 1 and 140),
  area_id           text not null references public.areas (id) on delete restrict,
  services          public.service_code[] not null
                      check (cardinality(services) between 1 and 6),
  address           text not null check (char_length(address) between 1 and 240),
  -- Required on purpose: landmark directions are what people actually use.
  landmark          text not null check (char_length(landmark) between 1 and 240),
  phone             text check (phone is null or phone ~ '^\+?[0-9 ]{7,20}$'),
  lat               double precision not null check (lat between -90 and 90),
  lng               double precision not null check (lng between -180 and 180),
  is_demo           boolean not null default true,
  temp_closed_until timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
-- Note: there is deliberately NO admin/owner column on clinics. The table is
-- publicly readable, so ownership lives in clinic_admins, which has no
-- public policy at all. Admin identifiers never reach a client.

create table if not exists public.opening_hours (
  clinic_id   text not null references public.clinics (id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  opens_at    text not null default '08:00'
                check (opens_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  closes_at   text not null default '20:00'
                check (closes_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  is_closed   boolean not null default false,
  primary key (clinic_id, day_of_week)
);

create table if not exists public.clinic_admins (
  clinic_id  text not null references public.clinics (id) on delete cascade,
  -- Supabase Auth user id (no FK into the auth schema on purpose). Rows are
  -- created by the project owner in the dashboard/SQL editor, never by the app.
  user_id    uuid not null,
  created_at timestamptz not null default now(),
  primary key (clinic_id, user_id)
);

create table if not exists public.queue_reports (
  id                uuid primary key default gen_random_uuid(),
  clinic_id         text not null references public.clinics (id) on delete cascade,
  band              public.queue_band not null,
  -- SHA-256 hex of a random device token. Never selected by any view/policy.
  device_token_hash text not null check (device_token_hash ~ '^[a-f0-9]{64}$'),
  reported_at       timestamptz not null,
  received_at       timestamptz not null default now(),
  source            public.report_source not null
);

create table if not exists public.closure_flags (
  id                uuid primary key default gen_random_uuid(),
  clinic_id         text not null references public.clinics (id) on delete cascade,
  device_token_hash text not null check (device_token_hash ~ '^[a-f0-9]{64}$'),
  reported_at       timestamptz not null,
  received_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------- indexes
create index if not exists clinics_by_area_idx
  on public.clinics (area_id);
-- slug is already unique, which provides the bySlug index.
create index if not exists opening_hours_by_clinic_idx
  on public.opening_hours (clinic_id);
-- The only hot query: recent reports per clinic.
create index if not exists queue_reports_by_clinic_time_idx
  on public.queue_reports (clinic_id, reported_at desc);
create index if not exists queue_reports_by_device_idx
  on public.queue_reports (device_token_hash, clinic_id, received_at desc);
create index if not exists queue_reports_received_idx
  on public.queue_reports (received_at);
create index if not exists closure_flags_by_clinic_time_idx
  on public.closure_flags (clinic_id, reported_at desc);
create index if not exists closure_flags_by_device_idx
  on public.closure_flags (device_token_hash, clinic_id, received_at desc);

-- ------------------------------------------------------- updated_at upkeep
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists clinics_touch_updated_at on public.clinics;
create trigger clinics_touch_updated_at
  before update on public.clinics
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------- admin check
-- SECURITY DEFINER because clinic_admins has RLS with no policies: a plain
-- subquery inside a policy would itself be RLS-filtered to zero rows. This
-- function only ever answers about the caller's own auth.uid(), so granting
-- EXECUTE leaks nothing.
create or replace function public.is_clinic_admin(p_clinic_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.clinic_admins
    where clinic_id = p_clinic_id and user_id = auth.uid()
  );
$$;

-- ------------------------------------------------------------------- RLS
alter table public.areas         enable row level security;
alter table public.clinics       enable row level security;
alter table public.opening_hours enable row level security;
alter table public.clinic_admins enable row level security;  -- no policies: owner-only
alter table public.queue_reports enable row level security;  -- no policies: RPC/view only
alter table public.closure_flags enable row level security;  -- no policies: RPC/view only

drop policy if exists areas_public_read on public.areas;
create policy areas_public_read on public.areas
  for select to anon, authenticated using (true);

drop policy if exists clinics_public_read on public.clinics;
create policy clinics_public_read on public.clinics
  for select to anon, authenticated using (true);

drop policy if exists hours_public_read on public.opening_hours;
create policy hours_public_read on public.opening_hours
  for select to anon, authenticated using (true);

-- Thin admin: update own clinic / own hours only. No insert, no delete.
-- WITH CHECK re-tests the (possibly changed) id, so an admin cannot rename
-- their clinic id into someone else's row or move hours to another clinic.
drop policy if exists clinics_admin_update on public.clinics;
create policy clinics_admin_update on public.clinics
  for update to authenticated
  using (public.is_clinic_admin(id))
  with check (public.is_clinic_admin(id));

drop policy if exists hours_admin_update on public.opening_hours;
create policy hours_admin_update on public.opening_hours
  for update to authenticated
  using (public.is_clinic_admin(clinic_id))
  with check (public.is_clinic_admin(clinic_id));

-- ------------------------------------------------------- safe public views
-- Deliberately NOT security_invoker: the base tables grant anon nothing, and
-- these owner-run views are the single, auditable projection the public can
-- see. No device_token_hash, no rows older than the window ranking uses.
-- (Supabase's linter flags definer views in general; here that is the point,
-- and the projection above is why it is safe.)
create or replace view public.public_queue_reports as
  select id, clinic_id, band, reported_at, received_at, source
  from public.queue_reports
  where reported_at >= now() - interval '4 hours'
    and reported_at <= now() + interval '10 minutes';

create or replace view public.public_closure_flags as
  select id, clinic_id, reported_at
  from public.closure_flags
  where reported_at >= now() - interval '3 hours'
    and reported_at <= now() + interval '10 minutes';
-- The closure RPC allows one flag per device/clinic/3h, so two rows for a
-- clinic in this view are necessarily two distinct devices — the demotion
-- rule works without ever exposing a hash.

-- ------------------------------------------------------------ guarded RPCs
-- Expected rejections are returned as data ({ok:false, code:...}), not
-- raised, so clients get a stable code and no internal error detail.
create or replace function public.submit_queue_report(
  p_clinic_id         text,
  p_band              text,
  p_device_token_hash text,
  p_reported_at       timestamptz default now(),
  p_offline           boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now      timestamptz := now();
  v_reported timestamptz;
begin
  if p_band is null or p_band not in ('SHORT', 'MODERATE', 'LONG', 'VERY_LONG') then
    return jsonb_build_object('ok', false, 'code', 'invalid_band');
  end if;
  if p_device_token_hash is null or p_device_token_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_device');
  end if;
  if not exists (select 1 from public.clinics where id = p_clinic_id) then
    return jsonb_build_object('ok', false, 'code', 'unknown_clinic');
  end if;

  -- Clamp device time to server now +/- 10 minutes (DATABASE.md). See
  -- docs/SECURITY.md for the offline-age trade-off this creates.
  v_reported := least(v_now + interval '10 minutes',
                      greatest(v_now - interval '10 minutes',
                               coalesce(p_reported_at, v_now)));

  -- Serialize same device+clinic so two parallel requests cannot both pass
  -- the rate-limit check.
  perform pg_advisory_xact_lock(
    hashtextextended('queue:' || p_device_token_hash || ':' || p_clinic_id, 0));

  if exists (
    select 1 from public.queue_reports
    where device_token_hash = p_device_token_hash
      and clinic_id = p_clinic_id
      and received_at > v_now - interval '30 minutes'
  ) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  insert into public.queue_reports
    (clinic_id, band, device_token_hash, reported_at, received_at, source)
  values
    (p_clinic_id,
     p_band::public.queue_band,
     p_device_token_hash,
     v_reported,
     v_now,
     -- Source is server-controlled: a client can never create a SEED report.
     case when p_offline then 'OFFLINE_SYNC'::public.report_source
          else 'LIVE'::public.report_source end);

  return jsonb_build_object('ok', true, 'code', 'accepted', 'reported_at', v_reported);
end;
$$;

create or replace function public.submit_closure_flag(
  p_clinic_id         text,
  p_device_token_hash text,
  p_reported_at       timestamptz default now(),
  p_offline           boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now      timestamptz := now();
  v_reported timestamptz;
begin
  -- p_offline is accepted for a symmetric client contract; closure flags
  -- store no source, so it changes nothing server-side.
  if p_device_token_hash is null or p_device_token_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_device');
  end if;
  if not exists (select 1 from public.clinics where id = p_clinic_id) then
    return jsonb_build_object('ok', false, 'code', 'unknown_clinic');
  end if;

  v_reported := least(v_now + interval '10 minutes',
                      greatest(v_now - interval '10 minutes',
                               coalesce(p_reported_at, v_now)));

  perform pg_advisory_xact_lock(
    hashtextextended('closure:' || p_device_token_hash || ':' || p_clinic_id, 0));

  -- One flag per device/clinic/3h: demotion needs a second real device.
  if exists (
    select 1 from public.closure_flags
    where device_token_hash = p_device_token_hash
      and clinic_id = p_clinic_id
      and received_at > v_now - interval '3 hours'
  ) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  insert into public.closure_flags
    (clinic_id, device_token_hash, reported_at, received_at)
  values (p_clinic_id, p_device_token_hash, v_reported, v_now);

  return jsonb_build_object('ok', true, 'code', 'accepted', 'reported_at', v_reported);
end;
$$;

-- --------------------------------------------------------------- 7-day TTL
-- Reports are signals, not records. Schedule daily with pg_cron if the
-- project enables it, e.g.:
--   select cron.schedule('clinic-compass-cleanup', '17 3 * * *',
--                        $$select public.cleanup_expired_signals()$$);
-- Not enabled here: no extension is turned on behind the owner's back.
create or replace function public.cleanup_expired_signals()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reports integer;
  v_flags   integer;
begin
  delete from public.queue_reports where received_at < now() - interval '7 days';
  get diagnostics v_reports = row_count;
  delete from public.closure_flags where received_at < now() - interval '7 days';
  get diagnostics v_flags = row_count;
  return jsonb_build_object('queue_reports_deleted', v_reports,
                            'closure_flags_deleted', v_flags);
end;
$$;

-- ------------------------------------------------------------------ grants
-- Start from nothing, then grant exactly the surface above. (Supabase grants
-- broad table privileges to anon/authenticated by default; RLS still applies,
-- but revoking keeps the real surface readable in one place.)
revoke all on public.areas, public.clinics, public.opening_hours,
              public.clinic_admins, public.queue_reports, public.closure_flags
  from anon, authenticated;
grant select on public.areas, public.clinics, public.opening_hours
  to anon, authenticated;
-- Column-level, not table-level: even their own clinic's name, slug, demo
-- label and coordinates are not admin-editable. Thin admin means thin.
grant update (services, temp_closed_until) on public.clinics to authenticated;
grant update (opens_at, closes_at, is_closed) on public.opening_hours to authenticated;
grant select on public.public_queue_reports, public.public_closure_flags
  to anon, authenticated;

revoke all on function public.is_clinic_admin(text) from public, anon;
grant execute on function public.is_clinic_admin(text) to authenticated;

revoke all on function public.submit_queue_report(text, text, text, timestamptz, boolean) from public;
revoke all on function public.submit_closure_flag(text, text, timestamptz, boolean) from public;
grant execute on function public.submit_queue_report(text, text, text, timestamptz, boolean)
  to anon, authenticated;
grant execute on function public.submit_closure_flag(text, text, timestamptz, boolean)
  to anon, authenticated;

revoke all on function public.cleanup_expired_signals() from public, anon, authenticated;
-- service_role (server-side only, never in the app) keeps execute by default
-- in Supabase; grant explicitly so plain-Postgres review shows the intent.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.cleanup_expired_signals() to service_role;
  end if;
end $$;
