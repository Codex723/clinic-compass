-- Clinic Compass backend hardening, 2026-12-16. Additive only.
-- Nothing here deletes, rewrites or relabels a row, and no policy or grant
-- is widened. Demo clinics stay is_demo, reports stay community reported
-- signals, and there is still no diagnosis, triage, slip or appointment
-- data anywhere in this schema.

-- The cleanup scan and the admin lookup were the two unindexed hot paths.
create index if not exists closure_flags_received_idx
  on public.closure_flags (received_at);
create index if not exists clinic_admins_by_user_idx
  on public.clinic_admins (user_id);

-- A clinic an admin can edit must still be a coherent clinic: services
-- with no duplicates and no nulls, and a temporary closure that is
-- temporary. Past values stay allowed so a closure can be cleared by time.
create or replace function public.check_clinic_shape()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (select 1 from unnest(new.services) as s where s is null)
     or cardinality(new.services) <>
        (select count(distinct s) from unnest(new.services) as s) then
    raise exception 'services must be distinct and non-null'
      using errcode = 'check_violation';
  end if;
  if new.temp_closed_until is not null
     and new.temp_closed_until > now() + interval '30 days' then
    raise exception 'temp_closed_until is at most 30 days ahead'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists clinics_check_shape on public.clinics;
create trigger clinics_check_shape
  before insert or update on public.clinics
  for each row execute function public.check_clinic_shape();

-- Signal timestamps the RPCs already guarantee, stated in the database too.
-- NOT VALID: new and updated rows are checked at once, and a surprising old
-- row can neither fail a deploy nor be silently removed. Audit, then
-- VALIDATE CONSTRAINT when the owner is satisfied.
alter table public.queue_reports
  add constraint queue_reports_times_check
  check (reported_at <= received_at + interval '10 minutes'
         and reported_at >= received_at - interval '7 days') not valid;
alter table public.closure_flags
  add constraint closure_flags_times_check
  check (reported_at <= received_at + interval '10 minutes'
         and reported_at >= received_at - interval '7 days') not valid;
alter table public.areas
  add constraint areas_sort_order_check check (sort_order >= 0) not valid;

-- Same safe projections, now security_barrier so a caller supplied
-- predicate cannot be pushed below the window filter.
create or replace view public.public_queue_reports
  with (security_barrier = true) as
  select id, clinic_id, band, reported_at, received_at, source
  from public.queue_reports
  where reported_at >= now() - interval '4 hours'
    and reported_at <= now() + interval '10 minutes';

create or replace view public.public_closure_flags
  with (security_barrier = true) as
  select id, clinic_id, reported_at
  from public.closure_flags
  where reported_at >= now() - interval '3 hours'
    and reported_at <= now() + interval '10 minutes';

-- Trigger helpers are not an API. Reassert the public surface in one place.
revoke all on function public.touch_updated_at() from public, anon, authenticated;
revoke all on function public.check_clinic_shape() from public, anon, authenticated;
grant select on public.public_queue_reports, public.public_closure_flags
  to anon, authenticated;
