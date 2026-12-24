-- Plan SC-11: a booking confirmed at once, for a closed price and a real free hour.
begin;
select plan(38);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');
select tests.setup_fixture();
create function pg_temp.options(p_key text default 't-reparo', p_weeks int default 4, p_period text default 'qualquer')
returns setof record language sql as $$
  select o.display_name, o.price_cents, cardinality(o.slots) from public.instant_options(p_key,
    (select id from public.neighborhoods where slug = 't-bairro-1'), tests.future_monday(p_weeks), p_period) o $$;
create function pg_temp.book(p_time text, p_who text default 'provider_c', p_price int default 9000, p_weeks int default 4, p_where text default 't-bairro-1')
returns uuid language sql as $$
  select public.book_instant(tests.uid(p_who), md5('s262-' || p_who)::uuid,
                             tests.sp_period(tests.at(p_weeks, 0, p_time), 1), p_price, tests.neighborhood(p_where), 'Torneira') $$;

-- The switch
select is((select value::text || internal::text from public.platform_settings where key = 'instant_booking_enabled'), 'falsefalse',
          'the switch starts off and the app reads it');
select throws_ok($$update public.platform_settings set value = '"sim"' where key = 'instant_booking_enabled'$$, '23514', null, 'and is true or false');

-- The provider's choice needs a closed price and a duration
insert into public.availability (provider_id, weekday, start_time, end_time)
select tests.uid(w), 1, '08:00', '20:00' from unnest(array['provider_a', 'provider_c', 'provider_d', 'provider_e']) w;
insert into public.services (id, provider_id, occupation_slug, title, price_min_cents, unit, duration_minutes, active)
select md5('s262-' || w)::uuid, tests.uid(w), 't-reparo', 'Troca de torneira', 9000, 'servico', 60, true
  from unnest(array['provider_a', 'provider_c', 'provider_d', 'provider_e']) w;
select is((select bool_or(instant_booking) from public.services where provider_id = tests.uid('provider_c')), false, 'a service starts by request');
select throws_ok($$update public.services set instant_booking = true, duration_minutes = null where id = md5('s262-provider_c')::uuid$$,
                 '23514', null, 'without a duration it cannot be confirmed at once');
select throws_ok($$update public.services set instant_booking = true, price_max_cents = 12000 where id = md5('s262-provider_c')::uuid$$,
                 '23514', null, 'nor with a price range');
select throws_ok($$update public.services set instant_booking = true, unit = 'hora', duration_minutes = 120 where id = md5('s262-provider_c')::uuid$$,
                 '23514', null, 'nor with a price per hour for two hours, which is not the total');
select lives_ok($$update public.services set instant_booking = true, unit = 'hora' where id = md5('s262-provider_c')::uuid$$,
                'one hour priced by the hour is a closed price');
select tests.authenticate_as('provider_c');
select lives_ok($$update public.services set unit = 'servico' where id = md5('s262-provider_c')::uuid and instant_booking$$, 'the provider keeps it in their own service');

-- Off, nothing answers
select tests.authenticate_as('client_a');
select throws_ok($$select * from pg_temp.options() as o(a text, b int, c int)$$, 'P0001', 'not_allowed', 'off, there are no options');
select throws_ok($$select pg_temp.book('09:00')$$, 'P0001', 'not_allowed', 'and no booking');
select tests.clear_authentication();
update public.platform_settings set value = 'true' where key = 'instant_booking_enabled';

-- Options
select tests.authenticate_anon();
select results_eq($$select * from pg_temp.options() as o(a text, b int, c int)$$, $$values ('Carla Teste'::text, 9000, 2)$$,
                  'a visitor sees only who turned it on, with the price and two hours');
select is((select array_agg(k order by k) from public.instant_options('t-reparo', (select id from public.neighborhoods where slug = 't-bairro-1'),
             tests.future_monday(4)) o, jsonb_object_keys(to_jsonb(o)) k),
          array['avatar_path', 'display_name', 'duration_minutes', 'price_cents', 'provider_id', 'rating_avg', 'rating_count', 'service_id', 'slots', 'slug', 'title'],
          'and only public data');
select is((select array_agg(lower(s)) from public.instant_options('t-reparo',
             (select id from public.neighborhoods where slug = 't-bairro-1'), tests.future_monday(4), 'tarde') o, unnest(o.slots) s),
          array[tests.sp(tests.at(4, 0, '12:00')), tests.sp(tests.at(4, 0, '14:00'))], 'the hours follow the period asked, two hours apart');
select is_empty($$select * from public.instant_options('t-reparo', (select id from public.neighborhoods where slug = 't-bairro-2'), tests.future_monday(4))$$,
                'a district not served has none');
select is_empty($$select * from public.instant_options('t-reparo', null, tests.future_monday(4))$$, 'nor without a district');
select is_empty($$select * from public.instant_options('t-reparo', (select id from public.neighborhoods where slug = 't-bairro-1'), tests.future_monday(4) + 1)$$,
                'nor a day without agenda');
select throws_ok($$select pg_temp.book('09:00')$$, '42501', null, 'a visitor cannot book');
select tests.clear_authentication();
update public.services set instant_booking = true where id in (select md5('s262-' || w)::uuid from unnest(array['provider_a', 'provider_d', 'provider_e']) w);
select is((select count(*)::int from pg_temp.options() as o(a text, b int, c int)), 3, 'four providers can: three are shown');
update public.providers set accepts_platform_requests = false where id in (tests.uid('provider_a'), tests.uid('provider_d'));
select is((select count(*)::int from pg_temp.options() as o(a text, b int, c int)), 2, 'who paused new work is not shown');

-- Booking
select tests.authenticate_as('client_a');
select throws_ok($$select pg_temp.book('09:00', 'provider_d')$$, 'P0001', 'not_allowed', 'nor booked');
select throws_ok($$select pg_temp.book('09:00', p_where => 't-bairro-3')$$, 'P0001', 'not_allowed', 'nor in a neighborhood the provider does not serve');
select throws_ok($$select pg_temp.book('09:00', p_where => null)$$, 'P0001', 'not_allowed', 'nor without saying where');
select throws_ok($$select pg_temp.book('09:00', p_price => 8000)$$, 'P0001', 'price_changed', 'another price than the published one is refused');
select throws_ok($$select pg_temp.book('09:10')$$, 'P0001', 'slot_unavailable', 'an hour the agenda does not offer is refused');
select throws_ok($$select pg_temp.book('21:00')$$, 'P0001', 'slot_unavailable', 'so is one outside the agenda');
create temp table made as select pg_temp.book('09:00') as id;
select is((select status::text || '/' || price_cents || '/' || origin::text from public.bookings where id = (select id from made)),
          'accepted/9000/platform', 'the booking is born confirmed, for the price shown');
select is(pg_temp.book('09:00'), (select id from made), 'the same tap again gives the same booking');
select tests.clear_authentication();
select is((select count(*)::int from public.bookings where service_id = md5('s262-provider_c')::uuid), 1, 'and there is only one');
select is((select array_agg(to_status::text) from public.booking_events where booking_id = (select id from made)), array['accepted'], 'the event is recorded');
select is((select count(*)::int from public.notifications where template = 'atendimento_confirmado' and user_id = tests.uid('client_a')
             and params ->> 'booking_id' = (select id::text from made)), 1, 'the notice of confirmation is queued');

select tests.authenticate_as('client_b');
select throws_ok($$select pg_temp.book('09:00')$$, 'P0001', 'slot_unavailable', 'two clients do not get the same hour');
select throws_ok($$select pg_temp.book('09:30')$$, 'P0001', 'slot_unavailable', 'nor one that overlaps');
select tests.authenticate_as('provider_c');
select throws_ok($$select pg_temp.book('11:00')$$, 'P0001', 'not_allowed', 'nobody books their own service');

-- At most 3 unpaid, and a cancelled one counts for a day
select tests.authenticate_as('client_a');
select lives_ok($$select pg_temp.book('11:00'), pg_temp.book('13:00')$$, 'three unpaid bookings fit');
select throws_ok($$select pg_temp.book('15:00')$$, 'P0001', 'booking_limit', 'a fourth does not');
select public.transition_booking((select id from made), 'canceled');
select throws_ok($$select pg_temp.book('15:00')$$, 'P0001', 'booking_limit', 'cancelling does not open room at once');

-- An unapproved provider
select tests.clear_authentication();
update public.providers set status = 'suspended' where id = tests.uid('provider_e');
select tests.authenticate_as('client_b');
select throws_ok($$select pg_temp.book('09:00', 'provider_e')$$, 'P0001', 'not_allowed', 'a suspended provider is not booked');
select is((select count(*)::int from pg_temp.options() as o(a text, b int, c int)), 1, 'nor shown');
select is((select (s ->> 'instant_booking') from jsonb_array_elements(public.get_provider_page('t-carla') -> 'services') s), 'true', 'the public page says which service is confirmed at once');

select * from finish();
rollback;
