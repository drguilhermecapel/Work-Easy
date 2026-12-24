-- What the independent review found (DD231). Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql as $$select id from ids where name = p$$;
create function pg_temp.ask() returns uuid language sql as $$
  insert into public.requests (occupation_slug, neighborhood_id, description, wanted_day, wanted_period)
  values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Consertar a porta do armário.', current_date + 2, 'manha') returning id $$;
create function pg_temp.told(p_client text) returns int language sql as $$
  select count(*)::int from public.notifications n join public.requests r on r.id::text = n.params ->> 'request_id'
   where n.template = 'pedido_novo' and n.user_id = tests.uid('provider_c') and r.client_id = tests.uid(p_client) $$;

-- 1. created_at
select tests.authenticate_as('client_a');
with r as (insert into public.requests (occupation_slug, neighborhood_id, description, created_at)
  values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Pedido com data antiga.', now() - interval '9 days') returning id)
insert into ids select 'old', id from r;
select is((select created_at from public.requests where id = pg_temp.id('old')), now(), 'the day of a request is the server''s');
select throws_ok($$update public.requests set created_at = now() - interval '2 days' where id = pg_temp.id('old')$$, 'P0001', 'not_allowed', 'and it is not changed later');

-- 2. One client, at most 3 notices for the same provider
select lives_ok($q$do $x$ begin for n in 1..5 loop
  perform pg_temp.ask();
  update public.requests set status = 'canceled' where status = 'open' and n < 5;
end loop; end $x$$q$, 'the same client asks and gives up, 5 times more');
select tests.authenticate_as('client_b');
select lives_ok($$insert into ids select 'b', pg_temp.ask()$$, 'another client asks');
select tests.clear_authentication();
select is(pg_temp.told('client_a'), 3, 'a provider hears of 3 requests of the same client');
select is(pg_temp.told('client_b'), 1, 'and still hears of the other client');
update public.requests set created_at = now() - interval '25 hours'
 where client_id = tests.uid('client_a') and not exists (select from public.notifications n where n.params ->> 'request_id' = requests.id::text);
insert into ids select 'quiet', id from public.requests where client_id = tests.uid('client_a') and created_at < now() and status = 'open' limit 1;
select tests.authenticate_as('client_a');
select is(public.renotify_request(pg_temp.id('quiet')), 0, 'telling again follows the same limit');

-- 4. The rating is of the service asked
select tests.clear_authentication();
insert into public.proposals (request_id, provider_id, price_cents, message) values (pg_temp.id('b'), tests.uid('provider_a'), 12000, 'Posso ir.');
insert into ids select 'clean', tests.make_booking('provider_a', 'client_a', 't-domestica', tests.sp_period(tests.at(3, 0, '09:00')), 'completed');
select tests.make_payment(pg_temp.id('clean'));
insert into public.reviews (booking_id, client_id, provider_id, rating, published) values (pg_temp.id('clean'), tests.uid('client_a'), tests.uid('provider_a'), 5, true);
select tests.authenticate_as('client_b');
select is((select rating_avg::text || '/' || rating_count from public.request_responders(pg_temp.id('b'))), null, 'a rating of another service is not shown');
select is((select rating_count from public.request_responders(pg_temp.id('b'))), 0, 'and does not count');
select tests.clear_authentication();
insert into ids select 'fix', tests.make_booking('provider_a', 'client_b', 't-reparo', tests.sp_period(tests.at(3, 1, '09:00')), 'completed');
select tests.make_payment(pg_temp.id('fix'));
insert into public.reviews (booking_id, client_id, provider_id, rating, published) values (pg_temp.id('fix'), tests.uid('client_b'), tests.uid('provider_a'), 4, true);
select tests.authenticate_as('client_b');
select is((select rating_avg from public.request_responders(pg_temp.id('b'))), 4.0, 'the one of this service is');
select tests.clear_authentication();
update public.occupation_policies set rating_ranking = false where occupation_slug = 't-reparo';
select tests.authenticate_as('client_b');
select is((select rating_avg from public.request_responders(pg_temp.id('b'))), null, 'where ratings do not rank, none is shown');
select tests.clear_authentication();

-- 3. Cities
delete from private.city_waitlist;
delete from private.city_interest;
select tests.authenticate_anon();
select lives_ok($$select public.register_city_interest('RJ', 'Lugar ' || n) from generate_series(1, 230) n$$, 'a script invents 230 cities');
select tests.clear_authentication();
select is((select count(*)::int from private.city_interest), 200, 'only 200 are kept in a day');
select tests.authenticate_anon();
select is(public.register_city_interest('RJ', 'Lugar 1') ->> 'city_slug', 'lugar-1', 'a known city still answers');
select tests.clear_authentication();
select is((select total from private.city_interest where city_slug = 'lugar-1'), 2, 'and still counts');
select tests.authenticate_as('client_a');
select is(public.join_city_waitlist('MG', 'Cidade Real') ->> 'created', 'true', 'who has an account still joins a new city');
select is(public.leave_city_waitlist(), 1, 'and leaves');
select tests.clear_authentication();
select is((select count(*)::int from private.city_interest where city_slug = 'cidade-real'), 0, 'a city nobody uses leaves too');

-- 7. Payouts
insert into ids select 'early', tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(5, 2, '10:00')), 'completed', 8000);
insert into public.payments (booking_id, provider_id, payer_id, amount_cents, platform_fee_cents, status)
values (pg_temp.id('early'), tests.uid('provider_a'), tests.uid('client_a'), 8000, 800, 'received');
select is(private.payout_held(tests.uid('provider_a')), 27200, 'the 3 jobs marked as finished before their hour are still held');
insert into ids select 'past', tests.make_booking('provider_a', 'client_b', 't-reparo', tstzrange(now() - interval '5 hours', now() - interval '4 hours'), 'completed', 8000);
select tests.make_payment(pg_temp.id('past'));
select is(private.payout_held(tests.uid('provider_a')), 27200, 'one finished after its hour is free, as before');
insert into public.provider_payouts (provider_id, request_id, amount_cents, key_type, key_mask, provider_ref) values (tests.uid('provider_d'), gen_random_uuid(), 500, 'cpf', 'x', 'tr-269');

-- 6. Own copy
insert into private.booking_addresses (booking_id, street, number) values (pg_temp.id('clean'), 'Rua de Teste', '10');
insert into private.ride_area_interest (user_id, lat, lng) values (tests.uid('client_a'), -23.6, -46.6);
select tests.authenticate_as('client_a');
select is((select records #>> '{booking_addresses,0,street}' from public.my_private_records_export), 'Rua de Teste', 'the copy has the address the client gave');
select is((select jsonb_array_length(records -> 'ride_areas') from public.my_private_records_export), 1, 'and the area kept for rides');
select tests.authenticate_as('provider_a');
select is((select jsonb_array_length(records -> 'booking_addresses') from public.my_private_records_export), 0, 'the provider does not copy the client''s address');
select tests.authenticate_anon();
select throws_ok($$select * from public.my_private_records_export$$, '42501', null, 'a visitor copies nothing');
select throws_ok($$select public.my_private_records()$$, '42501', null, 'by neither way');

-- 9. Hours of the week
select tests.clear_authentication();
delete from public.availability where provider_id in (tests.uid('provider_c'), tests.uid('provider_d'));
insert into public.availability (provider_id, weekday, start_time, end_time)
values (tests.uid('provider_c'), 1, '08:00', '12:00'), (tests.uid('provider_c'), 2, '09:00', '18:00'), (tests.uid('provider_d'), 1, '08:00', '12:00');
select tests.authenticate_as('provider_c');
select lives_ok($$select public.set_weekly_hours('{1,2,2}', '09:00', '18:00')$$, 'the week changes in one go');
select is((select string_agg(weekday || ' ' || start_time || '-' || end_time, ', ' order by weekday) from public.availability where provider_id = tests.uid('provider_c')),
          '1 09:00:00-18:00:00, 2 09:00:00-18:00:00', 'to the hours asked');
select throws_ok($$select public.set_weekly_hours('{8}', '09:00', '18:00')$$, 'P0001', 'invalid_input', 'a day that does not exist is refused');
select throws_ok($$select public.set_weekly_hours('{1}', '18:00', '09:00')$$, 'P0001', 'invalid_input', 'so is an end before the start');
select is((select count(*)::int from public.availability where provider_id = tests.uid('provider_c')), 2, 'and nothing was lost');
select tests.clear_authentication();
select is((select count(*)::int from public.availability where provider_id = tests.uid('provider_d')), 1, 'nobody else''s week changes');
select tests.authenticate_anon();
select throws_ok($$select public.set_weekly_hours('{1}', '09:00', '18:00')$$, '42501', null, 'a visitor has no week');
select tests.clear_authentication();

-- 10. Limits of the map services
insert into private.ride_route_areas values ('simulation', 'Saúde', '((-47,-24),(-46,-24),(-46,-23),(-47,-23))', 'synthetic:269'),
  ('simulation', 'Jabaquara', '((-47,-24),(-46,-24),(-46,-23),(-47,-23))', 'synthetic:269')
on conflict (environment, area) do update set boundary = excluded.boundary;
update private.ride_network set module_enabled = true, quote_enabled = true where environment = 'simulation';
insert into private.ride_geocode_daily (user_id, day, calls) values (tests.uid('client_a'), private.sp_date(now()), 299), (tests.uid('client_b'), private.sp_date(now()) - 1, 300);
select tests.authenticate_service();
select lives_ok($$select public.ride_geocode_gate(tests.uid('client_a'))$$, 'the 300th search of the day passes');
select throws_ok($$select public.ride_geocode_gate(tests.uid('client_a'))$$, 'P0001', 'rate_limited', 'the next one does not');
select lives_ok($$select public.ride_geocode_gate(tests.uid('client_b'))$$, 'and a new day starts from zero');
select tests.authenticate_as('client_a');
insert into ids select 'route', (public.ride_prepare_route(gen_random_uuid(), null, 'Saúde', 'Jabaquara',
  '{"lat": -23.60, "lng": -46.64, "label": "Início"}', '{"lat": -23.65, "lng": -46.64, "label": "Fim"}', null) ->> 'id')::uuid;
select public.ride_route_waypoints(pg_temp.id('route'), '[]', '');
select tests.authenticate_service();
select lives_ok($$select public.ride_measure_input(pg_temp.id('route'), tests.uid('client_a')) from generate_series(1, 5)$$, 'a route is measured up to 5 times');
select throws_ok($$select public.ride_measure_input(pg_temp.id('route'), tests.uid('client_a'))$$, 'P0001', 'rate_limited', 'not a sixth');
select tests.clear_authentication();

-- 5. Deleted account
update public.profiles set deleted_at = now() where id = tests.uid('client_a');
select is((select count(*)::int from public.requests where client_id = tests.uid('client_a') and (wanted_day is not null or wanted_period is not null)), 0,
          'a deleted account leaves no wanted day');
delete from auth.users where id = tests.uid('provider_d');
select is((select provider_id is null and amount_cents = 500 from public.provider_payouts where provider_ref = 'tr-269'), true, 'the record of a payout stays without the person');

select * from finish();
rollback;
