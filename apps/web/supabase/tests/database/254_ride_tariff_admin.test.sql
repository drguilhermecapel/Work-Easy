-- Plan DM-12: the prices of the rides change by a proposal of one administrator and the approval of another, with a start
-- ahead. What was already quoted keeps its version. Fictitious data only, inside this transaction.
begin;
select no_plan();
select tests.setup_fixture();
select ok(not exists (select from pg_proc p join pg_namespace n on n.oid = p.pronamespace, unnest(array['anon', 'authenticated', 'service_role']) r
  where n.nspname = 'private' and (p.proname ~ '^ride_activation_.*_(tariff|class_surcharge)$' or p.proname in ('ride_price_field', 'ride_tariff_view', 'ride_tariff_target', 'ride_tariff_at', 'ride_class_surcharge_state'))
    and has_function_privilege(r, p.oid, 'execute')), 'nothing here is called from the app');
select is((select count(*)::int from unnest(array['check', 'state', 'apply', 'disable', 'live']) o, unnest(array['tariff', 'class_surcharge']) d
  where to_regprocedure(format('private.ride_activation_%s_%s(jsonb)', o, d)) is not null), 10, 'the two domains have the five functions of the console');

select tests.create_user('admin_b', 'Admin B');
insert into public.admins (user_id) values (tests.uid('admin_b'));
delete from private.ride_class_policies where environment = 'live';
delete from private.ride_tariffs where environment = 'live';
insert into private.ride_tariffs (id, environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
  values ('25400000-0000-4000-8000-000000000001', 'live', now() - interval '1 day', 500, 200, 40, 1200, 1000);
insert into private.ride_extra_prices (tariff_id, code, label, cents) values
  ('25400000-0000-4000-8000-000000000001', 'luggage', 'Bagagem adicional', 400), ('25400000-0000-4000-8000-000000000001', 'toll', 'Pedágio', 600);
insert into private.ride_class_policies (environment, area, code, label, surcharge_cents, seats, valid_until, evidence_ref)
  values ('live', 'Bairro A', 'conforto', 'Conforto', 300, 4, now() + interval '90 days', 'ficticio-254'),
         ('live', 'Bairro A', 'antiga', 'Antiga', 300, 4, now() - interval '1 day', 'ficticio-254');

create function pg_temp.start(p_hours numeric default 24) returns timestamptz language sql as $$select date_trunc('minute', now()) + p_hours * interval '1 hour'$$;
create function pg_temp.price(p_key text, p_change jsonb default '{}', p_at timestamptz default pg_temp.start(), p_reason text default 'Combustível subiu 8% no mês', p_target jsonb default '{}')
returns uuid language sql as $$
  select (public.admin_ride_activation_propose(md5(p_key)::uuid, 'tariff', jsonb_build_object('valid_from', p_at) || p_target,
    '{"base_cents": 600, "km_cents": 220, "minute_cents": 45, "minimum_cents": 1500, "commission_bps": 1000}'::jsonb || p_change, p_reason, p_at) ->> 'id')::uuid $$;
create function pg_temp.decide(p_key text, p_id uuid, p_yes boolean default true) returns jsonb language sql as $$
  select public.admin_ride_activation_decide(md5(p_key)::uuid, p_id, p_yes, case when not p_yes then 'Valor errado' end) $$;
create function pg_temp.live(p_domain text) returns jsonb language sql as $$
  select d -> 'live' from jsonb_array_elements(public.admin_ride_activation_overview() -> 'domains') d where d ->> 'domain' = p_domain $$;
create function pg_temp.current_price() returns jsonb language sql security definer as $$select private.ride_tariff_view(private.ride_tariff_at(now()))$$;
create function pg_temp.price_at(p_hours numeric) returns int language sql security definer as $$
  select t.base_cents from private.ride_tariffs t where t.environment = 'live' and t.valid_from <= pg_temp.start(p_hours) order by t.valid_from desc limit 1 $$;
create function pg_temp.audited(p_action text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log where action = p_action and coalesce(data ->> 'domain', '') in ('tariff', 'class_surcharge') $$;

-- ── Who, and what is refused ──
select tests.authenticate_as('client_a');
select throws_ok($$select pg_temp.price('cliente')$$, 'P0001', 'not_allowed', 'a client does not touch the price');
select tests.authenticate_as('admin');
select throws_ok($$select pg_temp.price('passado', p_at => now() - interval '1 hour')$$, 'P0001', null, 'never in the past');
select throws_ok($$select pg_temp.price('ja', p_at => now() + interval '9 minutes')$$, 'P0001', 'ride_tariff_too_soon', 'nor in less than 10 minutes');
select throws_ok($$select pg_temp.price('praca', p_target => '{"market": "sao-paulo"}')$$, 'P0001', 'invalid_input', 'a price for one market is not accepted yet');
select throws_ok($$select pg_temp.price('praca2', '{"market": "sao-paulo"}')$$, 'P0001', 'invalid_input', 'in the prices either');
select throws_ok($$select pg_temp.price('taxa', '{"commission_bps": 500}')$$, 'P0001', 'invalid_input', 'the commission is 10% or none');
select throws_ok($$select pg_temp.price('texto', '{"km_cents": "220"}')$$, 'P0001', 'invalid_input', 'a price is a number');
select throws_ok($$select pg_temp.price('quebrado', '{"km_cents": 220.5}')$$, 'P0001', 'invalid_input', 'in whole cents');
select throws_ok($$select pg_temp.price('virgula', '{"km_cents": 22000}')$$, 'P0001', 'invalid_input', 'R$ 220 a kilometre is a typing error');
select throws_ok($$select pg_temp.price('falta', '{"base_cents": null}')$$, 'P0001', 'invalid_input', 'every value is given');
select throws_ok($$select pg_temp.price('motivo', p_reason => ' ')$$, 'P0001', 'invalid_input', 'and the reason too');
select throws_ok($$select pg_temp.price('igual', '{"base_cents": 500, "km_cents": 200, "minute_cents": 40, "minimum_cents": 1200}')$$, 'P0001', 'ride_activation_no_change', 'the same price is not a change');
select throws_ok(format($$select public.admin_ride_activation_propose(gen_random_uuid(), 'tariff', %L, '{"base_cents": 600, "km_cents": 220, "minute_cents": 45, "minimum_cents": 1500, "commission_bps": 1000}', 'Motivo', %L)$$,
  jsonb_build_object('valid_from', pg_temp.start()), pg_temp.start(48)), 'P0001', 'invalid_input', 'the proposal ends when the price starts');

-- ── One proposes, another approves ──
select pg_temp.price('certa') as proposal \gset
select is(pg_temp.price('certa'), :'proposal'::uuid, 'the same request twice is one proposal');
select throws_ok($$select pg_temp.price('outra-igual')$$, 'P0001', 'ride_activation_pending_exists', 'one proposal for each start');
select throws_ok(format('select pg_temp.decide(%L, %L)', 'eu', :'proposal'), 'P0001', 'ride_activation_own_proposal', 'who proposes does not approve');
select is(pg_temp.price_at(25), 500, 'nothing changes before the approval');
select results_eq(format($$select (p -> 'before' ->> 'example_cents')::int, (p -> 'after' ->> 'example_cents')::int, p -> 'after' ->> 'reason'
  from jsonb_array_elements(public.admin_ride_activation_overview() -> 'pending') p where p ->> 'id' = %L$$, :'proposal'),
  $$values (2100, 2375, 'Combustível subiu 8% no mês')$$, 'the approver reads a trip of 5 km and 15 minutes before and after, and the reason');
select tests.authenticate_as('admin_b');
select lives_ok(format('select pg_temp.decide(%L, %L)', 'sim', :'proposal'), 'another administrator approves');
select lives_ok(format('select pg_temp.decide(%L, %L)', 'sim', :'proposal'), 'and a repeated request changes nothing');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_tariffs where environment = 'live'), 2, 'one new version');
select is(pg_temp.current_price() ->> 'base_cents', '500', 'the price of today is the same');
select is(array[pg_temp.price_at(23), pg_temp.price_at(24)], array[500, 600], 'the new one starts on its time');
select is(pg_temp.audited('ride.activation_approved'), 1, 'one line of audit');
select results_eq($$select data -> 'before' ->> 'base_cents', data -> 'after' ->> 'base_cents', data -> 'after' ->> 'reason' from public.audit_log where action = 'ride.activation_approved'$$,
  $$values ('500', '600', 'Combustível subiu 8% no mês')$$, 'with before, after and reason');
select results_eq($$select e.code, e.cents from private.ride_extra_prices e join private.ride_tariffs t on t.id = e.tariff_id where t.environment = 'live' and t.valid_from > now() order by 1$$,
  $$values ('luggage', 400), ('toll', 600)$$, 'luggage and toll come along');
select ok(not exists (select from private.ride_tariffs where id = '25400000-0000-4000-8000-000000000001'
  and (base_cents, km_cents, minute_cents, minimum_cents, commission_bps) <> (500, 200, 40, 1200, 1000)), 'the version of what was already quoted is untouched');

-- ── History ──
select tests.authenticate_as('admin');
select results_eq($$select v ->> 'started', v ->> 'reason', v ->> 'proposer_label' is not null, v ->> 'approver_label' from jsonb_array_elements(pg_temp.live('tariff')) v$$,
  $$values ('false', 'Combustível subiu 8% no mês', true, 'Admin B'), ('true', null, false, null)$$, 'the newest first, with who and why');
select throws_ok($$select pg_temp.price('mesma-hora')$$, 'P0001', 'ride_tariff_date_taken', 'two versions never start together');

-- ── A situation that changed, a refusal, and a cancellation ──
select pg_temp.price('depois', '{"base_cents": 700}', pg_temp.start(48)) as later \gset
select throws_ok(format($$select public.admin_ride_activation_disable(gen_random_uuid(), 'tariff', %L, 'Parar')$$, jsonb_build_object('valid_from', now() - interval '1 day')),
  'P0001', 'ride_tariff_started', 'the price in force is never cancelled');
select throws_ok(format($$select public.admin_ride_activation_disable(gen_random_uuid(), 'tariff', %L, ' ')$$, jsonb_build_object('valid_from', pg_temp.start())), 'P0001', 'invalid_input', 'a cancellation has a reason');
select is(public.admin_ride_activation_disable(md5('cancela')::uuid, 'tariff', jsonb_build_object('valid_from', pg_temp.start()), 'Valor digitado errado') -> 'after' ->> 'base_cents', '500', 'one administrator cancels what did not start');
select tests.authenticate_as('admin_b');
select throws_ok(format('select pg_temp.decide(%L, %L)', 'velha', :'later'), 'P0001', 'ride_activation_stale', 'a proposal made over the cancelled one is not approved');
select is(pg_temp.decide('nao', :'later', false) ->> 'status', 'rejected', 'it is refused');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_tariffs where environment = 'live'), 1, 'only the price of today is left');
select is(pg_temp.audited('ride.activation_disabled'), 1, 'and the cancellation is written down');

-- ── The first price of an environment ──
delete from private.ride_extra_prices where tariff_id = '25400000-0000-4000-8000-000000000001';
delete from private.ride_tariffs where environment = 'live';
select is(private.ride_domain_active('tariff'), 0, 'no price yet');
select tests.authenticate_as('admin');
select pg_temp.price('primeira') as first \gset
select tests.authenticate_as('admin_b');
select lives_ok(format('select pg_temp.decide(%L, %L)', 'primeira', :'first'), 'the first one has no "before"');
select tests.clear_authentication();
update private.ride_tariffs set valid_from = now() - interval '1 minute' where environment = 'live';
select is(private.ride_domain_active('tariff'), 1, 'and it counts in "what is on" once it starts');

-- ── What a class of car adds ──
create function pg_temp.adds(p_key text, p_cents text, p_code text default 'conforto') returns uuid language sql as $$
  select (public.admin_ride_activation_propose(md5(p_key)::uuid, 'class_surcharge', jsonb_build_object('area', 'Bairro A', 'code', p_code),
    jsonb_build_object('surcharge_cents', p_cents::jsonb), 'Carro maior gasta mais', now() + interval '30 days') ->> 'id')::uuid $$;
select tests.authenticate_as('admin');
select throws_ok($$select pg_temp.adds('igual', '300')$$, 'P0001', 'ride_activation_no_change', 'the same amount is not a change');
select throws_ok($$select pg_temp.adds('negativo', '-1')$$, 'P0001', 'invalid_input', 'never below zero');
select throws_ok($$select pg_temp.adds('vencida', '500', 'antiga')$$, 'P0001', 'invalid_input', 'an expired class has no price to change');
select is(jsonb_array_length(pg_temp.live('class_surcharge')), 1, 'and is not on the list');
select pg_temp.adds('certo', '500') as adds \gset
select tests.authenticate_as('admin_b');
select is(pg_temp.decide('adicional', :'adds') -> 'after' ->> 'surcharge_cents', '500', 'approved by another administrator');
select throws_ok($$select public.admin_ride_activation_disable(gen_random_uuid(), 'class_surcharge', '{"area": "Bairro A", "code": "conforto"}', 'Parar')$$, 'P0001', 'invalid_input', 'there is nothing to turn off');
select tests.clear_authentication();
select results_eq($$select code, surcharge_cents, evidence_ref from private.ride_class_policies where environment = 'live' order by 1$$,
  $$values ('antiga', 300, 'ficticio-254'), ('conforto', 500, 'ficticio-254')$$, 'only the amount of that class changes');
select is(private.ride_domain_active('class_surcharge'), 1, 'and it is counted');
select * from finish();
rollback;
