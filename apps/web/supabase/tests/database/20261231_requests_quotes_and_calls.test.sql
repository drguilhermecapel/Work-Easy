-- Quotes, requests, "chamar agora" and free hours: a yes is to what the person was reading, the notices of a request go out
-- in one order of people, a call is only for who can still take it, and a care schedule is read by who is part of it.
-- Fictitious data.
begin;
select plan(87);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');
select tests.setup_fixture();
create temp table ids (name text primary key, id uuid);
grant all on ids to anon, authenticated, service_role;
create function pg_temp.id(p_name text) returns uuid language sql as $$ select id from ids where name = p_name $$;
create function pg_temp.day(p_days int) returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date + p_days $$;
-- The link of a quote whose id is md5(name): what the client has, whoever is asking here
create function pg_temp.token(p_name text) returns uuid language sql security definer as $$
  select public_token from public.quotes where id = md5(p_name)::uuid $$;

-- 1 -- The date of a quote -----------------------------------------------------------------------------------------------
create function pg_temp.item(p_text text, p_quantity numeric default 1, p_price int default 10000) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('description', p_text, 'quantity', p_quantity, 'unit_price_cents', p_price)) $$;
select tests.authenticate_as('provider_a');
insert into public.quotes (provider_id, title, items, created_at)
values (tests.uid('provider_a'), 'Quadro de luz', pg_temp.item('Quadro de luz'), now() - interval '2 days');
select is((select created_at from public.quotes where title = 'Quadro de luz'), now(), 'the date of a quote is the one of the server');
select throws_ok($$update public.quotes set created_at = now() - interval '2 days' where title = 'Quadro de luz'$$,
                 'P0001', 'not_allowed', 'and it does not change');
select lives_ok($$update public.quotes set notes = 'Material incluso' where title = 'Quadro de luz'$$, 'the rest of a draft does');
select tests.authenticate_as('provider_c');
insert into public.quotes (provider_id, title, items, created_at)
select tests.uid('provider_c'), 'Visita ' || i, pg_temp.item('Visita'), now() - interval '2 days' from generate_series(1, 30) i;
select throws_ok($$insert into public.quotes (provider_id, title, items, created_at)
                   values (tests.uid('provider_c'), 'Visita 31', pg_temp.item('Visita'), now() - interval '2 days')$$,
                 'P0001', 'quote_daily_limit', 'the limit of 30 quotes a day counts by it');

-- 2 -- The items of a quote ----------------------------------------------------------------------------------------------
-- An item as it could be written before: one more key, and four decimals
create function pg_temp.old_items() returns jsonb language sql as $$
  select '[{"description": "Cabo por metro", "quantity": 1.2345, "unit_price_cents": 10000, "obs": "azul"}]'::jsonb $$;
select tests.authenticate_as('provider_a');
select throws_ok($$insert into public.quotes (provider_id, title, items) values (tests.uid('provider_a'), 'Uma chave a mais',
                     '[{"description": "Tomada", "quantity": 1, "unit_price_cents": 10000, "obs": "branca"}]')$$,
                 'P0001', 'quote_items_invalid', 'an item is a description, a quantity and a unit price, and nothing else');
select throws_ok($$insert into public.quotes (provider_id, title, items)
                   values (tests.uid('provider_a'), 'Quatro casas', pg_temp.item('Cabo', 1.2345))$$,
                 'P0001', 'quote_items_invalid', 'the quantity has up to 3 decimals');
select lives_ok($$insert into public.quotes (provider_id, title, items)
                  values (tests.uid('provider_a'), 'Três casas', pg_temp.item('Cabo', 1.125, 1000))$$, 'three are written as ever');
select is((select total_cents from public.quotes where title = 'Três casas'), 1125, 'and the total follows them');
select throws_ok($$update public.quotes set items = pg_temp.old_items() where title = 'Três casas'$$,
                 'P0001', 'quote_items_invalid', 'the same when the items of a draft change');

-- A quote saved before the rule (written here with the trigger of the total off) goes on as it is.
-- The answer of the client, or the reason of the refusal. The site published before this rule sends no version
create function pg_temp.answer(p_name text, p_accept boolean, p_total int, p_version text default null) returns text language plpgsql as $$
begin
  if p_version is null then
    return public.respond_quote(p_token => pg_temp.token(p_name), p_accept => p_accept, p_expected_total_cents => p_total)::text;
  end if;
  return public.respond_quote(p_token => pg_temp.token(p_name), p_accept => p_accept, p_expected_total_cents => p_total,
                              p_version => p_version)::text;
exception when others then
  return sqlerrm;
end $$;
select tests.clear_authentication();
alter table public.quotes disable trigger quotes_10_total;
insert into public.quotes (id, provider_id, client_name, title, items, total_cents, valid_until, status)
select md5('old ' || name)::uuid, tests.uid('provider_e'), 'Cliente de teste', 'Antigo', pg_temp.old_items(), 12345, pg_temp.day(days), 'sent'
  from (values ('accepted', 10), ('expired', -1), ('title', 10), ('items', 10), ('sent', 10)) v(name, days);
alter table public.quotes enable trigger quotes_10_total;
select tests.authenticate_anon();
select is(pg_temp.answer('old accepted', true, 12345), 'accepted', 'the client accepts a quote saved before the rule');
select tests.authenticate_as('provider_e');
select isnt(public.mark_quote_completed(md5('old accepted')::uuid, true), null, 'the professional marks it as done');
select lives_ok($$update public.quotes set status = 'draft' where id = md5('old title')::uuid$$, 'takes one back');
select lives_ok($$update public.quotes set title = 'Antigo com outro título', status = 'sent' where id = md5('old title')::uuid$$,
                'and sends it again with another title');
select is((public.resend_quote(md5('old items')::uuid, 'Antigo', pg_temp.item('Cabo por metro', 1.234), null, 'Cliente de teste',
                               null, pg_temp.day(10), null)).total_cents, 12340, 'with other items, they are the ones of today');
select throws_ok($$select public.resend_quote(md5('old items')::uuid, 'Antigo', pg_temp.old_items(), null, 'Cliente de teste',
                                              null, pg_temp.day(10), null)$$,
                 'P0001', 'quote_items_invalid', 'and not the ones of before again');
select tests.clear_authentication();
select lives_ok('select private.expire_stale()', 'the hourly routine goes through them all');
select is((select status::text from public.quotes where id = md5('old expired')::uuid), 'expired', 'and the one whose day passed expires');

-- 3 -- The client accepts the quote that is on the screen ----------------------------------------------------------------
create temp table seen (version text);
grant all on seen to anon, authenticated, service_role;
create function pg_temp.version_of(p_name text) returns text language sql as $$
  select public.get_quote_by_token(pg_temp.token(p_name)) ->> 'version' $$;
-- Sends the quote again and goes back to the visitor who has the link
create function pg_temp.resend(p_name text, p_title text, p_item text, p_days int, p_notes text, p_client text default 'Cliente de teste')
returns void language plpgsql as $$
begin
  perform tests.authenticate_as('provider_a');
  perform public.resend_quote(md5(p_name)::uuid, p_title, pg_temp.item(p_item, 1, 150000), null, p_client, null, pg_temp.day(p_days), p_notes);
  perform tests.authenticate_anon();
end $$;
-- Seven quotes with the same text, sent on the same day
select tests.authenticate_as('provider_a');
insert into public.quotes (id, provider_id, client_name, title, items, valid_until, notes, status)
select md5(name)::uuid, tests.uid('provider_a'), 'Cliente de teste', 'Pintura da sala', pg_temp.item('Pintar 3 cômodos', 1, 150000),
       pg_temp.day(30), 'Tinta inclusa', 'sent'
  from unnest(array['item', 'notes', 'validity', 'title', 'same text', 'page of before', 'refused']) name;
select tests.authenticate_anon();
insert into seen values (pg_temp.version_of('same text'));
select isnt((select version from seen), null, 'the page of a quote has the version of what it shows');

select pg_temp.resend('item', 'Pintura da sala', 'Pintar 1 cômodo', 30, 'Tinta inclusa');
select is(pg_temp.answer('item', true, 150000, (select version from seen)), 'quote_total_changed',
          'with another item, the page has to be read again');
select pg_temp.resend('notes', 'Pintura da sala', 'Pintar 3 cômodos', 30, 'Tinta por conta do cliente');
select is(pg_temp.answer('notes', true, 150000, (select version from seen)), 'quote_total_changed', 'the same with other notes');
select pg_temp.resend('validity', 'Pintura da sala', 'Pintar 3 cômodos', 5, 'Tinta inclusa');
select is(pg_temp.answer('validity', true, 150000, (select version from seen)), 'quote_total_changed', 'with another validity');
select pg_temp.resend('title', 'Pintura da casa', 'Pintar 3 cômodos', 30, 'Tinta inclusa');
select is(pg_temp.answer('title', true, 150000, (select version from seen)), 'quote_total_changed', 'and with another title');
select is(pg_temp.answer('title', true, 150000, pg_temp.version_of('title')), 'accepted', 'read again, it is accepted');

select pg_temp.resend('same text', 'Pintura da sala', 'Pintar 3 cômodos', 30, 'Tinta inclusa', 'Outro nome');
select is(pg_temp.version_of('same text'), (select version from seen), 'the same text, sent again to a name written in another way, is the same quote');
select is(pg_temp.answer('same text', true, null, (select version from seen)), 'not_allowed', 'the total is still part of the answer');
select is(pg_temp.answer('same text', true, 149999, (select version from seen)), 'quote_total_changed', 'and has to be the one of the quote');
select is(pg_temp.answer('same text', true, 150000, (select version from seen)), 'accepted', 'the client accepts what they read');
select tests.clear_authentication();
select results_eq($$select data ->> 'total_cents', data ->> 'version' from public.audit_log
                     where action = 'quote.accepted' and entity_id = md5('same text')::uuid::text$$,
                  $$select '150000', coalesce(version, 'the version') from seen$$, 'and the record of the answer says the total and the text');

select pg_temp.resend('page of before', 'Pintura da sala', 'Pintar 1 cômodo', 30, 'Tinta inclusa');
select is(pg_temp.answer('page of before', true, 140000), 'quote_total_changed', 'a page opened before this rule is held to the total');
select is(pg_temp.answer('page of before', true, 150000), 'accepted', 'and accepts with it');
select pg_temp.resend('refused', 'Pintura da sala', 'Pintar 1 cômodo', 30, 'Tinta inclusa');
select is(pg_temp.answer('refused', false, null, (select version from seen)), 'declined', 'a no is to any text');
select tests.clear_authentication();

-- 4 -- One order for the notices of a request ----------------------------------------------------------------------------
-- 36 more professionals of the service, whose ids follow their numbers: 1 to 10 are in another place, 11 to 36 in the place
-- of the requests. With the four of the fixture, thirty are near: as many as one request tells
create function pg_temp.extra(p_number int) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-' || lpad(p_number::text, 12, '0'))::uuid $$;
insert into auth.users (id, email, email_confirmed_at)
select pg_temp.extra(i), 'extra_' || i || '@test.local', now() from generate_series(1, 36) i;
insert into public.providers (id, display_name, slug, status, base_neighborhood_id, accepts_platform_requests)
select pg_temp.extra(i), 'Extra ' || i, 't-extra-' || i, 'approved',
       tests.neighborhood(case when i <= 10 then 't-bairro-2' else 't-bairro-1' end), false from generate_series(1, 36) i;
insert into public.provider_occupations (provider_id, occupation_slug, is_primary, approved)
select pg_temp.extra(i), 't-reparo', true, true from generate_series(1, 36) i;
create function pg_temp.ask(p_name text, p_client text) returns void language sql as $$
  with r as (insert into public.requests (client_id, occupation_slug, neighborhood_id, description, urgent)
             values (tests.uid(p_client), 't-reparo', tests.neighborhood('t-bairro-1'), 'Torneira da cozinha pingando', true) returning id)
  insert into ids select p_name, id from r $$;
-- Who was told, in the order in which it was done (cmin is the number of the command that wrote the notice)
create function pg_temp.told(p_request text, p_template text) returns uuid[] language sql security definer as $$
  select array_agg(n.user_id order by n.cmin::text::bigint) from public.notifications n
   where n.template = p_template and n.params ->> 'request_id' = (select id::text from ids where name = p_request) $$;
create function pg_temp.by_id(p_people uuid[]) returns uuid[] language sql as $$ select array_agg(p order by p) from unnest(p_people) p $$;

-- The second wave of a request, a day later: the four of the first one were told while the others were not taking requests
select tests.authenticate_as('client_b');
select pg_temp.ask('again', 'client_b');
select tests.clear_authentication();
update public.providers set accepts_platform_requests = true where slug like 't-extra-%';
update public.requests set created_at = now() - interval '25 hours' where id = pg_temp.id('again');
select tests.authenticate_as('client_b');
select is(public.renotify_request(pg_temp.id('again')), 30, 'the second wave of a request tells thirty more');
select tests.clear_authentication();
select is((pg_temp.told('again', 'pedido_novo'))[5:], pg_temp.by_id((pg_temp.told('again', 'pedido_novo'))[5:]), 'in the order of their ids');

select tests.authenticate_as('client_a');
select pg_temp.ask('wave', 'client_a');
select tests.clear_authentication();
select is(pg_temp.by_id(pg_temp.told('wave', 'pedido_novo')),
          (select array_agg(p.id order by p.id) from public.providers p where p.base_neighborhood_id = tests.neighborhood('t-bairro-1')),
          'a new request tells the thirty who are nearer');
select is(pg_temp.told('wave', 'pedido_novo'), pg_temp.by_id(pg_temp.told('wave', 'pedido_novo')), 'in the order of their ids too');

-- A call. Ten have a closed price and are free all day: 32 to 36 are near, 1 to 5 are not
update public.platform_settings set value = 'true' where key in ('call_now_enabled', 'instant_booking_enabled');
insert into public.availability (provider_id, weekday, start_time, end_time)
select pg_temp.extra(i), d, '00:00', '23:59' from generate_series(1, 36) i, generate_series(0, 6) d where i <= 5 or i >= 32;
insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit, duration_minutes, active, instant_booking)
select pg_temp.extra(i), 't-reparo', 'Conserto', 10000, 'servico', 60, true, true from generate_series(1, 36) i where i <= 5 or i >= 32;
select tests.authenticate_as('client_a');
select is(public.call_now(pg_temp.id('wave'), 10000), 5, 'a call tells five at first');
select tests.clear_authentication();
select is(pg_temp.told('wave', 'chamado_agora'), (select array_agg(pg_temp.extra(i) order by i) from generate_series(32, 36) i),
          'the five who are nearer, in the order of their ids');

-- In the minute until the second wave the client blocks one of the others, the team suspends one and one stops taking requests
select tests.authenticate_as('client_a');
select public.block_provider(pg_temp.extra(1));
select tests.authenticate_as('admin');
select public.admin_set_provider_status(pg_temp.extra(2), 'suspended', 'Teste');
select tests.authenticate_as('extra_3');
update public.providers set accepts_platform_requests = false where id = pg_temp.extra(3);
select tests.clear_authentication();
-- one of the five already told stops for a moment too, and another request is still in its first minute
update public.providers set accepts_platform_requests = false where id = pg_temp.extra(33);
insert into public.request_offers (request_id, provider_id, service_id, price_cents, duration_minutes, status, expires_at)
select pg_temp.id('again'), s.provider_id, s.id, s.price_min_cents, s.duration_minutes, 'waiting', now() + interval '9 minutes' from public.services s where s.provider_id = pg_temp.extra(3);
update public.request_offers set created_at = now() - interval '61 seconds' where request_id = pg_temp.id('wave');
select private.advance_request_calls();
select results_eq($$select o.provider_id, o.status from public.request_offers o
                     where o.request_id = pg_temp.id('wave') and o.provider_id <= pg_temp.extra(5) order by 1$$,
                  $$values (pg_temp.extra(1), 'expired'), (pg_temp.extra(2), 'expired'), (pg_temp.extra(3), 'expired'),
                           (pg_temp.extra(4), 'offered'), (pg_temp.extra(5), 'offered')$$,
                  'the second wave of a call is for who could still be called');
select is((pg_temp.told('wave', 'chamado_agora'))[6:], array[pg_temp.extra(4), pg_temp.extra(5)], 'and nobody else is told');
select results_eq($$select o.provider_id, o.status from public.request_offers o where (o.request_id, o.provider_id) in
                     ((pg_temp.id('wave'), pg_temp.extra(33)), (pg_temp.id('again'), pg_temp.extra(3))) order by 1$$,
                  $$values (pg_temp.extra(3), 'waiting'), (pg_temp.extra(33), 'offered')$$,
                  'who was already told keeps the call, and the call of another request waits for its own minute');
delete from public.request_offers where request_id = pg_temp.id('again');

-- 5 -- The calls on the screen of the professional -----------------------------------------------------------------------
select tests.authenticate_as('client_a');
select public.block_provider(pg_temp.extra(36));
select tests.authenticate_as('extra_36');
select is_empty('select * from public.my_request_offers()', 'a call across a block leaves the screen');
select tests.authenticate_as('extra_34');
select is((select count(*)::int from public.my_request_offers()), 1, 'a call shows to who was told');
update public.providers set accepts_platform_requests = false where id = pg_temp.extra(34);
select is_empty('select * from public.my_request_offers()', 'and leaves the screen of who stopped taking requests');
select tests.authenticate_as('extra_35');
select results_eq('select request_id, price_cents from public.my_request_offers()', $$values (pg_temp.id('wave'), 10000)$$,
                  'the others still have theirs');
select tests.clear_authentication();
update public.platform_settings set value = 'false' where key = 'call_now_enabled';
select tests.authenticate_as('extra_35');
select is_empty('select * from public.my_request_offers()', 'and nobody has one while the calls are turned off');
select tests.clear_authentication();
update public.platform_settings set value = 'true' where key = 'call_now_enabled';

-- 6 -- What the client may change in a request ---------------------------------------------------------------------------
select tests.authenticate_as('client_a');
select throws_ok($$update public.requests set description = 'Trocar a torneira e o chuveiro' where id = pg_temp.id('wave')$$,
                 'P0001', 'invalid_transition', 'while a call is out the text stays as it was written');
select lives_ok($$update public.requests set description = description, urgent = false, preferred_dates = 'Depois das 14h'
                   where id = pg_temp.id('wave')$$, 'the rest of the request changes');
select tests.authenticate_as('client_b');
select lives_ok($$update public.requests set description = 'Torneira do tanque pingando' where id = pg_temp.id('again')$$, 'a call of one request holds no other request');
select tests.clear_authentication();
update public.request_offers set status = case when provider_id = pg_temp.extra(5) then 'waiting' else 'expired' end where request_id = pg_temp.id('wave');
select tests.authenticate_as('client_a');
select throws_ok($$update public.requests set description = 'Trocar a torneira e o chuveiro' where id = pg_temp.id('wave')$$,
                 'P0001', 'invalid_transition', 'and the text waits while somebody is about to be told');
select tests.clear_authentication();
update public.request_offers set expires_at = now() where request_id = pg_temp.id('wave');
select tests.authenticate_as('client_a');
select is(public.request_live_status(pg_temp.id('wave')) #>> '{call,live}', 'false', 'when the call is over');
select lives_ok($$update public.requests set description = 'Trocar a torneira e o chuveiro' where id = pg_temp.id('wave')$$,
                'the text is free again');

select pg_temp.ask('taken', 'client_a');
select public.call_now(pg_temp.id('taken'), 10000);
select tests.authenticate_as('extra_35');
select isnt(public.accept_request_offer((select id from public.my_request_offers()), 30), null, 'a professional takes a job');
select tests.clear_authentication();
delete from public.request_offers where request_id = pg_temp.id('taken'); -- as the routine does with the old ones
select tests.authenticate_as('client_a');
select throws_ok($$update public.requests set description = 'Trocar a torneira e o chuveiro' where id = pg_temp.id('taken')$$,
                 'P0001', 'invalid_transition', 'and its text stays as it was written, also after the offers are cleared');

select tests.authenticate_as('client_b');
select throws_ok($$update public.requests set id = gen_random_uuid() where id = pg_temp.id('again')$$,
                 'P0001', 'not_allowed', 'a request keeps its id');

-- 7 -- Who reads that a professional is on a care shift ------------------------------------------------------------------
create function pg_temp.prices(p_who text default null) returns text language plpgsql as $$
declare v_range text;
begin
  if p_who is null then perform tests.authenticate_anon(); else perform tests.authenticate_as(p_who); end if;
  select price_min_cents || ' to ' || price_max_cents into v_range from public.call_now_range('t-reparo', tests.neighborhood('t-bairro-1'));
  perform tests.clear_authentication();
  return v_range;
end $$;
select tests.clear_authentication();
insert into public.provider_occupations (provider_id, occupation_slug, approved)
values (tests.uid('provider_c'), 't-cuidado', true), (tests.uid('provider_d'), 't-cuidado', true);
select tests.authenticate_as('provider_c');
insert into public.availability (provider_id, weekday, start_time, end_time)
select tests.uid('provider_c'), d, '00:00', '23:59' from generate_series(0, 6) d;
insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit, duration_minutes, active, instant_booking)
values (tests.uid('provider_c'), 't-reparo', 'Conserto', 9000, 'servico', 60, true, true);
select is(pg_temp.prices(), '9000 to 10000', 'a visitor reads the price range of a call');
select tests.authenticate_as('client_b');
insert into public.households (id, name, neighborhood_id) values (md5('casa b')::uuid, 'Casa B', tests.neighborhood('t-bairro-1'));
insert into public.shifts (id, household_id, period, rate_cents, caregiver_payout_cents)
values (md5('now')::uuid, md5('casa b')::uuid, tstzrange(now() - interval '30 minutes', now() + interval '6 hours'), 30000, 30000);
select public.offer_shift(md5('now')::uuid, array[tests.uid('provider_c')]);
select tests.authenticate_as('provider_c');
select is(public.accept_shift_offer(md5('now')::uuid)::text, 'assigned', 'one of them goes on a care shift');
select is(pg_temp.prices(), '9000 to 10000', 'the range is the same for a visitor');
select is(pg_temp.prices('client_a'), '9000 to 10000', 'and for another account');
select is(pg_temp.prices('client_b'), '10000 to 10000', 'only the house of the shift reads that they are busy');
select tests.authenticate_as('client_a');
select pg_temp.ask('care', 'client_a');
select is(public.call_now(pg_temp.id('care'), 9000), 0, 'the call itself leaves out who is on a care shift');
select tests.clear_authentication();
update public.shifts set status = 'checked_in' where id = md5('now')::uuid;
select tests.authenticate_as('client_a');
select is(public.call_now(pg_temp.id('care'), 9000), 0, 'the same after the entry is recorded');
select ok(public.call_now(pg_temp.id('care'), 10000) > 0, 'and reaches the others');
select tests.clear_authentication();
select is_empty($$select 1 from public.request_offers where provider_id = tests.uid('provider_c')$$, 'without a word to who is on the shift');
update public.shifts set period = tests.sp_period(tests.at(41, 0, '08:00'), 4) where id = md5('now')::uuid;
select pg_temp.ask('care later', 'client_b');
select tests.authenticate_as('client_b');
select is(public.call_now(pg_temp.id('care later'), 9000), 1, 'a shift on another day leaves nobody out');
select tests.clear_authentication();

-- The free hours of a Monday from 08:00 to 18:00, an hour each: 19 starts, 5 of them over a shift from 10:00 to 12:00
create function pg_temp.free(p_who text default null) returns int language plpgsql as $$
declare v_free int;
begin
  if p_who is null then perform tests.authenticate_anon(); else perform tests.authenticate_as(p_who); end if;
  v_free := cardinality(public.available_slots(tests.uid('provider_d'), tests.future_monday(42), 60));
  perform tests.clear_authentication();
  return v_free;
end $$;
select tests.authenticate_as('provider_d');
insert into public.availability (provider_id, weekday, start_time, end_time) values (tests.uid('provider_d'), 1, '08:00', '18:00');
select tests.authenticate_as('client_b');
insert into public.shifts (id, household_id, period, rate_cents, caregiver_payout_cents)
values (md5('monday')::uuid, md5('casa b')::uuid, tests.sp_period(tests.at(42, 0, '10:00'), 2), 30000, 30000);
select public.offer_shift(md5('monday')::uuid, array[tests.uid('provider_d')]);
select tests.authenticate_as('client_a');
insert into public.households (id, name, neighborhood_id) values (md5('casa a')::uuid, 'Casa A', tests.neighborhood('t-bairro-1'));
insert into public.shifts (id, household_id, period, rate_cents, caregiver_payout_cents)
values (md5('other day')::uuid, md5('casa a')::uuid, tests.sp_period(tests.at(30, 2, '08:00'), 4), 30000, 30000);
select public.offer_shift(md5('other day')::uuid, array[tests.uid('provider_d')]);
select tests.authenticate_as('provider_d');
select public.accept_shift_offer(md5('monday')::uuid), public.accept_shift_offer(md5('other day')::uuid);
select is(pg_temp.free(), 19, 'a visitor sees the hours the professional opened');
select is(pg_temp.free('provider_d'), 14, 'the professional sees their care shift');
select is(pg_temp.free('client_b'), 14, 'and so does the house of that shift');
select is(pg_temp.free('client_a'), 14, 'and a house with a shift to come on another day');
select tests.authenticate_as('client_a');
select public.cancel_shift(md5('other day')::uuid, 'Não preciso mais');
select is(pg_temp.free('client_a'), 19, 'after it is canceled the house sees what a visitor sees');
insert into public.shifts (household_id, period, rate_cents, status, provider_id) values
  (md5('casa a')::uuid, tstzrange(now() - interval '60 days', now() - interval '60 days' + interval '4 hours'), 30000, 'completed', tests.uid('provider_d')),
  (md5('casa a')::uuid, tstzrange(now() - interval '30 days', now() - interval '30 days' + interval '4 hours'), 30000, 'assigned', tests.uid('provider_d'));
select is(pg_temp.free('client_a'), 19, 'a shift that was done, or whose day passed, does not count');
insert into public.shifts (household_id, period, rate_cents, status, provider_id) values
  (md5('casa a')::uuid, tstzrange(now() - interval '1 hour', now() + interval '3 hours'), 30000, 'checked_in', tests.uid('provider_d'));
select is(pg_temp.free('client_a'), 14, 'the one that is going on does');

-- 8 -- Accounts that are closed ------------------------------------------------------------------------------------------
select tests.create_user('closed', 'Conta de teste');
select tests.authenticate_as('closed');
select pg_temp.ask('before', 'closed');
select ok(public.call_now(pg_temp.id('before'), 10000) > 0, 'somebody calls the professionals');
select tests.authenticate_service();
select public.anonymize_user(tests.uid('closed'));
select tests.clear_authentication();
select is((select r.status::text || ', ' || (select string_agg(distinct o.status, ' ') from public.request_offers o where o.request_id = r.id)
             from public.requests r where r.id = pg_temp.id('before')), 'canceled, expired', 'closing the account cancels the open request and ends its call');
select tests.authenticate_as('closed');
select throws_ok($$select pg_temp.ask('closed', 'closed')$$, 'P0001', 'not_allowed', 'an account that was closed opens no request');
select throws_ok($$update public.requests set description = 'Outro texto, com um telefone' where id = pg_temp.id('before')$$,
                 'P0001', 'not_allowed', 'does not write the old one again');
select throws_ok($$select public.renotify_request(pg_temp.id('before'))$$, 'P0001', 'invalid_transition', 'does not announce it again');
select throws_ok($$select public.call_now(pg_temp.id('before'), 10000)$$, 'P0001', 'request_not_open', 'and calls nobody');
select tests.authenticate_as('extra_35');
select is_empty($$select 1 from public.open_requests_for_me() where id = pg_temp.id('before')$$, 'the professionals do not see it');
select throws_ok($$insert into public.proposals (request_id, price_cents) values (pg_temp.id('before'), 9000)$$, 'P0001', 'request_not_open',
                 'nor send a proposal to it');
select tests.authenticate_as('client_b');
select lives_ok($$select pg_temp.ask('in use', 'client_b')$$, 'an account in use does');
-- Closing an account clears what it wrote, also what its owner could no longer change
select tests.authenticate_service();
select public.anonymize_user(tests.uid('client_a')), public.anonymize_user(tests.uid('provider_e'));
select tests.clear_authentication();
select is((select description from public.requests where id = pg_temp.id('taken')), 'Pedido removido a pedido do titular.',
          'closing an account clears the text of a request that was taken');
select is((select count(*)::int from public.quotes where provider_id = tests.uid('provider_e') and client_name is null and title = 'Orçamento removido'),
          5, 'and the quotes saved before the rule of the items');

-- 9 -- Who may call what -------------------------------------------------------------------------------------------------
create function pg_temp.callers(p_function text) returns text language sql as $$
  select case when to_regprocedure(p_function) is null then 'no such function'
              else coalesce((select string_agg(r, ', ' order by r) from unnest('{anon,authenticated,service_role}'::text[]) r
                              where has_function_privilege(r, to_regprocedure(p_function)::oid, 'execute')), 'nobody') end $$;
select is(pg_temp.callers('public.respond_quote(uuid,boolean,integer,text)'), 'anon, authenticated, service_role', 'who has the link answers a quote');
select is(pg_temp.callers('public.respond_quote(uuid,boolean,integer)'), 'no such function', 'in one way');
select is(pg_temp.callers('private.request_called(uuid)'), 'authenticated, service_role', 'whether a call is out is asked by who writes a request');
select is(pg_temp.callers('private.call_now_candidates(text,uuid,uuid,boolean)'), 'nobody', 'who would be called is not asked by the browser');
select * from finish();
rollback;
