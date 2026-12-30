-- Plan SC-12: an urgent request offered to several providers at once; the first who accepts takes it.
begin;
select plan(47);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');
select tests.setup_fixture();
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p_name text) returns uuid language sql as $$ select id from ids where name = p_name $$;
create function pg_temp.bairro(p_slug text default 't-bairro-1') returns uuid language sql security definer as $$
  select id from public.neighborhoods where slug = p_slug $$;
create function pg_temp.ask(p_name text, p_client text default 'client_a', p_slug text default 't-bairro-1') returns void language sql as $$
  with r as (insert into public.requests (client_id, occupation_slug, neighborhood_id, description, urgent)
             values (tests.uid(p_client), 't-reparo', pg_temp.bairro(p_slug), 'Torneira vazando agora', true) returning id)
  insert into ids select p_name, id from r $$;
create function pg_temp.offer(p_request text, p_who text) returns uuid language sql security definer as $$
  select id from public.request_offers where request_id = (select id from ids where name = p_request) and provider_id = tests.uid(p_who) $$;
create function pg_temp.states(p_request text) returns text language sql security definer as $$
  select string_agg(status || ':' || n, ',' order by status) from (
    select status, count(*) n from public.request_offers where request_id = (select id from ids where name = p_request) group by 1) x $$;
create function pg_temp.call(p_request text) returns jsonb language sql as $$
  select public.request_live_status(pg_temp.id(p_request)) -> 'call' $$;

-- Two providers of the fixture plus ten more, all with a closed price and free all day
insert into auth.users (id, email) select md5('264-' || i)::uuid, 't264-' || i || '@example.com' from generate_series(1, 10) i;
-- The ten rest until the part with two waves: every place is served by everybody (DD246)
insert into public.providers (id, display_name, slug, status, base_neighborhood_id, accepts_platform_requests)
select md5('264-' || i)::uuid, 'Extra ' || i, 't264-' || i, 'approved', pg_temp.bairro('t-bairro-2'), false from generate_series(1, 10) i;
insert into public.provider_occupations (provider_id, occupation_slug, is_primary, approved)
select md5('264-' || i)::uuid, 't-reparo', true, true from generate_series(1, 10) i;
create temp table called as
  select tests.uid(w) as id, w as who, p as price from (values ('provider_c', 9000), ('provider_d', 12000)) v(w, p)
  union all select md5('264-' || i)::uuid, 'extra', 10000 from generate_series(1, 10) i;
insert into public.availability (provider_id, weekday, start_time, end_time)
select id, d, '00:00', '23:59' from called, generate_series(0, 6) d;
insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit, duration_minutes, active, instant_booking)
select id, 't-reparo', 'Conserto', price, 'servico', 60, true, true from called;

-- The switches
select is((select value::text || internal::text from public.platform_settings where key = 'call_now_enabled'), 'falsefalse',
          'the switch starts off and the app reads it');
select throws_ok($$update public.platform_settings set value = '1' where key = 'call_now_enabled'$$, '23514', null, 'and is true or false');
update public.platform_settings set value = 'true' where key = 'call_now_enabled';
select tests.authenticate_as('client_a');
select pg_temp.ask('one');
select is_empty($$select * from public.call_now_range('t-reparo', pg_temp.bairro())$$, 'without the closed price switch there is no call');
select throws_ok($$select public.call_now(pg_temp.id('one'), 99999)$$, 'P0001', 'not_allowed', 'nor by hand');
select is(pg_temp.call('one'), 'null', 'and the wait has no call');
select tests.clear_authentication();
update public.platform_settings set value = 'true' where key = 'instant_booking_enabled';

-- Before calling
select tests.authenticate_anon();
select results_eq($$select * from public.call_now_range('t-reparo', pg_temp.bairro())$$, 'values (9000, 12000)', 'a visitor sees the price range');
select is_empty($$select * from public.call_now_range('t-reparo', gen_random_uuid())$$, 'a place that does not exist has none');
select is_empty($$select * from public.call_now_range('t-reparo', null)$$, 'nor without a district');
select throws_ok($$select public.call_now(gen_random_uuid(), 99999)$$, '42501', null, 'a visitor does not call');
select throws_ok($$select * from public.request_offers$$, '42501', null, 'nor reads the offers');

-- The call
select tests.authenticate_as('client_b');
select throws_ok($$select public.call_now(pg_temp.id('one'), 99999)$$, 'P0001', 'not_found', 'only the owner calls');
select tests.authenticate_as('client_a');
select is(public.call_now(pg_temp.id('one'), 12000), 2, 'both providers around are told');
select is(public.call_now(pg_temp.id('one'), 12000), 2, 'the same tap again calls no one else');
select is(pg_temp.call('one') - 'ends_at', '{"told": 2, "live": true, "booking": null}', 'the client reads how many, and no name');
select is((pg_temp.call('one') ->> 'ends_at')::timestamptz, now() + interval '5 minutes', 'and until when');
select is_empty($$select * from public.request_offers$$, 'not the offers themselves');
select pg_temp.ask('second');
select throws_ok($$select public.call_now(pg_temp.id('second'), 12000)$$, 'P0001', 'rate_limited', 'one call at a time');
select tests.clear_authentication();
select results_eq($$select template, private.notification_route(template, params), count(*)::int from public.notifications where params ->> 'request_id' = pg_temp.id('one')::text and status = 'queued'
                     and user_id in (tests.uid('provider_c'), tests.uid('provider_d')) group by 1, 2$$,
                  $$values ('chamado_agora'::text, '/pro/pedidos'::text, 2)$$, 'each gets one notice, the call');

-- What the provider sees
select tests.authenticate_as('provider_c');
select results_eq($$select request_id, occupation_slug, neighborhood_name, price_cents, duration_minutes from public.my_request_offers()$$,
                  $$select pg_temp.id('one'), 't-reparo'::text, 'Bairro Um'::text, 9000, 60$$, 'their own price, the service and the district');
select is((select count(*)::int from public.request_offers), 1, 'and only their own offer');
select throws_ok($$update public.request_offers set status = 'accepted'$$, '42501', null, 'which they do not write');
select throws_ok($$select public.accept_request_offer(pg_temp.offer('one', 'provider_d'), 30)$$, 'P0001', 'not_allowed', 'nor accept the one of someone else');
select throws_ok($$select public.accept_request_offer(pg_temp.offer('one', 'provider_c'), 45)$$, 'P0001', 'invalid_input', 'the arrival is one of the three');

-- The first who accepts takes it
insert into ids select 'booking', public.accept_request_offer(pg_temp.offer('one', 'provider_c'), 60);
select is(public.accept_request_offer(pg_temp.offer('one', 'provider_c'), 60), pg_temp.id('booking'), 'the same tap again gives the same booking');
select tests.authenticate_as('provider_d');
select throws_ok($$select public.accept_request_offer(pg_temp.offer('one', 'provider_d'), 30)$$, 'P0001', 'request_not_open', 'the second one finds it closed');
select is_empty($$select * from public.my_request_offers()$$, 'and the offer leaves the screen');
select tests.clear_authentication();
select results_eq($$select status::text, price_cents, lower(period), upper(period) - lower(period), service_id is not null, proposal_id is null
                      from public.bookings where id = pg_temp.id('booking')$$,
                  $$select 'accepted', 9000, date_trunc('minute', now()) + interval '1 hour', interval '1 hour', true, true$$,
                  'an agreed booking, at the price offered, from the arrival on');
select is((select status::text from public.requests where id = pg_temp.id('one')), 'matched', 'the request is matched');
select is(pg_temp.states('one'), 'accepted:1,expired:1', 'and the other offer ended');
select is((select count(*)::int from public.notifications where template = 'chamado_agora' and status = 'queued'
            and user_id = tests.uid('provider_d')), 0, 'its notice still queued is dropped');
select tests.authenticate_as('client_a');
select is((pg_temp.call('one') -> 'booking') - 'arrives_by', jsonb_build_object('id', pg_temp.id('booking'), 'first_name', 'Carla', 'price_cents', 9000),
          'the client reads who comes and the price');
select tests.clear_authentication();

-- Up to ten, in two waves
update public.providers set accepts_platform_requests = true where slug like 't264-%';
update public.providers set accepts_platform_requests = false where id in (tests.uid('provider_c'), tests.uid('provider_d'));
select tests.authenticate_as('client_b');
select pg_temp.ask('many', 'client_b', 't-bairro-2');
select is(public.call_now(pg_temp.id('many'), 9999), 0, 'no one is called above the price seen');
select is(public.call_now(pg_temp.id('many'), 10000), 5, 'five at first');
select tests.clear_authentication();
select is(pg_temp.states('many'), 'offered:5,waiting:5', 'ten at most');
select private.advance_request_calls();
select is(pg_temp.states('many'), 'offered:5,waiting:5', 'the others wait a minute');
update public.request_offers set created_at = now() - interval '61 seconds' where request_id = pg_temp.id('many');
select private.advance_request_calls();
select is(pg_temp.states('many'), 'offered:10', 'and are told then');
update public.request_offers set expires_at = now() where request_id = pg_temp.id('many');
select private.advance_request_calls();
select is(pg_temp.states('many'), 'expired:10', 'after five minutes the call ends');
select is((select status::text from public.requests where id = pg_temp.id('many')), 'open', 'and the request stays open for proposals');

-- Refusals: with no one left, the second wave goes at once
update public.request_offers set status = case when o.n <= 1 then 'offered' else 'waiting' end, expires_at = now() + interval '4 minutes', created_at = now()
  from (select id, row_number() over (order by (provider_id = md5('264-1')::uuid) desc, id) n from public.request_offers where request_id = pg_temp.id('many')) o
 where o.id = public.request_offers.id;
select set_config('role', 'authenticated', true), set_config('request.jwt.claims', json_build_object('sub', md5('264-1')::uuid, 'role', 'authenticated')::text, true);
select lives_ok($$select public.decline_request_offer((select id from public.my_request_offers()))$$, 'a provider says no');
select tests.clear_authentication();
select is(pg_temp.states('many'), 'declined:1,offered:5,waiting:4', 'and five more are told at once');
update public.requests set status = 'canceled' where id = pg_temp.id('many');
select is(pg_temp.states('many'), 'declined:1,expired:9', 'canceling the request ends the call');

-- Who cannot be called.
update public.providers set accepts_platform_requests = slug not like 't264-%' where slug like 't264-%' or id in (tests.uid('provider_c'), tests.uid('provider_d'));
-- The job of provider_c ends two hours after this minute; when a slot starts at that very minute
-- (:00 and :30), it would count as free "within two hours", so the hour after the job is taken too.
insert into public.time_off (provider_id, period)
select tests.uid('provider_c'), tstzrange(upper(period), upper(period) + interval '1 hour') from public.bookings where id = pg_temp.id('booking');
insert into public.time_off (provider_id, period) values (tests.uid('provider_d'), tstzrange(now() - interval '1 hour', now() + interval '5 hours'));
select is_empty($$select * from public.call_now_range('t-reparo', pg_temp.bairro())$$,
                'who is on time off or busy in the next two hours is not called');
delete from public.time_off where provider_id = tests.uid('provider_d');
update public.services set instant_booking = false where provider_id = tests.uid('provider_d');
select is_empty($$select * from public.call_now_range('t-reparo', pg_temp.bairro())$$, 'nor who did not choose closed prices');

-- The same tap hours later: the call is over, and nobody is said to be called
select tests.clear_authentication();
update public.requests set status = 'open' where id = pg_temp.id('many');
update public.request_offers set status = 'expired', expires_at = now() - interval '3 hours' where request_id = pg_temp.id('many');
select tests.authenticate_as('client_b');
select is(public.call_now(pg_temp.id('many'), 10000), 0, 'a call that is over is not told as one that went out');
select tests.clear_authentication();

select has_function('private', 'advance_request_calls', array[]::text[], 'the routine exists');
select is((select count(*)::int from cron.job where jobname in ('workeasy-request-calls', 'workeasy-request-offers-retention')), 2, 'the two routines are scheduled');
select * from finish();
rollback;
