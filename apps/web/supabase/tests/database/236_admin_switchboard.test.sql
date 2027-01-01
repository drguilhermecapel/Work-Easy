-- Plan FD-12: the switchboard of the administration, the validity alerts and the ride signals with four eyes.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('admin_b', 'Admin B');
insert into public.admins (user_id) values (tests.uid('admin_b'));
create function pg_temp.board() returns jsonb language sql as $$ select public.admin_switchboard() $$;
create function pg_temp.setting(p_key text) returns jsonb language sql as $$
  select s from jsonb_array_elements(public.admin_switchboard() -> 'settings') s where s ->> 'key' = p_key
$$;
create function pg_temp.domain(p_domain text) returns jsonb language sql as $$
  select d from jsonb_array_elements(public.admin_switchboard() -> 'rides' -> 'domains') d where d ->> 'domain' = p_domain
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Access ----------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.admin_switchboard()', 'execute')
      and not has_function_privilege('service_role', 'public.admin_switchboard()', 'execute')
      and has_function_privilege('authenticated', 'public.admin_switchboard()', 'execute'), 'only a signed-in person calls the switchboard');
select ok(not has_function_privilege('anon', 'public.report_channel_status(jsonb)', 'execute')
      and not has_function_privilege('authenticated', 'public.report_channel_status(jsonb)', 'execute')
      and has_function_privilege('service_role', 'public.report_channel_status(jsonb)', 'execute'), 'only the functions report the channels');
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r
  where has_table_privilege(r, 'private.channel_status', 'select')
     or has_function_privilege(r, 'private.expiring_items(timestamptz)', 'execute')
     or has_function_privilege(r, 'private.ops_validity_alerts(timestamptz)', 'execute')
     or has_function_privilege(r, 'private.expire_ride_signals(timestamptz)', 'execute')
     or has_function_privilege(r, 'private.ride_activation_apply_signal(jsonb)', 'execute')), 'the helpers are closed to the API roles');
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_switchboard()$$, 'P0001', 'not_allowed', 'a client is refused');
select tests.clear_authentication();

-- Channels: yes or no, never a value ------------------------------------------
select lives_ok($$select public.report_channel_status('{"email": true, "whatsapp": false}')$$, 'the functions report a yes or no');
select throws_ok($$select public.report_channel_status('{"email": "re_segredo"}')$$, 'P0001', 'invalid_input', 'a text is refused');
select throws_ok($$select public.report_channel_status('{"outro": true}')$$, '23514', null, 'an unknown channel is refused');
update private.channel_status set reported_at = now() - interval '10 minutes';
select public.report_channel_status('{"email": true, "whatsapp": true}');
select is((select array_agg(configured::text || ' ' || (reported_at = now())::text order by channel) from private.channel_status),
          array['true false', 'true true'], 'an equal report within the hour writes nothing; a change is written');

-- The board ------------------------------------------------------------------
select tests.authenticate_as('admin');
select is(jsonb_array_length(pg_temp.board() -> 'settings'), (select count(*)::int from public.platform_settings), 'every setting is listed, the internal ones too');
select is(pg_temp.setting('proposal_limit') ->> 'changed_at', null, 'a setting nobody changed has no author');
select public.admin_set_setting('proposal_limit', '4');
select ok(pg_temp.setting('proposal_limit') @> '{"value": 4, "has_effect": true}'
      and pg_temp.setting('proposal_limit') ->> 'changed_by' is not null
      and pg_temp.setting('proposal_limit') ->> 'changed_at' is not null, 'the last change says who and when');
select is(pg_temp.setting('commission_cap_cents') -> 'has_effect', 'false'::jsonb, 'a setting no rule uses is marked as without effect');
select is(pg_temp.board() -> 'channels' -> 0 ->> 'channel', 'email', 'the channels are listed');
select ok(pg_temp.board()::text !~* '(vault|secret|api_key|re_segredo)', 'no credential name or value is returned');
select is((select array_agg(k order by k) from jsonb_array_elements(pg_temp.board() -> 'channels') c, jsonb_object_keys(c) k where c ->> 'channel' = 'email'),
          array['channel', 'configured', 'reported_at'], 'a channel carries only its name, yes or no and the time');
select ok(not exists (select from jsonb_array_elements(pg_temp.board() -> 'rides' -> 'domains') d where d -> 'active' = 'null'::jsonb),
          'every registered ride domain has a count');

-- The lock and the days of the review ----------------------------------------
select throws_ok($$select public.admin_set_setting('escrow_enabled', 'true')$$, 'P0001', 'setting_not_authorized',
                 'the payment company does not allow the held payment (DD257)');
select lives_ok($$select public.admin_set_setting('escrow_enabled', 'false')$$, 'turning it off always passes');
select lives_ok($$select public.admin_set_setting('commission_enabled', 'true')$$, 'the lock does not reach the other switches');
select throws_ok($$select public.admin_set_setting('provider_review_sla_days', '11')$$, '23514', 'invalid_setting', 'the review takes 1 to 10 days');
select lives_ok($$select public.admin_set_setting('provider_review_sla_days', '5')$$, 'and accepts a value in the range');
select throws_ok($$select public.admin_set_setting('ops_validity_alerts_enabled', '"sim"')$$, '23514', null, 'the alert switch is true or false');

-- Ride signals ----------------------------------------------------------------
select throws_ok($$select public.admin_ride_activation_propose(gen_random_uuid(), 'signal', '{"signal": "outro"}', '{}', 'PARECER-2026-9', now() + interval '60 days')$$,
                 'P0001', 'invalid_input', 'only the two signals exist');
select throws_ok($$select public.admin_ride_activation_propose(gen_random_uuid(), 'signal', '{"signal": "location"}', '{"x": 1}', 'PARECER-2026-9', now() + interval '60 days')$$,
                 'P0001', 'invalid_input', 'a payload is refused');
select throws_ok($$select public.admin_ride_activation_propose(gen_random_uuid(), 'signal', '{"signal": "location"}', '{}', 'ensaio 1', now() + interval '60 days')$$,
                 'P0001', 'ride_activation_evidence_required', 'a rehearsal reference is refused');
select set_config('t236.p', public.admin_ride_activation_propose(gen_random_uuid(), 'signal', '{"signal": "location"}', '{}', 'PARECER-2026-9',
                                                                 now() + interval '60 days') ->> 'id', true);
select is(pg_temp.domain('signal'), '{"domain": "signal", "label": "Sinais da corrida", "active": 0, "pending": 1}'::jsonb, 'the proposal turns nothing on');
select throws_ok(format('select public.admin_ride_activation_decide(gen_random_uuid(), %L, true, null)', current_setting('t236.p')),
                 'P0001', 'ride_activation_own_proposal', 'who proposes does not approve');
select tests.authenticate_as('admin_b');
select lives_ok(format('select public.admin_ride_activation_decide(gen_random_uuid(), %L, true, null)', current_setting('t236.p')), 'another administrator approves');
select is(pg_temp.domain('signal') -> 'active', '1'::jsonb, 'the signal is on');
select tests.clear_authentication();
select ok((select location_enabled and not push_enabled and location_ref = 'PARECER-2026-9' from private.ride_signal_settings), 'only the approved signal changed, with its evidence');
select is(private.expire_ride_signals(), 0, 'a signal within its validity stays');
select is((select days_left from private.expiring_items() where item = 'ride_signal_location'), 60, 'its validity is listed');
select tests.authenticate_as('admin');
select is(public.admin_ride_activation_disable(gen_random_uuid(), 'signal', '{"signal": "location"}', 'Parada de teste') -> 'changed', 'true'::jsonb,
          'one administrator turns it off at once');
select tests.clear_authentication();
update private.ride_signal_settings set push_enabled = true, push_until = now() - interval '1 minute';
select is(private.expire_ride_signals(), 1, 'a signal past its validity is turned off');
select ok((select not push_enabled and not location_enabled from private.ride_signal_settings)
      and exists (select from public.audit_log where action = 'ride.signal_expired' and entity_id = 'push'), 'with an audit row');
update private.ride_signal_settings set push_enabled = true, push_until = null;
select is(private.expire_ride_signals(), 0, 'a signal written before the validity existed keeps its reading');
update private.ride_signal_settings set push_enabled = false;

-- Validities, with a simulated date --------------------------------------------
update private.ride_deployment set environment = 'live';
update private.ride_network set external_apps_enabled = true, external_apps_ref = 'x', external_apps_until = '2027-12-13T03:00:00Z' where environment = 'live';
update private.ride_external_apps set enabled = true, evidence_ref = 'x', valid_until = '2027-12-13T03:00:00Z' where environment = 'live';
create function pg_temp.alerts() returns int language sql as $$
  select count(*)::int from public.notifications where template = 'alerta_operacional' and user_id = tests.uid('admin')
     and params ->> 'assunto' = 'Validades do WorkEasy perto do fim'
$$;
create function pg_temp.at(p_date text) returns timestamptz language sql as $$ select (p_date || 'T10:23:00Z')::timestamptz $$;
select is((select days_left from private.expiring_items(pg_temp.at('2027-11-13')) where item = 'external_apps'), 30, '30 days before 13/12/2027');
select private.ops_validity_alerts(pg_temp.at('2027-11-12'));
select is(pg_temp.alerts(), 0, '31 days before there is no alert');
select private.ops_validity_alerts(pg_temp.at('2027-11-13'));
select is(pg_temp.alerts(), 1, 'the alert goes out 30 days before');
select private.ops_validity_alerts(pg_temp.at('2027-11-14'));
select private.ops_validity_alerts(pg_temp.at('2027-12-05'));
select is(pg_temp.alerts(), 1, 'and is not repeated every day');
select private.ops_validity_alerts(pg_temp.at('2027-12-06'));
select private.ops_validity_alerts(pg_temp.at('2027-12-07'));
select is(pg_temp.alerts(), 2, 'the second goes out 7 days before, once');
select ok(exists (select from public.notifications where params ->> 'detalhe' like 'Lista de outros aplicativos de corrida: vence em 13/12/2027 (7 dias)%'),
          'the text says what and when, without personal data');
select is((select days_left from private.expiring_items(pg_temp.at('2027-12-20')) where item = 'external_apps'), -7, 'an item that ended still shows');
select is((select count(*)::int from private.expiring_items(pg_temp.at('2028-02-01')) where item = 'external_apps'), 0, 'for 30 days');
update public.platform_settings set value = 'false' where key = 'ops_validity_alerts_enabled';
delete from private.ops_alerts where kind = 'validity';
select is(private.ops_validity_alerts(pg_temp.at('2027-11-13')), 0, 'with the switch off nothing is sent');
update private.ride_network set external_apps_enabled = false where environment = 'live';
select is((select count(*)::int from private.expiring_items(pg_temp.at('2027-11-13')) where item = 'external_apps'), 0, 'what is off has no validity to watch');

select is((select array_agg(jobname::text order by jobname) from cron.job where jobname in ('workeasy-ops-validity', 'workeasy-ride-signal-expiry')),
          array['workeasy-ops-validity', 'workeasy-ride-signal-expiry'], 'both jobs are scheduled');
select * from finish();
rollback;
