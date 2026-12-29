-- Plan QT-13: the waiting list of who wants to drive. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();

select tests.authenticate_as('client_a');
select is(public.my_driver_waitlist(), '{"open": false, "entry": null}'::jsonb, 'the list starts closed');
select throws_ok($$select public.join_driver_waitlist('SP', 'São Paulo', true)$$, 'P0001', 'not_allowed', 'and closed, it takes nobody');
select tests.authenticate_anon();
select is(public.driver_waitlist_open(), false, 'a visitor is told that it is closed');
select tests.clear_authentication();
update public.platform_settings set value = 'true'::jsonb where key = 'driver_waitlist_enabled';

select tests.authenticate_as('client_a');
select lives_ok($$select public.join_driver_waitlist('sp', '  São   Paulo ', true)$$, 'a person joins');
select is(public.my_driver_waitlist() #- '{entry,created_at}', '{"open": true, "entry": {"uf": "SP", "city": "São Paulo", "has_vehicle": true}}'::jsonb, 'and reads their own row');
select lives_ok($$select public.join_driver_waitlist('SP', 'sao paulo', false)$$, 'again, written another way');
select is(public.my_waitlists_export() #>> '{driving,city}', 'sao paulo', 'the row is in the export of the account');
select throws_ok($$select public.join_driver_waitlist('XX', 'Lugar', true)$$, 'P0001', 'invalid_input', 'a state off the list is refused');
select throws_ok($$select public.join_driver_waitlist('SP', '!!', true)$$, 'P0001', 'invalid_input', 'a name without letters is refused');
select throws_ok($$select public.join_driver_waitlist('SP', 'Lugar', null)$$, 'P0001', 'invalid_input', 'the car must be answered');
select throws_ok('select count(*) from private.driver_waitlist', '42501', null, 'nobody reads the table');
select throws_ok('select public.admin_driver_waitlist_summary()', 'P0001', 'not_allowed', 'a client does not read the summary');
select tests.authenticate_as('client_b');
select is(public.my_driver_waitlist() -> 'entry', 'null'::jsonb, 'another person does not see the row');
select lives_ok($$select public.join_driver_waitlist('SP', 'São Paulo', true)$$, 'and joins the same city');
select tests.authenticate_as('provider_a');
select lives_ok($$select public.join_driver_waitlist('MG', 'Cidade de Teste', true)$$, 'who already provides services can wait to drive too');
select tests.authenticate_as('admin');
select is((select jsonb_agg(e - 'city_name') from jsonb_array_elements(public.admin_driver_waitlist_summary()) e),
  '[{"uf": "SP", "waiting": 2, "with_vehicle": 1}, {"uf": "MG", "waiting": 1, "with_vehicle": 1}]'::jsonb, 'the administrator reads one line per city, never who');
select tests.authenticate_anon();
select throws_ok('select public.my_driver_waitlist()', '42501', null, 'a visitor has no list');
select is(public.driver_waitlist_open(), true, 'and is told only that it takes names');
select tests.clear_authentication();

-- ── The ends ──
update public.platform_settings set value = 'false'::jsonb where key = 'driver_waitlist_enabled';
select tests.authenticate_as('client_b');
select lives_ok('select public.leave_driver_waitlist()', 'a person leaves, even with the list closed');
select tests.clear_authentication();
select is((select count(*)::int from private.driver_waitlist where user_id = tests.uid('client_b')), 0, 'and the row is gone');
update public.profiles set deleted_at = now() where id = tests.uid('client_a');
select is((select count(*)::int from private.driver_waitlist where user_id = tests.uid('client_a')), 0, 'a deleted account leaves no row');
update private.driver_waitlist set created_at = now() - interval '11 months';
select private.expire_driver_waitlist();
select is((select count(*)::int from private.driver_waitlist), 1, 'before 12 months the row stays');
update private.driver_waitlist set created_at = now() - interval '12 months 1 day';
select private.expire_driver_waitlist();
select is((select count(*)::int from private.driver_waitlist), 0, 'after them it goes');

select * from finish();
rollback;
