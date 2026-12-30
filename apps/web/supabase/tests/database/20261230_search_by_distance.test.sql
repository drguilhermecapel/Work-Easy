-- DD252: where to look: anywhere, one place, or so many km around it. Only fictitious people; the places are real ones.
begin;
select no_plan();
select tests.setup_fixture();

select is((select count(*)::int from public.neighborhoods where slug not like 't-%' and latitude is null), 0, 'every place of the catalog has its centre');
select is(private.place_distance_km(tests.neighborhood('moema'), tests.neighborhood('moema')), 0.0, 'from a place to itself');
select ok(private.place_distance_km(tests.neighborhood('moema'), tests.neighborhood('capao-redondo')) between 13 and 16, 'Moema to Capão Redondo');
select is(private.place_distance_km(tests.neighborhood('moema'), tests.neighborhood('guarulhos')),
          private.place_distance_km(tests.neighborhood('guarulhos'), tests.neighborhood('moema')), 'the same both ways');
select is(private.place_distance_km(tests.neighborhood('moema'), tests.neighborhood('t-bairro-1')), null, 'not known without coordinates');
select throws_ok($$update public.neighborhoods set latitude = null where slug = 'moema'$$, '23514', null, 'half a position is not kept');

-- Ana in Moema (reparo is not her main service), Carla in Capão Redondo, Davi in Guarulhos and Eva where no centre is known
delete from public.provider_neighborhoods;
update public.providers set base_neighborhood_id = tests.neighborhood('moema') where id = tests.uid('provider_a');
update public.providers set base_neighborhood_id = tests.neighborhood('capao-redondo') where id = tests.uid('provider_c');
update public.providers set base_neighborhood_id = tests.neighborhood('guarulhos') where id = tests.uid('provider_d');
update public.providers set base_neighborhood_id = tests.neighborhood('t-bairro-2') where id = tests.uid('provider_e');
create function pg_temp.achados(p_place text, p_scope text, p_km integer default null) returns text[] language sql as $$
  select coalesce(array_agg(slug order by n), '{}')
    from public.search_providers('t-reparo', tests.neighborhood(p_place), 20, 0, p_scope, p_km) with ordinality as s(a, b, slug, d, e, f, g, h, i, j, k, l, m, o, p, q, n);
$$;

select tests.authenticate_anon();
select is((select count(*)::int from public.search_providers('t-reparo')), 4, 'anywhere is what happens without a choice');
select is(cardinality(pg_temp.achados('moema', 'any')), 4, 'anywhere: from Moema, the one of Capão Redondo is there too');
select ok('t-carla' = any (pg_temp.achados('moema', 'any')), 'by name');
select is((pg_temp.achados('moema', 'any'))[1], 't-ana', 'and the place only orders');
select is(pg_temp.achados('moema', 'place'), '{t-ana}'::text[], 'one place: only who is there');
select is(pg_temp.achados('pinheiros', 'place'), '{}'::text[], 'a place with nobody is empty: the screen offers the rest');
-- Eva is in the same zone (Sul) and her place has no centre: near enough to show, and last
select is(pg_temp.achados('moema', 'radius', 5), '{t-ana,t-eva}'::text[], '5 km: Capão Redondo is out');
select is(pg_temp.achados('moema', 'radius', 20), '{t-ana,t-carla,t-eva}'::text[], '20 km, nearer first; without a centre, the same zone');
select is(pg_temp.achados('moema', 'radius', 50), '{t-ana,t-carla,t-davi,t-eva}'::text[], '50 km');
select ok(pg_temp.achados('t-bairro-2', 'radius', 5) @> '{t-eva,t-ana,t-carla}'::text[] and not 't-davi' = any (pg_temp.achados('t-bairro-2', 'radius', 5)),
          'who is in the same zone, and not another city');
select results_eq($$select place_name, distance_km > 10 from public.search_providers('t-reparo', tests.neighborhood('moema')) where slug = 't-carla'$$,
                  $$values ('Capão Redondo', true)$$, 'the card says the place and the distance');
select is((select distance_km from public.search_providers('t-reparo') where slug = 't-carla'), null, 'no distance without a place');
select tests.clear_authentication();

-- Who marked a place of the old screen is found there, near or far
insert into public.provider_neighborhoods (provider_id, neighborhood_id) values (tests.uid('provider_d'), tests.neighborhood('moema'));
select is(pg_temp.achados('moema', 'place'), '{t-ana,t-davi}'::text[], 'a place they marked counts as theirs');
select ok('t-davi' = any (pg_temp.achados('moema', 'radius', 5)), 'and a circle never shows less than the place');

-- Pages do not repeat nor lose anybody
select results_eq($$select slug from public.search_providers('t-reparo', tests.neighborhood('moema'), 2, 2, 'radius', 50)$$,
                  $$select slug from public.search_providers('t-reparo', tests.neighborhood('moema'), 20, 0, 'radius', 50) offset 2$$, 'the second page goes on');

-- What is refused
select throws_ok($$select * from public.search_providers('t-reparo', null, 20, 0, 'place')$$, 'P0001', 'invalid_input', 'one place needs a place');
select throws_ok($$select * from public.search_providers('t-reparo', null, 20, 0, 'radius', 5)$$, 'P0001', 'invalid_input', 'so does a circle');
select throws_ok($$select * from public.search_providers('t-reparo', tests.neighborhood('moema'), 20, 0, 'radius')$$, 'P0001', 'invalid_input', 'and its size');
select throws_ok($$select * from public.search_providers('t-reparo', tests.neighborhood('moema'), 20, 0, 'radius', 0)$$, 'P0001', 'invalid_input', 'above zero');
select throws_ok($$select * from public.search_providers('t-reparo', tests.neighborhood('moema'), 20, 0, 'perto')$$, 'P0001', 'invalid_input', 'only the three choices');

-- The choice is of the search: a request goes on reaching the region (DD246)
delete from public.notifications;
select tests.authenticate_as('client_a');
insert into public.requests (occupation_slug, neighborhood_id, description) values ('t-reparo', tests.neighborhood('moema'), 'Torneira pingando na cozinha');
select tests.clear_authentication();
select is((select count(*)::int from public.notifications where template = 'pedido_novo'), 4, 'everybody who does the work is told');

select * from finish();
rollback;
