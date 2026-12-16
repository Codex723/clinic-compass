-- CI assertions against the real migrations and seed, throwaway database.
-- Any failure raises and fails the job. No real data exists here.
do $$
declare r jsonb; n integer; h text := repeat('a', 64); h2 text := repeat('b', 64);
begin
  select count(*) into n from public.areas;        if n <> 6   then raise exception 'areas %', n; end if;
  select count(*) into n from public.clinics;      if n <> 18  then raise exception 'clinics %', n; end if;
  select count(*) into n from public.opening_hours; if n <> 126 then raise exception 'hours %', n; end if;
  select count(*) into n from public.clinics where not is_demo;
  if n <> 0 then raise exception 'a seeded clinic lost its demo label'; end if;
  select count(*) into n from information_schema.columns
    where table_schema = 'public' and table_name like 'public_%' and column_name = 'device_token_hash';
  if n <> 0 then raise exception 'a public view exposes device hashes'; end if;

  r := public.submit_queue_report('clinic-1', 'SHORT', h);
  if r ->> 'code' <> 'accepted' then raise exception 'first report %', r; end if;
  r := public.submit_queue_report('clinic-1', 'LONG', h);
  if r ->> 'code' <> 'rate_limited' then raise exception 'rate limit %', r; end if;
  r := public.submit_queue_report('clinic-1', 'SEED', h2);
  if r ->> 'code' <> 'invalid_band' then raise exception 'band %', r; end if;
  r := public.submit_queue_report('nope', 'SHORT', h2);
  if r ->> 'code' <> 'unknown_clinic' then raise exception 'clinic %', r; end if;
  r := public.submit_closure_flag('clinic-1', h);
  if r ->> 'code' <> 'accepted' then raise exception 'closure %', r; end if;
  r := public.submit_closure_flag('clinic-1', h);
  if r ->> 'code' <> 'rate_limited' then raise exception 'closure limit %', r; end if;
  select count(*) into n from public.queue_reports
    where device_token_hash = h and source = 'SEED';
  if n <> 0 then raise exception 'a client minted a SEED report'; end if;

  -- Hardening trigger: duplicate services are refused, row unchanged.
  begin
    update public.clinics set services = array['GENERAL','GENERAL']::public.service_code[]
      where id = 'clinic-1';
    raise exception 'duplicate services accepted';
  exception when check_violation then null; end;
end $$;

-- Anon surface: safe reads only, no base signal tables, no direct writes,
-- no cleanup. Each denial is expected and checked.
set role anon;
do $$
declare n integer;
begin
  select count(*) into n from public.clinics;
  if n <> 18 then raise exception 'anon clinic read %', n; end if;
  perform count(*) from public.public_queue_reports;
  begin perform count(*) from public.queue_reports;
    raise exception 'anon read queue_reports';
  exception when insufficient_privilege then null; end;
  begin insert into public.queue_reports (clinic_id, band, device_token_hash, reported_at, source)
    values ('clinic-1', 'SHORT', repeat('c', 64), now(), 'LIVE');
    raise exception 'anon inserted a report directly';
  exception when insufficient_privilege then null; end;
  begin update public.clinics set name = 'Changed' where id = 'clinic-1';
    raise exception 'anon updated a clinic';
  exception when insufficient_privilege then null; end;
  begin perform public.cleanup_expired_signals();
    raise exception 'anon ran cleanup';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Thin admin: own clinic services yes, another clinic and name no.
insert into public.clinic_admins (clinic_id, user_id)
  values ('clinic-1', '11111111-1111-1111-1111-111111111111')
  on conflict do nothing;
select set_config('test.uid', '11111111-1111-1111-1111-111111111111', false);
set role authenticated;
do $$
declare n integer;
begin
  update public.clinics set temp_closed_until = now() + interval '2 hours' where id = 'clinic-1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'admin could not update own clinic'; end if;
  update public.clinics set temp_closed_until = now() + interval '2 hours' where id = 'clinic-2';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'admin updated another clinic'; end if;
  begin update public.clinics set name = 'Changed' where id = 'clinic-1';
    raise exception 'admin renamed a clinic';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'clinic compass sql assertions passed' as result;
