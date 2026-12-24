-- Opens (or extends) a 30-day rehearsal window of the own ride network in the ensaio project
-- (plan EN-01, derived from supabase/tests/database/149_ride_live_flow.test.sql). Run ONLY by
-- .github/workflows/ensaio.yml, never by hand, never against production. Safe to run again:
-- every step updates what is there or adds what is missing.
--
-- Input: the workflow puts in front of this file a temporary table built from the secrets of
-- the "ensaio" environment, so no e-mail ever enters the repository or the run log:
--   create temp table ensaio_contas (papel text, email text);   -- papel: admin, motorista, passageiro
-- The accounts already exist (scripts/ensaio_auth.py creates them first).
--
-- What it does NOT do: approve drivers (each driver sends the dossier in the app and an admin
-- approves it in /admin, as in production), turn on ride payment (the real mode charges only
-- through production Asaas; Pix, tip, disputes and load are proved on the local stack).

do $$
declare
  v_marked boolean := false;
begin
  -- Dynamic SQL: on a database without the mark, the table does not even exist
  if to_regclass('private.ensaio_marker') is not null then
    execute 'select exists (select 1 from private.ensaio_marker)' into v_marked;
  end if;
  if not v_marked then
    raise exception 'ensaio_janela: banco sem a marca de ensaio. Nada foi alterado.';
  end if;
  if to_regclass('pg_temp.ensaio_contas') is null then
    raise exception 'ensaio_janela: faltou a lista de contas (ensaio_contas). Rode pelo workflow do ensaio.';
  end if;
  if (select count(*) from pg_temp.ensaio_contas c join auth.users u on lower(u.email) = lower(c.email) where c.papel = 'admin') < 2 then
    raise exception 'ensaio_janela: o plantão precisa de 2 contas administrativas de teste existentes.';
  end if;
end
$$;

-- 1. Real mode, closed: the guard of production refuses to switch with any gate open
update private.ride_network set module_enabled = false, quote_enabled = false, dispatch_enabled = false, monetization_enabled = false
  where (select environment from private.ride_deployment) = 'simulation';
select private.prepare_ride_live_deployment();

-- 2. Administrators of the rehearsal (two, for the four-eyes rule and the duty roster)
insert into public.admins (user_id)
  select u.id from pg_temp.ensaio_contas c join auth.users u on lower(u.email) = lower(c.email) where c.papel = 'admin'
  on conflict do nothing;

-- 3. Network gates and the three districts of the launch cell, for 30 days
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true, monetization_enabled = false
  where environment = 'live';
insert into private.ride_area_authorizations (area, legal_ref, privacy_ref, ops_ref, until_at, quote_enabled, dispatch_enabled, monetization_enabled)
  select area, 'ENSAIO-SEM-VALOR-LEGAL', 'ENSAIO-SEM-VALOR-LEGAL', 'ENSAIO-JANELA', now() + interval '30 days', true, true, false
  from (values ('Vila Mariana'), ('Saúde'), ('Moema')) a(area)
  on conflict (area) do update set until_at = excluded.until_at, quote_enabled = true, dispatch_enabled = true, monetization_enabled = false;

-- 4. Approach matrix in minutes between the districts (to be replaced by the router of EN-02)
insert into private.ride_approach_routes (environment, origin_area, destination_area, minutes, reference, valid_until)
  select 'live', o, d, m, 'ENSAIO-MATRIZ', now() + interval '30 days'
  from (values
    ('Vila Mariana', 'Vila Mariana', 6), ('Saúde', 'Saúde', 6), ('Moema', 'Moema', 6),
    ('Vila Mariana', 'Saúde', 10), ('Saúde', 'Vila Mariana', 10),
    ('Vila Mariana', 'Moema', 10), ('Moema', 'Vila Mariana', 10),
    ('Saúde', 'Moema', 12), ('Moema', 'Saúde', 12)
  ) r(o, d, m)
  on conflict (environment, origin_area, destination_area) do update set minutes = excluded.minutes, reference = excluded.reference, valid_until = excluded.valid_until;

-- 4b. Where each district is, so that a phone standing there is recognised (DM-02). Rough rectangles, for the rehearsal only
delete from private.ride_route_areas where environment = 'live' and source_ref = 'ENSAIO-RETANGULO';
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('live', 'Vila Mariana', '((-46.655,-23.605),(-46.655,-23.570),(-46.620,-23.570),(-46.620,-23.605))', 'ENSAIO-RETANGULO'),
  ('live', 'Moema', '((-46.690,-23.625),(-46.690,-23.585),(-46.655,-23.585),(-46.655,-23.625))', 'ENSAIO-RETANGULO'),
  ('live', 'Saúde', '((-46.655,-23.640),(-46.655,-23.605),(-46.605,-23.605),(-46.605,-23.640))', 'ENSAIO-RETANGULO');
insert into private.ride_market_areas (environment, market, area)
  select 'live', 'sao-paulo', area from (values ('Vila Mariana'), ('Saúde'), ('Moema')) a(area) on conflict do nothing;

-- 5. Tariff (only when the rehearsal has none) and the receipt and dossier policies
insert into private.ride_tariffs (environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
  select 'live', now() - interval '1 minute', 500, 200, 40, 1200, 1000
  where not exists (select 1 from private.ride_tariffs where environment = 'live');
insert into private.ride_receipt_policy (environment, approval_ref, receipt_retention_days, export_enabled, approved_until)
  values ('live', 'ENSAIO-SEM-VALOR-LEGAL', 7, true, now() + interval '30 days')
  on conflict (environment) do update set export_enabled = true, approved_until = excluded.approved_until;
insert into private.ride_dossier_policy (approval_ref, privacy_version, until_at, retention_days)
  values ('ENSAIO-SEM-VALOR-LEGAL', 'ensaio', now() + interval '30 days', 7)
  on conflict (singleton) do update set until_at = excluded.until_at;

-- 6. Pilot with a ceiling, duty roster of the two test administrators and its support channel
do $$
declare
  v_pilot uuid;
  v_coverage uuid;
  v_lead uuid;
  v_backup uuid;
  v_lead_email text;
begin
  select u.id, u.email into v_lead, v_lead_email
    from pg_temp.ensaio_contas c join auth.users u on lower(u.email) = lower(c.email)
    where c.papel = 'admin' order by lower(c.email) limit 1;
  select u.id into v_backup
    from pg_temp.ensaio_contas c join auth.users u on lower(u.email) = lower(c.email)
    where c.papel = 'admin' and u.id <> v_lead order by lower(c.email) limit 1;

  select id into v_pilot from private.ride_pilot
    where approved_ref = 'ENSAIO-JANELA' and period @> now() order by lower(period) desc limit 1;
  if v_pilot is null then
    insert into private.ride_pilot (period, approved_ref, budget_cents)
      values (tstzrange(now(), now() + interval '30 days'), 'ENSAIO-JANELA', 1000000)
      returning id into v_pilot;
  else
    update private.ride_pilot set period = tstzrange(lower(period), now() + interval '30 days') where id = v_pilot;
  end if;

  select id into v_coverage from private.ride_coverage where pilot = v_pilot order by lower(period) desc limit 1;
  if v_coverage is null then
    insert into private.ride_coverage (pilot, period, lead_id, backup_id)
      select v_pilot, period, v_lead, v_backup from private.ride_pilot where id = v_pilot
      returning id into v_coverage;
  else
    update private.ride_coverage c set period = p.period, lead_id = v_lead, backup_id = v_backup
      from private.ride_pilot p where c.id = v_coverage and p.id = v_pilot;
  end if;

  insert into private.ride_support_channels (coverage_id, channel, address, team, verified_ref)
    values (v_coverage, 'email', v_lead_email, 'Plantão de ensaio', 'ENSAIO-JANELA')
    on conflict (coverage_id) do update set address = excluded.address;
end
$$;

-- 7. Signals: device location on (needed for the trip in the real mode), and value and destination in the offer (DM-05), and the trip shown by a link (CP-09); push of the driver app stays off until the Firebase project of the rehearsal exists
update private.ride_signal_settings set location_enabled = true, offer_details_enabled = true, public_share_enabled = true;

-- 7b. The car on the map since the accept (DM-06), for the 30 days of the window
insert into private.ride_market_dispatch (environment, market, share_from_accept, share_ref, share_until)
  values ('live', 'sao-paulo', true, 'ENSAIO-JANELA', now() + interval '30 days')
  on conflict (environment, market) do update set share_from_accept = true, share_ref = excluded.share_ref, share_until = excluded.share_until;

-- 8. Measurement of journey steps on in the rehearsal (FD-01)
update public.platform_settings set value = 'true'::jsonb where key = 'journey_tracking_enabled';

-- 9. Live inbox of the waiting screens on in the rehearsal (FD-07)
update public.platform_settings set value = 'true'::jsonb where key = 'live_updates_enabled';

-- 10. Notices on the device on in the rehearsal (FD-10); the keys are a step of the workflow
update public.platform_settings set value = 'true'::jsonb where key = 'device_push_enabled';

-- Summary for the run log (counts only, no e-mail)
select
  (select environment from private.ride_deployment) as modo,
  (select count(*) from private.ride_area_authorizations where until_at > now()) as areas_abertas,
  (select max(upper(period)) from private.ride_pilot where approved_ref = 'ENSAIO-JANELA') as janela_ate,
  (select count(*) from public.admins) as administradores,
  (select count(*) from pg_temp.ensaio_contas c join auth.users u on lower(u.email) = lower(c.email) where c.papel = 'motorista') as motoristas_com_conta,
  (select count(*) from pg_temp.ensaio_contas c join auth.users u on lower(u.email) = lower(c.email) where c.papel = 'passageiro') as passageiros_com_conta;
