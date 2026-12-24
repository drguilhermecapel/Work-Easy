-- Plan DM-11: expected answer date, only the refused documents sent again, and the notice of the result. Fictitious data only.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_deployment set environment = 'live';
update private.ride_network set module_enabled = true where environment = 'live';
insert into private.ride_area_authorizations (area, legal_ref, privacy_ref, ops_ref, until_at, quote_enabled)
  values ('Teste', 'LEGAL', 'PRIV', 'OPS', now() + interval '30 days', true);
insert into private.ride_dossier_policy (approval_ref, privacy_version, until_at, retention_days) values ('ficticio-253', 'v1', now() + interval '30 days', 30);
insert into public.ride_drivers (id, vehicle, environment, status) values (tests.uid('client_a'), 'compact', 'live', 'pending');
insert into public.platform_settings (key, value, internal) values ('notify_failover_enabled', 'true', true)
  on conflict (key) do update set value = 'true';
create temp table t253 (k text primary key, id uuid);
grant all on t253 to authenticated;
create function pg_temp.send(p_kinds text[]) returns void language plpgsql as $$
declare k text; v_path text; d uuid := (select id from t253 where t253.k = 'dossier');
begin
  foreach k in array p_kinds loop
    v_path := tests.uid('client_a') || '/' || d || '/' || k || '-' || gen_random_uuid() || '.jpg';
    insert into storage.objects (bucket_id, name) values ('ride-driver-files', v_path);
    perform public.ride_dossier_attach(tests.uid('client_a'), d, k, v_path);
  end loop;
end $$;
create function pg_temp.files() returns text[] language sql security definer as $$
  select array_agg(kind order by kind) from private.ride_dossier_files where dossier_id = (select id from t253 where k = 'dossier') and not replaced $$;
create function pg_temp.today() returns date language sql security definer as $$ select private.sp_date(now()) $$;
create function pg_temp.expected() returns date language sql security definer as $$ select private.add_business_days(private.sp_date(now()), 3) $$;
grant execute on function pg_temp.files(), pg_temp.today(), pg_temp.expected() to authenticated;

-- Who may call -----------------------------------------------------------------------------------------------
select is_empty($$select f from unnest(array['public.ride_return_dossier(uuid,text[],text)', 'public.ride_reopen_dossier(uuid)',
  'public.ride_dossier_due()', 'public.ride_dossier_queue()']) f
  where not has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute')$$, 'only signed-in accounts call the four functions');

-- The date ---------------------------------------------------------------------------------------------------
select is(private.add_business_days('2030-05-03', 3), '2030-05-08'::date, 'a Friday plus three business days is the next Wednesday');
select tests.authenticate_as('client_a');
select is(public.ride_dossier_due(), null::jsonb, 'without a dossier there is no date');
insert into t253 values ('dossier', public.ride_begin_dossier('Nome Fictício', 'ABC1D23', 'Sedã Teste', 'TESTE-253', 'v1'));
select is(public.ride_dossier_due() -> 'due_on', 'null'::jsonb, 'a draft has no date');
select tests.clear_authentication();
select pg_temp.send(array['driver_photo', 'vehicle_photo', 'driver_license', 'municipal_permit', 'vehicle_license', 'vehicle_certificate', 'insurance']);
select tests.authenticate_as('client_a');
select ok(public.ride_submit_dossier((select id from t253 where k = 'dossier')), 'the seven photos go to review');
select is((public.ride_dossier_due() ->> 'due_on')::date, pg_temp.expected(), 'the driver reads the date, in business days from the sending');
select is(public.ride_dossier_due() -> 'late', 'false'::jsonb, 'which has not passed');
select throws_ok($$select * from public.ride_dossier_queue()$$, 'P0001', 'not_allowed', 'a driver does not read the queue');
select throws_ok($$select public.ride_return_dossier((select id from t253 where k = 'dossier'), '{}', 'tentativa')$$, 'P0001', 'not_allowed', 'nor returns a dossier');
select tests.authenticate_as('client_b');
select is(public.ride_dossier_due(), null::jsonb, 'another account reads nothing of it');
select throws_ok($$select public.ride_reopen_dossier((select id from t253 where k = 'dossier'))$$, 'P0001', 'not_allowed', 'nor opens it');

-- The queue ----------------------------------------------------------------------------------------------------
select tests.authenticate_as('admin');
select results_eq($$select driver_id, late from public.ride_dossier_queue()$$, $$values (tests.uid('client_a'), false)$$, 'the administrator sees it in time');
select tests.clear_authentication();
select is((select occurrences from private.ops_daily_counts() where id = 'L05'), 0::bigint, 'and the daily e-mail is silent');
update private.ride_dossiers set due_on = private.sp_date(now()) - 1;
select is((select occurrences from private.ops_daily_counts() where id = 'L05'), 1::bigint, 'after the date the daily e-mail tells');
select tests.authenticate_as('admin');
select results_eq($$select late from public.ride_dossier_queue()$$, $$values (true)$$, 'and the queue marks it');

-- Only what was refused ------------------------------------------------------------------------------------------
select throws_ok($$select public.ride_return_dossier((select id from t253 where k = 'dossier'), array['outra_coisa'], 'Motivo qualquer')$$,
  'P0001', 'invalid_input', 'an unknown document is refused');
select ok(public.ride_return_dossier((select id from t253 where k = 'dossier'), array['insurance', 'driver_license', 'insurance'], 'Fotos escuras'), 'the administrator returns two documents');
select is((select count(*) from public.ride_dossier_queue()), 0::bigint, 'it leaves the queue');
select tests.clear_authentication();
select is((select count(*) from public.notifications where user_id = tests.uid('client_a') and template = 'motorista_pendencia' and route = '/motorista'), 1::bigint,
  'one notice, which opens the screen of the driver');
select ok((select params::text not like '%escuras%' from public.notifications where template = 'motorista_pendencia' limit 1), 'without the reason');
select tests.authenticate_as('client_a');
select is(public.ride_dossier_due(), '{"due_on": null, "late": false, "refused": ["driver_license", "insurance"], "can_reopen": true}'::jsonb, 'the driver reads what to send again');
select ok(public.ride_reopen_dossier((select id from t253 where k = 'dossier')), 'and opens it');
select ok(public.ride_reopen_dossier((select id from t253 where k = 'dossier')), 'a repeated tap changes nothing');
select is(pg_temp.files(), array['driver_photo', 'municipal_permit', 'vehicle_certificate', 'vehicle_license', 'vehicle_photo'], 'with the five accepted photos in place');
select is(public.ride_dossier() #>> '{dossier,reason}', 'Fotos escuras', 'and the reason still on the screen');
select throws_ok($$select public.ride_submit_dossier((select id from t253 where k = 'dossier'))$$, 'P0001', 'documents_missing', 'it cannot go back without the two');
select tests.clear_authentication();
select is((select status from public.ride_drivers where id = tests.uid('client_a')), 'pending', 'the driver waits again');
select pg_temp.send(array['driver_license', 'insurance']);
select tests.authenticate_as('client_a');
select ok(public.ride_submit_dossier((select id from t253 where k = 'dossier')), 'with the two photos it goes back to review');
select is(public.ride_dossier_due() -> 'refused', '[]'::jsonb, 'nothing refused any more');
select is(public.ride_dossier_due() -> 'late', 'false'::jsonb, 'and a new date');

-- Approved, and a suspension ----------------------------------------------------------------------------------------
select tests.authenticate_as('admin');
select ok(public.ride_decide_dossier((select id from t253 where k = 'dossier'), true, pg_temp.today() + 9, pg_temp.today() + 9, pg_temp.today() + 9, ''), 'approved');
select tests.clear_authentication();
select is((select count(*) from public.notifications where user_id = tests.uid('client_a') and template = 'motorista_aprovado'), 1::bigint, 'one notice of the approval');
select tests.authenticate_as('admin');
select ok(public.ride_return_dossier((select id from t253 where k = 'dossier'), array['insurance'], 'Seguro cancelado'), 'an approved one can be returned too');
select tests.clear_authentication();
select ok(not private.ride_driver_valid(tests.uid('client_a'), private.sp_date(now())), 'which takes the driver out');

-- A new text of the notice asks for a new acceptance ----------------------------------------------------------------
update private.ride_dossier_policy set privacy_version = 'v2';
select tests.authenticate_as('client_a');
select is(public.ride_dossier_due() -> 'can_reopen', 'false'::jsonb, 'with another version of the notice the registration starts over');
select throws_ok($$select public.ride_reopen_dossier((select id from t253 where k = 'dossier'))$$, 'P0001', 'invalid_transition', 'and does not reopen');
select tests.clear_authentication();

-- Notices follow the switch ------------------------------------------------------------------------------------------
update private.ride_dossier_policy set privacy_version = 'v1';
delete from public.notifications where template like 'motorista_%';
update public.platform_settings set value = 'false' where key = 'notify_failover_enabled';
select tests.authenticate_as('client_a');
select ok(public.ride_reopen_dossier((select id from t253 where k = 'dossier')), 'reopened');
select tests.clear_authentication();
select pg_temp.send(array['insurance']);
select tests.authenticate_as('client_a');
select ok(public.ride_submit_dossier((select id from t253 where k = 'dossier')), 'sent');
select tests.authenticate_as('admin');
select ok(public.ride_return_dossier((select id from t253 where k = 'dossier'), '{}', 'Placa diferente'), 'returned with nothing to photograph again');
select tests.clear_authentication();
select is((select count(*) from public.notifications where template like 'motorista_%'), 0::bigint, 'with the switch off there is no notice');

select * from finish();
rollback;
