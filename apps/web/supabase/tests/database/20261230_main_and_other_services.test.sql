-- DD252: one main service and others for one professional: registration, change, search. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('novo_a', 'Pessoa Nova A');
select tests.create_user('novo_b', 'Pessoa Nova B');
select tests.accept_terms('novo_a');
select tests.accept_terms('novo_b');
create temp view meus as
  select provider_id, occupation_slug, is_primary, approved, registry_number, registry_uf::text as uf, registry_status::text as registry
    from public.provider_occupations;

-- Registration with several
select tests.authenticate_as('novo_a');
select throws_ok($$select public.start_provider('Joana', 't-reparo', tests.neighborhood('t-bairro-1'), 'bairro', null, null, '{t-medico}')$$,
                 'P0001', 'registry_required', 'a service with a registry number is not taken without it');
select throws_ok($$select public.start_provider('Joana', 't-reparo', tests.neighborhood('t-bairro-1'), 'bairro', null, null, '{nao-existe}')$$,
                 null, null, 'nor one that is not in the catalog');
select throws_ok($$select public.start_provider('Joana', 't-reparo', tests.neighborhood('t-bairro-1'), 'bairro', null, null,
                   (select array_agg('s-' || i) from generate_series(1, 10) i))$$, 'P0001', 'too_many_services', 'ten services at most');
select ok((public.start_provider('Joana', 't-reparo', tests.neighborhood('t-bairro-1'), 'bairro', null, null,
           '{t-domestica,t-reparo,t-domestica,t-cuidado,null}') ->> 'created')::boolean, 'registers with the main service and the others');
select tests.clear_authentication();
select results_eq($$select occupation_slug, is_primary, approved from meus where provider_id = tests.uid('novo_a') order by is_primary desc, occupation_slug$$,
                  $$values ('t-reparo', true, false), ('t-cuidado', false, false), ('t-domestica', false, false)$$,
                  'one main service, each of the others once, none approved');
select tests.authenticate_as('novo_b');
select ok((public.start_provider('Bia', 't-reparo', tests.neighborhood('t-bairro-1'), 'bairro') ->> 'created')::boolean, 'the call of before goes on working');

-- Change: the old main one becomes one of the others
select tests.authenticate_as('novo_a');
select lives_ok($$select public.save_my_occupations('t-domestica', '{t-reparo,t-domestica}')$$, 'saves another main service');
select results_eq($$select occupation_slug, is_primary from public.provider_occupations where provider_id = auth.uid() order by is_primary desc, occupation_slug$$,
                  $$values ('t-domestica', true), ('t-reparo', false)$$, 'the main one changed, and the one left out is gone');
select lives_ok($$select public.save_my_occupations('t-domestica', '{t-reparo}')$$, 'saving again changes nothing');
select throws_ok($$select public.save_my_occupations('t-medico', '{t-domestica}')$$, 'P0001', 'registry_required', 'the registry is still asked');
select results_eq($$select occupation_slug from public.provider_occupations where provider_id = auth.uid() and is_primary$$,
                  $$values ('t-domestica')$$, 'a refusal leaves everything as it was');
select lives_ok($$select public.save_my_occupations('t-medico', '{t-domestica}', '{"t-medico": {"number": " 123 ", "uf": "sp"}}')$$, 'with the number it goes');
select tests.clear_authentication();
select results_eq($$select registry_number, uf, registry, approved from meus where provider_id = tests.uid('novo_a') and is_primary$$,
                  $$values ('123', 'SP', 'informed', false)$$, 'the number is kept, informed and not approved');
select tests.authenticate_as('novo_a');
select throws_ok($$select public.save_my_occupations(null)$$, 'P0001', 'invalid_input', 'a main service is needed');
select throws_ok($$select public.save_my_occupations('nao-existe')$$, 'P0001', 'invalid_input', 'from the catalog');
select throws_ok($$select public.save_my_occupations('t-reparo', '{}', '[]')$$, 'P0001', 'invalid_input', 'the registries are by service');

-- Who may save
select tests.authenticate_anon();
select throws_ok($$select public.save_my_occupations('t-reparo')$$, '42501', null, 'not a visitor');
select tests.authenticate_as('client_a');
select throws_ok($$select public.save_my_occupations('t-reparo')$$, 'P0001', 'not_allowed', 'nor who is not registered to work');
select tests.clear_authentication();
update public.providers set status = 'pending_review' where id = tests.uid('novo_a');
select tests.authenticate_as('novo_a');
select throws_ok($$select public.save_my_occupations('t-reparo')$$, 'P0001', 'not_allowed', 'nor while the team reviews');

-- An approved professional: what was approved stays so, what is new waits
select tests.authenticate_as('provider_a');
select lives_ok($$select public.save_my_occupations('t-reparo', '{t-domestica,t-cuidado}')$$, 'an approved professional changes too');
select tests.clear_authentication();
select results_eq($$select occupation_slug, is_primary, approved from meus where provider_id = tests.uid('provider_a') order by occupation_slug$$,
                  $$values ('t-cuidado', false, false), ('t-domestica', false, true), ('t-reparo', true, true)$$,
                  'approvals stay, and the new service waits for the team');
select is((select count(*)::int from public.provider_occupations where provider_id = tests.uid('provider_c')), 1, 'nobody else changed');

-- The search: main and other, each person once, who has it as the main service first
select tests.authenticate_anon();
select results_eq($$select slug, is_primary from public.search_providers('t-domestica')$$, $$values ('t-ana', false)$$, 'found by another service');
select is((select count(*) from public.search_providers('t-reparo')), (select count(distinct provider_id) from public.search_providers('t-reparo')),
          'nobody twice');
select results_eq($$select main_occupation, other_occupations from public.search_providers('t-reparo') where slug = 't-ana'$$,
                  $$values ('t-reparo', '{t-domestica}'::text[])$$, 'the card says the others, without the one still not approved');
select results_eq($$select main_occupation, other_occupations from public.search_providers('t-domestica') where slug = 't-ana'$$,
                  $$values ('t-reparo', '{}'::text[])$$, 'and the main one when it is not the one searched');
select tests.authenticate_as('provider_a');
select lives_ok($$select public.save_my_occupations('t-domestica', '{t-reparo}')$$, 'back to the first main service');
select tests.clear_authentication();
select is((select slug from public.search_providers('t-reparo', tests.neighborhood('t-bairro-1')) offset 3), 't-ana',
          'same place: who has it as the main service comes first');
update public.providers set base_neighborhood_id = tests.neighborhood('t-bairro-2') where id in (tests.uid('provider_c'), tests.uid('provider_d'), tests.uid('provider_e'));
select is((select slug from public.search_providers('t-reparo', tests.neighborhood('t-bairro-1')) limit 1), 't-ana', 'but the place asked for comes before that');

-- A service taken off the profile
insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit) values (tests.uid('provider_a'), 't-reparo', 'Reparo da Ana', 9000, 'hora');
insert into public.requests (id, client_id, occupation_slug, neighborhood_id, description) values
  ('00000000-0000-4000-8000-000000000001', tests.uid('client_a'), 't-reparo', tests.neighborhood('t-bairro-1'), 'Torneira pingando na cozinha');
select tests.authenticate_as('provider_a');
insert into public.proposals (request_id, price_cents) values ('00000000-0000-4000-8000-000000000001', 9000);
select tests.clear_authentication();
create temp table combinados as select
  tests.make_booking('provider_a', 'client_b', 't-reparo', tstzrange(tests.sp('2030-01-07 09:00'), tests.sp('2030-01-07 10:00'))) as accepted,
  tests.make_booking('provider_a', 'client_b', 't-reparo', tstzrange(tests.sp('2030-01-08 09:00'), tests.sp('2030-01-08 10:00')), 'requested') as asked;
select tests.authenticate_as('provider_a');
select lives_ok($$select public.save_my_occupations('t-domestica')$$, 'takes a service off');
select tests.clear_authentication();
select is((select count(*)::int from public.services where provider_id = tests.uid('provider_a') and occupation_slug = 't-reparo'), 0, 'its prices go with it');
select is((select status::text from public.proposals where provider_id = tests.uid('provider_a')), 'withdrawn', 'the proposal without an answer is taken back');
select is((select status::text from public.bookings where id = (select asked from combinados)), 'canceled', 'and so is the booking request');
select is((select status::text from public.bookings where id = (select accepted from combinados)), 'accepted', 'what was agreed stays');

-- The backfill of the migration, on data like the one before it
update public.provider_occupations set is_primary = false where provider_id in (tests.uid('provider_a'), tests.uid('provider_c'));
insert into public.provider_occupations (provider_id, occupation_slug, approved, created_at) values (tests.uid('provider_c'), 't-cuidado', true, now() - interval '1 day');
create function pg_temp.backfill() returns integer language plpgsql as $$
declare v_rows integer;
begin
  update public.provider_occupations po set is_primary = true
    from (select distinct on (x.provider_id) x.provider_id, x.occupation_slug
            from public.provider_occupations x join public.occupations o on o.slug = x.occupation_slug
           where not exists (select 1 from public.provider_occupations y where y.provider_id = x.provider_id and y.is_primary)
           order by x.provider_id, o.is_active desc, x.approved desc, x.created_at, x.occupation_slug) chosen
   where po.provider_id = chosen.provider_id and po.occupation_slug = chosen.occupation_slug;
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;
select is(pg_temp.backfill(), 2, 'who had no main service gets one');
select is((select occupation_slug from public.provider_occupations where provider_id = tests.uid('provider_c') and is_primary), 't-cuidado', 'the oldest one');
select is(pg_temp.backfill(), 0, 'and again there is nothing to do');
select throws_ok($$update public.provider_occupations set is_primary = true where provider_id = tests.uid('provider_c')$$, '23505', null,
                 'two main services are not possible');

select * from finish();
rollback;
