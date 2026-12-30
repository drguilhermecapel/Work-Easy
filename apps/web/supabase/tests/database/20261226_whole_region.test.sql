-- Every place of São Paulo and its region is served by everybody who said where they are; the nearer ones come first (DD246).
begin;
select plan(20);
select tests.setup_fixture();
-- Dora is on the other side of the same zone; Fia is in another city; Gal never said where she is.
insert into public.neighborhoods (name, slug, zone) values ('Bairro Quatro', 't-bairro-4', 'Oeste');
insert into public.neighborhoods (name, slug, zone, city) values ('Cidade Vizinha', 't-cidade', 'Grande São Paulo', 'Cidade Vizinha');
update public.providers set base_neighborhood_id = tests.neighborhood('t-bairro-4') where id = tests.uid('provider_c');
update public.providers set base_neighborhood_id = tests.neighborhood('t-cidade') where id = tests.uid('provider_d');
update public.providers set base_neighborhood_id = null where id = tests.uid('provider_e');
delete from public.provider_neighborhoods where provider_id in (tests.uid('provider_c'), tests.uid('provider_d'), tests.uid('provider_e'));

select is(private.place_order(tests.uid('provider_a'), tests.neighborhood('t-bairro-1')), 0, 'the same place comes first');
select is(private.place_order(tests.uid('provider_c'), tests.neighborhood('t-bairro-1')), 1, 'then the same zone');
select is(private.place_order(tests.uid('provider_d'), tests.neighborhood('t-bairro-1')), 2, 'then the rest of the region');
select is(private.place_order(tests.uid('provider_e'), tests.neighborhood('t-bairro-1')), 2, 'also who did not say where they are');
select ok(private.provider_serves(tests.uid('provider_d'), tests.neighborhood('t-bairro-1')), 'who is in another city serves the capital');
select ok(private.provider_serves(tests.uid('provider_a'), tests.neighborhood('t-cidade')), 'and the other way round');
select ok(not private.provider_serves(tests.uid('provider_e'), tests.neighborhood('t-bairro-1')), 'not before saying where they are');
select ok(not private.provider_serves(tests.uid('provider_a'), gen_random_uuid()), 'nor a place that is not in the list');
select ok(not private.provider_serves(tests.uid('provider_a'), null), 'nor a request without a place');

select results_eq($$select slug from public.search_providers('t-reparo', tests.neighborhood('t-bairro-1'))$$,
                  $$values ('t-ana'), ('t-carla'), ('t-davi')$$, 'the search shows the nearer ones first and leaves nobody out');
select is((select slug from public.search_providers('t-reparo', tests.neighborhood('t-cidade')) limit 1), 't-davi', 'from another city the order changes');
select is((select count(*)::int from public.search_providers('t-reparo')), 4, 'without a place, everybody');

-- The request reaches the region, and says where it is
delete from public.notifications;
select tests.authenticate_as('client_a');
insert into public.requests (occupation_slug, neighborhood_id, description)
values ('t-reparo', tests.neighborhood('t-cidade'), 'Torneira pingando na outra cidade');
select tests.clear_authentication();
select is((select array_agg(p.slug order by p.slug) from public.notifications n join public.providers p on p.id = n.user_id
            where n.template = 'pedido_novo'), array['t-ana', 't-carla', 't-davi'], 'everybody who does the work is told');
select tests.authenticate_as('provider_a');
select is((select neighborhood_name from public.open_requests_for_me()), 'Cidade Vizinha', 'and reads where it is before answering');
select lives_ok($$insert into public.proposals (request_id, price_cents) select id, 9000 from public.open_requests_for_me()$$, 'and may answer it');
select tests.authenticate_as('provider_e');
select is((select count(*)::int from public.open_requests_for_me()), 0, 'who did not say where they are sees none');
select throws_ok($$select private.place_order(auth.uid(), null)$$, '42501', null, 'the order is not for the browser');
select tests.clear_authentication();

-- The catalog and the settings
select is((private.city_key('SP', 'Guarulhos')).served, true, 'a city of the region is served');
select is((private.city_key('SP', 'Campinas')).served, false, 'a city outside it is not');
select is((select value from public.platform_settings where key = 'pilot_neighborhoods'), '[]'::jsonb, 'no list of districts is saved');
select * from finish();
rollback;
