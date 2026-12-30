-- DD253: a service that became part of a main one. What is going on follows it; nothing is erased. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('novo_m', 'Pessoa Nova M');
select tests.accept_terms('novo_m');

-- The catalog of this database came from supabase/seed.sql
select ok((select count(*) from public.occupations where merged_into is not null) > 900, 'the slices of the main services point at them');
select is_empty($$select o.slug from public.occupations o join public.occupations m on m.slug = o.merged_into where o.is_active or not m.is_active$$,
                'none is active and none points at a service that left');
select ok((select 'inglês' = any (synonyms) or 'aulas de inglês' = any (synonyms) from public.occupations where slug = 'aulas-de-idiomas'),
          'the server finds the main service by the old name');
select throws_ok($$update public.occupations set merged_into = 'pedreiro' where slug = 'pedreiro'$$, '23514', null, 'a service is not part of itself');

-- "t-reparo" (documents only) becomes part of "t-geral" (the same documents, by the hour) -------------------------
insert into public.occupations (slug, area_slug, name) values ('t-geral', 't-area', 'Geral de teste'), ('t-exigente', 't-area', 'Exigente de teste');
insert into public.occupation_policies (occupation_slug, regulated, verification, billing, rating_ranking, labor_lock, price_units, locations, confidence) values
  ('t-geral', false, '{documento_selfie}', 'comissao_primeiro_servico', true, false, '{hora}', '{domicilio}', 'conferido'),
  ('t-exigente', false, '{documento_selfie,antecedentes}', 'comissao_primeiro_servico', true, false, '{hora,servico,dia}', '{domicilio}', 'conferido');
insert into public.provider_documents (provider_id, step, storage_path, status) values
  (tests.uid('provider_a'), 'documento_selfie', tests.uid('provider_a') || '/documento.jpg', 'accepted');
insert into public.requests (id, client_id, occupation_slug, neighborhood_id, description, status) values
  ('00000000-0000-4000-8000-000000000001', tests.uid('client_a'), 't-reparo', tests.neighborhood('t-bairro-1'), 'Pedido aberto', 'open'),
  ('00000000-0000-4000-8000-000000000002', tests.uid('client_a'), 't-reparo', tests.neighborhood('t-bairro-1'), 'Pedido encerrado', 'canceled');
insert into public.waitlist_entries (user_id, neighborhood_id, occupation_slug) values
  (tests.uid('client_a'), tests.neighborhood('t-bairro-1'), 't-reparo'),
  (tests.uid('client_b'), tests.neighborhood('t-bairro-1'), 't-reparo'),
  (tests.uid('client_b'), tests.neighborhood('t-bairro-1'), 't-geral');
insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit) values
  (tests.uid('provider_a'), 't-reparo', 'Por hora', 9000, 'hora'), (tests.uid('provider_d'), 't-reparo', 'Por serviço', 15000, 'servico');
create temp table antes as
  select tests.make_booking('provider_c', 'client_a', 't-reparo', tstzrange(tests.sp('2030-01-07 09:00'), tests.sp('2030-01-07 10:00'))) as booking;
create temp table faltava as
  select po.provider_id, cardinality(private.occupation_missing_steps(po.provider_id, 't-geral')) = 0 as completo
    from public.provider_occupations po where po.occupation_slug = 't-reparo';

update public.occupations set is_active = false, merged_into = 't-geral' where slug = 't-reparo';
select is((select count(*)::int from public.provider_occupations where occupation_slug = 't-geral'), 0, 'nothing moves before the end of the transaction');
set constraints all immediate;

select is((select occupation_slug from public.requests where id = '00000000-0000-4000-8000-000000000001'), 't-geral', 'the open request follows');
select is((select occupation_slug from public.requests where id = '00000000-0000-4000-8000-000000000002'), 't-reparo', 'the closed one is history');
select is((select occupation_slug from public.bookings where id = (select booking from antes)), 't-reparo', 'and so is the booking');
select is((select status::text from public.bookings where id = (select booking from antes)), 'accepted', 'which stays agreed');
select is((select occupation_slug from public.waitlist_entries where user_id = tests.uid('client_a')), 't-geral', 'who waits, waits for the main one');
select is((select count(*)::int from public.waitlist_entries where user_id = tests.uid('client_b')), 2, 'who already waited for it keeps both places');
select is((select count(*)::int from public.provider_occupations where occupation_slug = 't-geral'), 4, 'the four professionals have the main one');
select is((select array_agg(completo order by completo) from faltava), '{f,f,f,t}'::boolean[], 'one of them has the document accepted');
select results_eq($$select po.provider_id, po.approved from public.provider_occupations po where po.occupation_slug = 't-geral' order by 1$$,
                  $$select provider_id, completo from faltava order by 1$$, 'approved only when no document is missing for it');
select ok((select is_primary from public.provider_occupations where provider_id = tests.uid('provider_c') and occupation_slug = 't-geral'), 'the first service of the profile goes on being the first');
select is((select occupation_slug from public.services where title = 'Por hora'), 't-geral', 'the price by the hour follows');
select is((select occupation_slug from public.services where title = 'Por serviço'), 't-reparo', 'the one in a unit the main service does not use stays');
select results_eq($$select provider_id from public.provider_occupations where occupation_slug = 't-reparo'$$, $$select tests.uid('provider_d')$$,
                  'and keeps the old service in that profile; the others lose the empty one');

select lives_ok($$select private.move_merged_occupation('t-reparo', 't-geral')$$, 'it can run again');
select is((select count(*)::int from public.provider_occupations where occupation_slug in ('t-geral', 't-reparo')), 5, 'and changes nothing');

delete from public.provider_occupations where provider_id = tests.uid('provider_d') and occupation_slug = 't-geral';
update public.occupations set merged_into = merged_into where slug = 't-reparo';
select is((select count(*)::int from public.provider_occupations where provider_id = tests.uid('provider_d') and occupation_slug = 't-geral'), 0,
          'the next publication does not give back a service that the person took off');

-- An app of before, still with the old name --------------------------------------------------------------------------
select tests.authenticate_as('client_a');
select lives_ok($$insert into public.requests (occupation_slug, neighborhood_id, description)
                  values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Pedido pelo nome antigo')$$, 'a request by the old name is accepted');
select is((select occupation_slug from public.requests where description = 'Pedido pelo nome antigo'), 't-geral', 'as one for the main service');
select tests.authenticate_as('novo_m');
select throws_ok($$select public.start_provider('Joana Lima', 't-reparo', tests.neighborhood('t-bairro-1'), 'bairro')$$,
                 'P0001', 'service_retired', 'who registers has to choose the main one: it may ask for other documents');
select tests.clear_authentication();

-- A main service that asks for more ---------------------------------------------------------------------------------
update public.occupations set is_active = false, merged_into = 't-exigente' where slug = 't-domestica';
select is((select approved from public.provider_occupations where provider_id = tests.uid('provider_a') and occupation_slug = 't-exigente'), false,
          'nobody is approved without the document that the main service asks for');

-- One that asks for a registry nobody gave
insert into public.occupations (slug, area_slug, name) values ('t-livre', 't-area', 'Livre de teste');
insert into public.occupation_policies (occupation_slug, regulated, verification, billing, rating_ranking, labor_lock, price_units, locations, confidence) values
  ('t-livre', false, '{documento_selfie}', 'so_assinatura', false, false, '{sessao}', '{online}', 'conferido');
insert into public.provider_occupations (provider_id, occupation_slug) values (tests.uid('provider_e'), 't-livre');
select lives_ok($$update public.occupations set is_active = false, merged_into = 't-medico' where slug = 't-livre'$$, 'the merge goes on');
select is((select count(*)::int from public.provider_occupations where provider_id = tests.uid('provider_e') and occupation_slug in ('t-livre', 't-medico')), 1,
          'and that profile stays as it was');

-- Registry and approval go along when the council is the same
insert into public.occupations (slug, area_slug, name) values ('t-clinico', 't-area', 'Clínico de teste');
insert into public.occupation_policies (occupation_slug, regulated, verification, registry_name, regulator_body, billing, rating_ranking, labor_lock, price_units, locations, confidence)
  select 't-clinico', regulated, verification, registry_name, regulator_body, billing, rating_ranking, labor_lock, price_units, locations, confidence
    from public.occupation_policies where occupation_slug = 't-medico';
create temp table medico as select registry_number, registry_uf, registry_status, approved, provider_id,
  cardinality(private.occupation_missing_steps(provider_id, 't-clinico')) = 0 as completo
  from public.provider_occupations where provider_id = tests.uid('provider_b') and occupation_slug = 't-medico';
update public.occupations set is_active = false, merged_into = 't-clinico' where slug = 't-medico';
select results_eq($$select registry_number, registry_uf, registry_status, approved from public.provider_occupations
                    where provider_id = tests.uid('provider_b') and occupation_slug = 't-clinico'$$,
                  $$select registry_number, registry_uf, registry_status, approved and completo from medico$$, 'the registry number and what was checked follow');

-- Nobody calls it from outside
select ok(not has_function_privilege('authenticated', 'private.move_merged_occupation(text, text)', 'execute'), 'it is not for the signed-in');
select ok(not has_function_privilege('service_role', 'private.move_merged_occupation(text, text)', 'execute'), 'nor for the server');

select * from finish();
rollback;
