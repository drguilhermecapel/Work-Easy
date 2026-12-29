-- Plan QT-02: registration in one screen and the waiting list of who wants to work. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();

insert into public.neighborhoods (name, slug, zone) values
  ('Bairro Quatro', 't-bairro-4', 'Oeste'), ('Bairro Sem Zona', 't-bairro-5', null);
select tests.create_user('novo_a', 'Pessoa Nova A');
select tests.create_user('novo_b', 'Pessoa Nova B');
select tests.create_user('novo_c', 'Pessoa Nova C');
select tests.create_user('novo_d', 'Pessoa Nova D');
select tests.accept_terms(key) from unnest(array['novo_b', 'novo_c', 'novo_d']) as key;
create temp table bairros as select slug, id from public.neighborhoods where slug like 't-bairro-%';
grant select on bairros to authenticated, anon;

-- A visitor does nothing here
select tests.authenticate_anon();
select throws_ok($$select public.start_provider('Ana', 't-reparo', (select id from bairros where slug = 't-bairro-1'), 'zona')$$,
                 '42501', null, 'a visitor does not register');
select throws_ok($$select public.join_worker_waitlist('t-reparo', (select id from bairros where slug = 't-bairro-1'), 'zona')$$,
                 '42501', null, 'the waiting list needs an account');
select tests.clear_authentication();

-- What is refused, before anything is written
select tests.authenticate_as('novo_a');
select throws_ok($$select public.start_provider(' ', 't-reparo', (select id from bairros where slug = 't-bairro-1'), 'zona')$$,
                 'P0001', 'invalid_input', 'a name is needed');
select throws_ok($$select public.start_provider('Joana Lima', 't-reparo', null, 'zona')$$, 'P0001', 'invalid_input', 'a district is needed');
select throws_ok($$select public.start_provider('Joana Lima', 't-reparo', (select id from bairros where slug = 't-bairro-1'), 'mundo')$$,
                 'P0001', 'invalid_input', 'the reach comes from the list');
select throws_ok($$select public.start_provider('Joana Lima', 'nao-existe', (select id from bairros where slug = 't-bairro-1'), 'zona')$$,
                 'P0001', 'invalid_input', 'the occupation comes from the catalog');

select throws_ok($$select public.start_provider('Joana Lima', 't-reparo', (select id from bairros where slug = 't-bairro-1'), 'zona')$$,
                 'P0001', 'terms_required', 'no registration without the terms, the privacy policy and the age');
select is((select count(*)::int from public.providers where id = tests.uid('novo_a')), 0, 'and none is left behind');
select tests.clear_authentication();
select tests.accept_terms('novo_a');
select tests.authenticate_as('novo_a');
select throws_ok($$select public.start_provider('Joana Lima', 't-medico', (select id from bairros where slug = 't-bairro-1'), 'zona')$$,
                 'P0001', 'registry_required', 'an occupation with a registry still asks for the number');
select is((select count(*)::int from public.providers where id = tests.uid('novo_a')), 0, 'a refusal leaves no registration');

-- The address comes from the name; the reach records every district of the zone
select is(public.start_provider('  Joana  Líma ', 't-reparo', (select id from bairros where slug = 't-bairro-1'), 'zona') - 'provider_id',
          '{"slug": "joana-lima", "created": true}'::jsonb, 'the page address is made from the name');
select is(public.start_provider('Outro Nome', 't-domestica', (select id from bairros where slug = 't-bairro-2'), 'bairro') - 'provider_id',
          '{"slug": "joana-lima", "created": false}'::jsonb, 'a second call answers the registration that exists');
select tests.clear_authentication();
select is((select display_name || '/' || status::text from public.providers where id = tests.uid('novo_a')), 'Joana Líma/draft',
          'the registration starts as a draft and the second call changed nothing');
select is((select role::text from public.profiles where id = tests.uid('novo_a')), 'provider', 'the role changes with it');
select is((select base_neighborhood_id from public.providers where id = tests.uid('novo_a')),
          (select id from bairros where slug = 't-bairro-1'), 'the home district is kept');
select is((select count(*)::int from public.provider_occupations where provider_id = tests.uid('novo_a')), 1, 'one occupation, not two');
select is((select array_agg(n.slug order by n.slug) from public.provider_neighborhoods pn join public.neighborhoods n on n.id = pn.neighborhood_id
            where pn.provider_id = tests.uid('novo_a') and n.slug like 't-bairro-%'), array['t-bairro-1', 't-bairro-4'],
          'my zone: every district of the zone');
select is((select count(*)::int from public.provider_neighborhoods pn join public.neighborhoods n on n.id = pn.neighborhood_id
            where pn.provider_id = tests.uid('novo_a') and n.zone is distinct from 'Oeste'), 0, 'and none of another zone');
select is((select count(*)::int from public.audit_log where action = 'provider.created' and entity_id = tests.uid('novo_a')::text), 1,
          'audited once');

-- The same name gets a number; a district without a zone serves only itself; the whole city serves all
select tests.authenticate_as('novo_b');
select is(public.start_provider('Joana Lima', 't-reparo', (select id from bairros where slug = 't-bairro-5'), 'zona') ->> 'slug',
          'joana-lima-2', 'the same name gets the next address');
select tests.clear_authentication();
select is((select count(*)::int from public.provider_neighborhoods where provider_id = tests.uid('novo_b')), 1,
          'without a zone, only the home district');

-- Waiting list: one row per person, changed in place, and gone with the registration
select tests.authenticate_as('novo_c');
select is(public.my_worker_waitlist(), null, 'nobody starts in the list');
select lives_ok($$select public.join_worker_waitlist('t-reparo', (select id from bairros where slug = 't-bairro-2'), 'bairro')$$, 'joins');
select lives_ok($$select public.join_worker_waitlist('t-domestica', (select id from bairros where slug = 't-bairro-3'), 'cidade')$$, 'changes the answers');
select is(public.my_worker_waitlist() ->> 'occupation_slug', 't-domestica', 'the last answers stay');
select is(public.my_waitlists_export() #- '{work,created_at}' #- '{work,neighborhood_id}',
          '{"work": {"occupation_slug": "t-domestica", "coverage": "cidade"}, "driving": null, "cities": []}'::jsonb,
          'the data export carries the place in the list');
select throws_ok($$select public.join_worker_waitlist('t-reparo', (select id from bairros where slug = 't-bairro-2'), null)$$,
                 'P0001', 'invalid_input', 'the reach is needed');
select throws_ok($$select public.admin_worker_waitlist_summary()$$, 'P0001', 'not_allowed', 'only administrators read the summary');
select throws_ok($$select count(*) from private.worker_waitlist$$, '42501', null, 'nobody reads the table directly');
select tests.clear_authentication();
select is((select count(*)::int from private.worker_waitlist where user_id = tests.uid('novo_c')), 1, 'one row per person');

select tests.authenticate_as('novo_d');
select lives_ok($$select public.join_worker_waitlist('t-domestica', (select id from bairros where slug = 't-bairro-3'), 'zona')$$, 'another person joins');
select is(public.my_worker_waitlist() ->> 'coverage', 'zona', 'and reads only their own row');
select tests.clear_authentication();

select tests.authenticate_as('admin');
select is(public.admin_worker_waitlist_summary(),
          '[{"occupation_slug": "t-domestica", "neighborhood_name": "Bairro Três", "waiting": 2}]'::jsonb,
          'administrators read how many wait, never who');
select tests.clear_authentication();

select tests.authenticate_as('novo_c');
select is(public.start_provider('!!', 't-reparo', (select id from bairros where slug = 't-bairro-2'), 'cidade') ->> 'slug', 'profissional',
          'a name without letters still gets a valid address');
select is(public.my_worker_waitlist(), null, 'a registration takes the person out of the list');
select throws_ok($$select public.join_worker_waitlist('t-reparo', (select id from bairros where slug = 't-bairro-2'), 'bairro')$$,
                 'P0001', 'not_allowed', 'who is registered does not wait');
select tests.clear_authentication();
select is((select count(*)::int from public.provider_neighborhoods where provider_id = tests.uid('novo_c')),
          (select count(*)::int from public.neighborhoods where city = 'São Paulo'), 'the whole city: every district');

select tests.authenticate_as('novo_d');
select ok(public.leave_worker_waitlist(), 'leaves the list');
select ok(not public.leave_worker_waitlist(), 'leaving again changes nothing');
select lives_ok($$select public.join_worker_waitlist('t-reparo', (select id from bairros where slug = 't-bairro-3'), 'zona')$$, 'and joins again');
select tests.clear_authentication();
select tests.create_user('novo_e', 'Pessoa Nova E');
select tests.accept_terms('novo_e');
select tests.authenticate_as('novo_e');
select public.join_worker_waitlist('t-reparo', (select id from bairros where slug = 't-bairro-3'), 'zona');
select public.join_city_waitlist('MG', 'Belo Horizonte');
select is(public.my_waitlists_export() #>> '{cities,0,city_slug}', 'belo-horizonte', 'and the cities waited for');
select public.become_provider('Pessoa E', 'pessoa-nova-e', 't-reparo');
select is(public.my_worker_waitlist(), null, 'the old registration also takes the person out of the list');
select tests.clear_authentication();
update public.profiles set deleted_at = now() where id = tests.uid('novo_d');
select is((select count(*)::int from private.worker_waitlist), 0, 'a deleted account leaves no row behind');

select * from finish();
rollback;
