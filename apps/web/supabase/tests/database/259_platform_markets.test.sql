begin;
select plan(24);
-- FD-08: the market of every record, its currency and its day. São Paulo is the only one, and stays the only one open.
select tests.setup_fixture();

select results_eq($$select id, country, city, locale, currency::text, minor_unit::int, status from public.markets$$,
  $$values ('sao-paulo', 'BR', 'São Paulo', 'pt-BR', 'BRL', 2, 'ativa')$$, 'São Paulo is the only market, and it is active');
select is((select timezone from public.markets where id = 'sao-paulo'),
  (select distinct timezone from private.ride_markets where code = 'sao-paulo'), 'with the time zone the rides already used');
select is((select count(*)::int from private.ride_markets r left join public.markets m on m.id = r.code where m.id is null), 0,
  'every ride market names a market of the platform');

-- Every record, the ones of before included, is of São Paulo and in reais
select tests.make_payment(tests.make_booking('provider_a', 'client_a', 't-domestica', tstzrange(now() + interval '9 days', now() + interval '9 days 2 hours')));
select is((select count(*)::int from (
    select market_id, 'BRL' as currency from public.requests union all select market_id, 'BRL' from public.providers
    union all select market_id, currency::text from public.proposals union all select market_id, currency::text from public.bookings
    union all select market_id, currency::text from public.payments union all select market_id, currency::text from public.quotes) r
  where (r.market_id, r.currency) is distinct from ('sao-paulo', 'BRL')), 0, 'every record is of São Paulo and in reais');
select ok((select count(*) from public.payments) > 0 and (select count(*) from public.bookings) > 0, 'and there were records to look at');

-- A market being prepared: nobody sees it and nothing is born in it
insert into public.markets (id, country, city, locale, currency, minor_unit, timezone)
  values ('lisboa', 'PT', 'Lisboa', 'pt-PT', 'EUR', 2, 'Europe/Lisbon');
select is((select status from public.markets where id = 'lisboa'), 'planejada', 'a new market starts as planned');
select throws_ok($$insert into public.markets (id, country, city, locale, currency, minor_unit, timezone)
  values ('nenhures', 'PT', 'Nenhures', 'pt-PT', 'EUR', 2, 'Europe/Nenhures')$$, 'P0001', 'invalid_input', 'its time zone has to exist');
select tests.authenticate_anon();
select results_eq('select id from public.markets', array['sao-paulo'], 'a visitor sees only the active market');
select tests.authenticate_as('client_a');
select results_eq('select id from public.markets', array['sao-paulo'], 'and so does a signed-in person');
select throws_ok($$insert into public.markets (id, country, city, locale, currency, minor_unit, timezone)
  values ('porto', 'PT', 'Porto', 'pt-PT', 'EUR', 2, 'Europe/Lisbon')$$, '42501', null, 'who cannot write one');
select tests.authenticate_as('admin');
select throws_ok($$update public.markets set status = 'ativa' where id = 'lisboa'$$, '42501', null, 'nor can an administrator, from the screen');

-- The people who write straight to a table do not choose another market or currency
select tests.authenticate_as('provider_a');
select lives_ok($$insert into public.quotes (title) values ('Orçamento de teste')$$, 'a quote is written as before');
select is((select market_id || ' ' || currency from public.quotes where title = 'Orçamento de teste'), 'sao-paulo BRL', 'in São Paulo and in reais');
select throws_ok($$insert into public.quotes (title, market_id, currency) values ('Fora', 'lisboa', 'EUR')$$, 'P0001', 'invalid_input', 'a planned market takes no quote');
select throws_ok($$insert into public.quotes (title, currency) values ('Euros', 'EUR')$$, 'P0001', 'invalid_input', 'the currency is the one of the market');
select throws_ok($$update public.quotes set currency = 'EUR' where title = 'Orçamento de teste'$$, 'P0001', 'invalid_input', 'and does not change later');
select throws_ok($$update public.quotes set market_id = 'lisboa' where title = 'Orçamento de teste'$$, 'P0001', 'invalid_input', 'nor does the market');
select throws_ok($$update public.providers set market_id = 'lisboa' where id = tests.uid('provider_a')$$, 'P0001', 'invalid_input', 'a professional does not move to another market');
select tests.clear_authentication();

-- Once active, a second market works with its own currency
update public.markets set status = 'ativa' where id = 'lisboa';
select lives_ok($$insert into public.payments (amount_cents, market_id, currency) values (1000, 'lisboa', 'EUR')$$, 'an active market takes records in its currency');
select throws_ok($$insert into public.payments (amount_cents, market_id) values (1000, 'lisboa')$$, 'P0001', 'invalid_input', 'and refuses the default one, of São Paulo');

-- The day of each market
select is(private.market_date('2026-12-31 23:30Z', 'lisboa'), date '2026-12-31', '23:30 in Lisbon is still the 31st there');
select is(array[private.market_date('2026-07-01 23:30Z', 'lisboa'), private.market_date('2026-07-01 23:30Z', 'sao-paulo')],
  array[date '2026-07-02', date '2026-07-01'], 'in the summer of Lisbon the day turns before the one of São Paulo');
select is(private.market_date(now(), 'sao-paulo'), private.sp_date(now()), 'the day of São Paulo is the one of private.sp_date');
select throws_ok($$select private.market_date(now(), 'nenhures')$$, 'P0001', 'invalid_input', 'an unknown market has no day');

select * from finish();
rollback;
