-- DD252: a service that left the catalog. Nothing is deleted, nothing new starts with it. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('novo_a', 'Pessoa Nova A');
select tests.accept_terms('novo_a');

-- The catalog of this database came from supabase/seed.sql
select results_eq($$select slug from public.occupations where not is_active and merged_into is null order by slug$$,
                  $$values ('adaptacao-para-acessibilidade'), ('armador-de-ferro'), ('captacao-e-reuso-de-agua-da-chuva')$$,
                  'the services that left without a main one are still there, out of the catalog');
select is((select count(*)::int from public.occupations where is_active and slug in
            ('jardineiro', 'pintor', 'montador-de-moveis', 'diarista', 'secretario-executivo', 'baba', 'cuidador-de-idosos', 'pedreiro')), 8,
          'the eight services that had to stay are active');

-- What existed before the service left
insert into public.requests (id, client_id, occupation_slug, neighborhood_id, description) values
  ('00000000-0000-4000-8000-000000000001', tests.uid('client_a'), 't-reparo', tests.neighborhood('t-bairro-1'), 'Pedido de antes, com proposta');
create temp table antes as
  select tests.make_booking('provider_c', 'client_a', 't-reparo', tstzrange(tests.sp('2030-01-07 09:00'), tests.sp('2030-01-07 10:00'))) as booking;
insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit) values
  (tests.uid('provider_a'), 't-reparo', 'Reparo da Ana', 9000, 'hora'), (tests.uid('provider_a'), 't-domestica', 'Diária da Ana', 20000, 'dia');
select is((select count(*)::int from public.search_providers('t-reparo')), 4, 'before: four professionals');

update public.occupations set is_active = false where slug = 't-reparo';

select is((select count(*)::int from public.search_providers('t-reparo')), 0, 'the search finds nobody for it');
select is((select main_occupation from public.search_providers('t-domestica') where slug = 't-ana'), 't-domestica', 'the others go on');
select is((select other_occupations from public.search_providers('t-domestica') where slug = 't-ana'), '{}'::text[], 'and do not mention it');
select is((select jsonb_agg(o ->> 'slug') from jsonb_array_elements(public.get_provider_page('t-ana') -> 'occupations') o), '["t-domestica"]'::jsonb,
          'the public page does not offer it');
select is((select jsonb_agg(s ->> 'title') from jsonb_array_elements(public.get_provider_page('t-ana') -> 'services') s), '["Diária da Ana"]'::jsonb,
          'nor its price');
select is((select count(*)::int from public.provider_occupations where occupation_slug = 't-reparo'), 4, 'the profiles keep it');
select is((select count(*)::int from public.services where occupation_slug = 't-reparo'), 1, 'and the price they had written');
select is((select status::text from public.bookings where id = (select booking from antes)), 'accepted', 'the booking of before stays');
select lives_ok($$update public.bookings set status = 'canceled' where id = (select booking from antes)$$, 'and can still change');

-- Nothing new, whoever asks
select tests.authenticate_as('client_a');
select throws_ok($$insert into public.requests (occupation_slug, neighborhood_id, description)
                   values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Pedido novo de um serviço que saiu')$$,
                 'P0001', 'service_retired', 'nobody asks for it');
select throws_ok($$insert into public.waitlist_entries (neighborhood_id, occupation_slug) values (tests.neighborhood('t-bairro-1'), 't-reparo')$$,
                 'P0001', 'service_retired', 'nor waits for it');
select lives_ok($$update public.requests set status = 'canceled' where id = '00000000-0000-4000-8000-000000000001'$$,
                'the request of before can still be canceled');
select tests.authenticate_as('provider_b');
select throws_ok($$insert into public.provider_occupations (provider_id, occupation_slug) values (auth.uid(), 't-reparo')$$,
                 'P0001', 'service_retired', 'nobody adds it to the profile');
select tests.authenticate_as('novo_a');
select throws_ok($$select public.start_provider('Joana Lima', 't-reparo', tests.neighborhood('t-bairro-1'), 'bairro')$$,
                 'P0001', 'service_retired', 'nobody registers with it');
select throws_ok($$select public.start_provider('Joana Lima', 't-domestica', tests.neighborhood('t-bairro-1'), 'bairro', null, null, '{t-reparo}')$$,
                 'P0001', 'service_retired', 'nor with it among the others');
select throws_ok($$select public.join_worker_waitlist('t-reparo', tests.neighborhood('t-bairro-1'), 'bairro')$$,
                 'P0001', 'service_retired', 'nor waits to work with it');
select tests.clear_authentication();
select is((select count(*)::int from public.providers where id = tests.uid('novo_a')), 0, 'and no registration is left behind');

-- Coming back is one flag
update public.occupations set is_active = true where slug = 't-reparo';
select is((select count(*)::int from public.search_providers('t-reparo')), 4, 'a service that comes back finds the same people');

select * from finish();
rollback;
