-- Plan SC-07: interest and waiting list per city outside São Paulo. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();

-- A visitor only adds to the counter
select tests.authenticate_anon();
select is(public.register_city_interest('rj', '  Cidade   de Teste ') ->> 'city_slug', 'cidade-de-teste',
          'a visitor registers a city; the key is the state plus a slug of the name');
select lives_ok($$select public.register_city_interest('RJ', 'cidade de teste')$$, 'the same city again, written another way');
select is(public.register_city_interest('SP', 'São Paulo') ->> 'served', 'true', 'the city served today is recognized');
select throws_ok($$select public.register_city_interest('XX', 'Lugar de Teste')$$, 'P0001', 'invalid_input', 'a state off the list is refused');
select throws_ok($$select public.register_city_interest('RJ', '!')$$, 'P0001', 'invalid_input', 'a name without letters is refused');
select throws_ok($$select count(*) from private.city_interest$$, '42501', null, 'a visitor does not read the counters');
select throws_ok($$select public.join_city_waitlist('RJ', 'Cidade de Teste')$$, '42501', null, 'the waiting list needs an account');
select throws_ok($$select public.admin_city_interest_summary()$$, '42501', null, 'a visitor does not read the summary');
select tests.clear_authentication();

select is((select total from private.city_interest where uf = 'RJ' and city_slug = 'cidade-de-teste'), 2,
          'two registrations of the same city, one row');
select is((select count(*)::int from private.city_interest where uf = 'SP' and city_slug = 'sao-paulo'), 0,
          'the city served today is not counted');
select is((select count(*)::int from information_schema.columns
            where table_schema = 'private' and table_name = 'city_interest'
              and column_name in ('user_id', 'ip', 'device')), 0, 'the counter has no column about a person');

-- A day's ceiling per city bounds what a script can add
select tests.authenticate_anon();
select lives_ok($$select public.register_city_interest('AM', 'Outra Cidade') from generate_series(1, 105)$$, 'many calls in a row');
select tests.clear_authentication();
select is((select total from private.city_interest where uf = 'AM' and city_slug = 'outra-cidade'), 100,
          'no more than 100 a day per city');

-- Waiting list: one row per person and city, at most 3 cities
select tests.authenticate_as('client_a');
select is(public.join_city_waitlist('MG', 'Primeira Cidade') ->> 'created', 'true', 'a person joins the list of a city');
select is(public.join_city_waitlist('MG', 'primeira cidade') ->> 'created', 'false', 'joining again does not duplicate');
select lives_ok($$select public.join_city_waitlist('PR', 'Segunda Cidade')$$, 'second city');
select lives_ok($$select public.join_city_waitlist('BA', 'Terceira Cidade')$$, 'third city');
select throws_ok($$select public.join_city_waitlist('CE', 'Quarta Cidade')$$, 'P0001', 'rate_limited', 'a fourth city is refused');
select throws_ok($$select public.admin_city_interest_summary()$$, 'P0001', 'not_allowed', 'a client does not read the summary');
select throws_ok($$select count(*) from private.city_waitlist$$, '42501', null, 'a client does not read the list directly');
select tests.clear_authentication();

select tests.authenticate_as('admin');
select is((select (e ->> 'waiting')::int from jsonb_array_elements(public.admin_city_interest_summary()) e
            where e ->> 'city_slug' = 'primeira-cidade'), 1, 'the administration sees the people waiting per city');
select is((select (e ->> 'interest')::int from jsonb_array_elements(public.admin_city_interest_summary()) e
            where e ->> 'city_slug' = 'cidade-de-teste'), 2, 'and the counter of visitors');
select ok(public.admin_city_interest_summary()::text not like '%' || tests.uid('client_a')::text || '%', 'never who');
select tests.clear_authentication();

select tests.authenticate_as('client_a');
select is(public.leave_city_waitlist(), 3, 'a person leaves every list');
select lives_ok($$select public.join_city_waitlist('MG', 'Primeira Cidade')$$, 'and can join again');
select tests.clear_authentication();
update public.profiles set deleted_at = now() where id = tests.uid('client_a');
select is((select count(*)::int from private.city_waitlist where user_id = tests.uid('client_a')), 0,
          'a deleted account leaves no city behind');

select * from finish();
rollback;
