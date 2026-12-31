-- A review is corrected only by who wrote it, and hidden or shown only by the administration, which leaves a record. A closed
-- account writes no review and no profile. The reference of a block says nothing about the person. A change made by hand to
-- the catalog is recorded. Fictitious data.
begin;
select plan(81);
select tests.setup_fixture();

create temp table ids (name text primary key, id uuid not null);
grant all on ids to anon, authenticated, service_role;
insert into ids values
  ('job', tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(4, 0, '09:00')), 'completed')),
  ('job_2', tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(4, 1, '09:00')), 'completed')),
  ('job_3', tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(4, 2, '09:00')), 'completed')),
  ('job_4', tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(4, 3, '09:00')), 'completed')),
  ('job_b', tests.make_booking('provider_a', 'client_b', 't-reparo', tests.sp_period(tests.at(4, 4, '09:00')), 'completed')),
  ('no_rating', tests.make_booking('provider_b', 'client_a', 't-medico', tests.sp_period(tests.at(4, 0, '09:00')), 'completed'));
do $$ begin perform tests.make_payment(i.id) from ids i; end $$;

-- What this file recorded: the log takes the time of the transaction
create temp view log as
  select a.id, a.action, a.entity, a.entity_id, a.actor_id, a.data from public.audit_log a
   where a.at = now() and a.entity in ('review', 'area', 'occupation', 'occupation_policy', 'neighborhood');

-- ================================================================ what is written in a review
select tests.authenticate_as('client_a');
select lives_ok(format($$insert into public.reviews (booking_id, client_id, rating, comment)
                         values ((select id from ids where name = 'job'), %L, 4, 'Chegou na hora')
                         returning id, booking_id, client_id, provider_id, rating, comment, published, created_at$$, tests.uid('client_a')),
                'the client writes a review and reads it back, as the app does');
select throws_ok($$insert into public.reviews (id, booking_id, rating) values (gen_random_uuid(), (select id from ids where name = 'job_2'), 5)$$,
                 '42501', null, 'the identifier of a review is given by the server');
select throws_ok($$insert into public.reviews (booking_id, rating, created_at)
                   values ((select id from ids where name = 'job_3'), 5, now() + interval '1 year')$$,
                 '42501', null, 'and so is its date');
select throws_ok($$update public.reviews set provider_id = null where booking_id = (select id from ids where name = 'job')$$,
                 '42501', null, 'a review stays with the professional it is about');
select throws_ok($$update public.reviews set created_at = now() + interval '1 year' where booking_id = (select id from ids where name = 'job')$$,
                 '42501', null, 'with the date it was written');
select throws_ok($$update public.reviews set booking_id = (select id from ids where name = 'job_4')
                    where booking_id = (select id from ids where name = 'job')$$,
                 '42501', null, 'and with its booking');
select lives_ok($$update public.reviews set rating = 5, comment = 'Chegou na hora e resolveu'
                   where booking_id = (select id from ids where name = 'job')$$, 'the author corrects the rating and the comment');
select tests.authenticate_anon();
select ok(public.get_provider_page('t-ana') -> 'reviews' @> '[{"rating": 5, "comment": "Chegou na hora e resolveu"}]',
          'and the page of the professional shows the correction');

-- The rule of the row does not depend on the permission of the column
select tests.clear_authentication();
grant update on public.reviews to authenticated;
select tests.authenticate_as('client_a');
select throws_ok($$update public.reviews set provider_id = null where booking_id = (select id from ids where name = 'job')$$,
                 'P0001', 'not_allowed', 'with the permission of the whole table, the review still stays with the professional');
select throws_ok($$update public.reviews set created_at = now() + interval '1 year' where booking_id = (select id from ids where name = 'job')$$,
                 'P0001', 'not_allowed', 'and with its date');
select tests.clear_authentication();
revoke update on public.reviews from authenticated;
grant update (rating, comment, published) on public.reviews to authenticated;

-- ================================================================ the part of the administration
select tests.authenticate_as('admin');
select throws_ok($$update public.reviews set rating = 1 where booking_id = (select id from ids where name = 'job')$$,
                 'P0001', 'not_allowed', 'the administration does not change the rating somebody gave');
select throws_ok($$update public.reviews set comment = 'Outro texto' where booking_id = (select id from ids where name = 'job')$$,
                 'P0001', 'not_allowed', 'nor the comment');
select throws_ok($$update public.reviews set published = false, comment = null where booking_id = (select id from ids where name = 'job')$$,
                 'P0001', 'not_allowed', 'not even together with hiding the review');
select lives_ok($$update public.reviews set published = false where booking_id = (select id from ids where name = 'job')$$,
                'the administration hides a review');
select lives_ok($$update public.reviews set published = false where booking_id = (select id from ids where name = 'job')$$,
                'hiding it twice is the same');
select tests.authenticate_as('client_a');
select lives_ok($$update public.reviews set comment = 'Chegou na hora' where booking_id = (select id from ids where name = 'job')$$,
                'the author still corrects a hidden review');
select throws_ok($$update public.reviews set published = true where booking_id = (select id from ids where name = 'job')$$,
                 'P0001', 'not_allowed', 'but does not show it');
select is((select published from public.reviews where booking_id = (select id from ids where name = 'job')), false, 'and it stays hidden');
select tests.authenticate_as('admin');
select lives_ok($$update public.reviews set published = true where booking_id = (select id from ids where name = 'job')$$,
                'the administration shows it again');
select tests.clear_authentication();
select is((select string_agg(l.action, ', ' order by l.id) from log l where l.entity = 'review'), 'review.hidden, review.shown',
          'each decision leaves one line, and a correction of the author leaves none');
select is((select count(*)::int from log l join public.reviews r on r.id::text = l.entity_id
            where r.booking_id = (select id from ids where name = 'job') and l.actor_id = tests.uid('admin')
              and l.data = jsonb_build_object('booking_id', r.booking_id, 'via', 'user')), 2,
          'with who decided, the review and the booking, and none of the words of the review');

-- An occupation without a public rating
select tests.authenticate_as('client_a');
insert into public.reviews (booking_id, rating) values ((select id from ids where name = 'no_rating'), 5);
select tests.authenticate_as('admin');
select lives_ok($$update public.reviews set published = true where booking_id = (select id from ids where name = 'no_rating')$$,
                'asking to show the review of an occupation without a public rating');
select is((select published from public.reviews where booking_id = (select id from ids where name = 'no_rating')), false, 'does not show it');
select tests.clear_authentication();
select is((select count(*)::int from log where entity = 'review'), 2, 'and nothing changed, so there is nothing to record');

-- a job of another occupation, which goes on with a public rating
insert into ids values ('other_job', tests.make_booking('provider_a', 'client_b', 't-domestica', tests.sp_period(tests.at(5, 0, '09:00')), 'completed'));
update public.occupation_policies set rating_ranking = false where occupation_slug = 't-reparo';
select tests.authenticate_as('client_a');
select lives_ok($$update public.reviews set comment = 'Ficou bom' where booking_id = (select id from ids where name = 'job')$$,
                'the author corrects the comment after the rating of the occupation stopped being public');
select tests.clear_authentication();
select is((select l.action from log l where l.entity = 'review' order by l.id desc limit 1), 'review.hidden_by_rule',
          'the review leaves the page by the rule of the catalog, and the line does not call it a decision');
update public.occupation_policies set rating_ranking = true where occupation_slug = 't-reparo';
update public.reviews set published = true where booking_id = (select id from ids where name = 'job');
select is((select row(l.action, l.actor_id, l.data ->> 'via')::text from log l where l.entity = 'review' order by l.id desc limit 1),
          '(review.shown,,service)', 'a change made straight in the database is recorded too, without a person');

-- ================================================================ blocks
create temp table refs (name text primary key, ref uuid not null);
grant all on refs to authenticated;
select tests.authenticate_as('client_a');
insert into public.requests (occupation_slug, neighborhood_id, description)
values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Trocar a torneira da cozinha, que pinga.');
insert into ids select 'request_a', id from public.requests;
select tests.authenticate_as('client_b');
insert into public.requests (occupation_slug, neighborhood_id, description)
values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Instalar uma prateleira na sala.');
insert into ids select 'request_b', id from public.requests;

select tests.authenticate_as('provider_a');
select lives_ok($$select public.block_request_author((select id from ids where name = 'request_a'))$$, 'a professional blocks the author of a request');
insert into refs select 'first', ref from public.my_blocks();
select is((select ref from public.my_blocks()), (select ref from refs where name = 'first'), 'the reference of the block does not change from one reading to the next');
select lives_ok($$select public.unblock_user((select ref from refs where name = 'first'))$$, 'and removes the block');
select is((select count(*)::int from public.my_blocks()), 0, 'the list is empty');
select lives_ok($$select public.unblock_user((select ref from refs where name = 'first'))$$, 'a second click finds nothing to remove');
select lives_ok($$select public.block_request_author((select id from ids where name = 'request_a'))$$, 'the same person is blocked again');
insert into refs select 'block_a', ref from public.my_blocks();
select isnt((select ref from refs where name = 'block_a'), (select ref from refs where name = 'first'),
            'with another reference: it is drawn for the block, it does not come from the two accounts');
select lives_ok($$select public.block_request_author((select id from ids where name = 'request_b'))$$, 'and so is another person');
insert into refs select 'block_b', b.ref from public.my_blocks() b where b.ref <> (select ref from refs where name = 'block_a');
select is((select count(distinct ref)::int from public.my_blocks()), 2, 'each block has its reference');
select throws_ok($$select public.unblock_user('6f1d2c3b-4a59-3e87-9c10-2b3a4c5d6e7f')$$, 'P0001', 'not_found',
                 'a page left open with a reference of the old kind gets an answer the app can explain');
select lives_ok($$select public.unblock_user(gen_random_uuid())$$, 'any other identifier is accepted in silence');
select lives_ok(format('select public.unblock_user(%L)', tests.uid('client_a')), 'also the id of the person who is blocked, so the answer says nothing about it');
select throws_ok($$select public.unblock_user('6f1d2c3b-4a59-4e87-7c10-2b3a4c5d6e7f')$$, 'P0001', 'not_found', 'and one that the server would never draw does not pass');
select is((select count(*)::int from public.my_blocks()), 2, 'and neither of them removes a block');
select tests.authenticate_as('provider_d');
select lives_ok($$select public.unblock_user((select ref from refs where name = 'block_a'))$$, 'somebody else sends the reference');
select tests.authenticate_as('provider_a');
select is((select count(*)::int from public.my_blocks()), 2, 'and the block stays: each person removes only the own blocks');
select lives_ok($$select public.unblock_user((select ref from refs where name = 'block_b'))$$, 'who made the blocks removes one of them');
select is((select array_agg(ref) from public.my_blocks()), (select array[ref] from refs where name = 'block_a'), 'and the other one stays');

select tests.authenticate_as('client_b');
select lives_ok(format('select public.block_provider(%L)', tests.uid('provider_c')), 'a client blocks a professional');
select is((select ref from public.my_blocks()), tests.uid('provider_c'), 'who is still known by the id, which is public');
select lives_ok(format('select public.unblock_user(%L)', tests.uid('provider_c')), 'and unblocks by it');
select is((select count(*)::int from public.my_blocks()), 0, 'the block is gone');

select tests.clear_authentication();
select has_column('public', 'user_blocks', 'ref', 'the reference is kept with the block');
select is((select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) as r(name)
            where has_any_column_privilege(r.name, 'public.user_blocks', 'select, insert, update')), 0, 'in a table no API role reads or writes');
select hasnt_function('private', 'block_ref', 'and no function makes a reference out of the two accounts');

-- ================================================================ a closed account
select tests.authenticate_service();
select lives_ok(format('select public.anonymize_user(%L)', tests.uid('client_a')), 'an account is closed, and the login is still there');
select tests.authenticate_as('client_a');
select throws_ok($$update public.reviews set comment = 'Voltei', rating = 1 where booking_id = (select id from ids where name = 'job')$$,
                 'P0001', 'not_allowed', 'a closed account does not write its review again');
select throws_ok($$insert into public.reviews (booking_id, rating, comment) values ((select id from ids where name = 'job_4'), 5, 'Voltei')$$,
                 'P0001', 'not_allowed', 'and writes no other');
select throws_ok($$update public.profiles set full_name = 'Voltei', phone = '5511900000009', city = 'Osasco' where id = auth.uid()$$,
                 'P0001', 'not_allowed', 'nor fills its profile again');
select tests.clear_authentication();
select is((select row(r.rating, r.comment, r.published)::text from public.reviews r where r.booking_id = (select id from ids where name = 'job')),
          '(5,,t)', 'the rating still counts and the comment stays cleared');
select is((select row(p.full_name, p.phone, p.city)::text from public.profiles p where p.id = tests.uid('client_a')), '(,,)', 'and so does the profile');
-- Two sessions at the same time do not fit in this file, so this keeps the definition itself, without its comments
select ok(regexp_replace(pg_get_functiondef('private.check_review()'::regprocedure), '--[^\n]*', '', 'g') ~ 'from public\.profiles [^;]* for share;',
          'a review and the closure of the account of its author wait for each other');

select tests.authenticate_service();
select lives_ok(format('select public.anonymize_user(%L)', tests.uid('provider_e')), 'a professional closes the account too');
select tests.authenticate_as('provider_e');
select throws_ok($$update public.providers set display_name = 'Voltei', slug = 'voltei', bio = 'Voltei' where id = auth.uid()$$,
                 'P0001', 'not_allowed', 'and does not write the professional page again');
select tests.clear_authentication();
select is((select concat_ws(', ', p.display_name, p.bio, p.status) from public.providers p where p.id = tests.uid('provider_e')),
          'Prestador removido, suspended', 'which stays cleared');
select tests.authenticate_as('provider_d');
select lives_ok($$update public.providers set display_name = 'Davi Silva', bio = 'Reparos' where id = auth.uid()$$, 'an open account edits its own');

select tests.authenticate_as('client_b');
select lives_ok($$update public.profiles set full_name = 'Cliente B Silva', phone = '5511900000008', city = 'Osasco' where id = auth.uid()$$,
                'an open account edits its profile');
select lives_ok($$insert into public.reviews (booking_id, rating, comment) values ((select id from ids where name = 'job_b'), 4, 'Bom')$$,
                'and writes its review');

select tests.authenticate_service();
select lives_ok(format('select public.anonymize_user(%L)', tests.uid('client_a')), 'closing the account again, to remove the login, still works');
select tests.clear_authentication();
select lives_ok($$delete from auth.users where email = 'client_a@test.local'$$, 'and so does removing the login');
select lives_ok($$delete from auth.users where email = 'provider_a@test.local'$$, 'also the one of the professional');
select is((select row(r.client_id, r.provider_id, r.rating)::text from public.reviews r where r.booking_id = (select id from ids where name = 'job')),
          '(,,5)', 'the review stays, without the two people');

-- ================================================================ the catalog
select tests.authenticate_as('admin');
insert into public.areas (slug, name) values ('t-nova', 'Área nova');
update public.areas set sort = 7 where slug = 't-nova';
insert into public.neighborhoods (slug, name, zone) values ('t-bairro-novo', 'Bairro novo', 'sul');
delete from public.neighborhoods where slug = 't-bairro-novo';
insert into public.occupations (slug, area_slug, name) values ('t-novo', 't-nova', 'Serviço novo');
insert into public.occupation_policies (occupation_slug, rating_ranking) values ('t-novo', true);
update public.occupation_policies set rating_ranking = false, notes = 'Revisto' where occupation_slug = 't-novo';
update public.occupation_policies set notes = 'Revisto' where occupation_slug = 't-novo';
update public.neighborhoods set latitude = -23.5, longitude = -46.6 where slug = 't-bairro-1';
delete from public.occupations where slug = 't-novo';
delete from public.areas where slug = 't-nova';
select tests.clear_authentication();
select results_eq(
  $$select l.action, l.entity, l.entity_id from log l where l.entity <> 'review' order by l.action, l.entity$$,
  $$values ('catalog.changed', 'area', 't-nova'), ('catalog.changed', 'neighborhood', 't-bairro-1'), ('catalog.changed', 'occupation_policy', 't-novo'),
           ('catalog.created', 'area', 't-nova'), ('catalog.created', 'neighborhood', 't-bairro-novo'), ('catalog.created', 'occupation', 't-novo'), ('catalog.created', 'occupation_policy', 't-novo'),
           ('catalog.removed', 'area', 't-nova'), ('catalog.removed', 'neighborhood', 't-bairro-novo'), ('catalog.removed', 'occupation', 't-novo'), ('catalog.removed', 'occupation_policy', 't-novo')$$,
  'a change by hand leaves one line for each row, and saving the same values leaves none');
select is((select array_agg(distinct l.actor_id) from log l where l.entity <> 'review'), array[tests.uid('admin')], 'signed by who made it');
select is((select l.data - 'via' from log l where l.action = 'catalog.changed' and l.entity = 'occupation_policy'),
          '{"from": {"rating_ranking": true, "notes": ""}, "to": {"rating_ranking": false, "notes": "Revisto"}}'::jsonb,
          'a change keeps what it was and what it became, only of the columns that changed');
select is((select l.data - 'via' from log l where l.action = 'catalog.changed' and l.entity = 'neighborhood'),
          '{"from": {"latitude": null, "longitude": null}, "to": {"latitude": -23.5, "longitude": -46.6}}'::jsonb, 'also from nothing to something');
select is((select row(l.data #>> '{to,name}', l.data ? 'from')::text from log l where l.action = 'catalog.created' and l.entity = 'area'),
          '("Área nova",f)', 'what is created is kept whole');
select is((select row(l.data #>> '{from,name}', l.data ? 'to')::text from log l where l.action = 'catalog.removed' and l.entity = 'occupation'),
          '("Serviço novo",f)', 'and so is what is removed');

select tests.authenticate_as('admin');
select lives_ok($$update public.occupations set synonyms = (select array_agg('sinônimo número ' || n) from generate_series(1, 400) n) where slug = 't-reparo'$$,
                'a list longer than a line of the log is saved');
select tests.clear_authentication();
select is((select cardinality(synonyms) from public.occupations where slug = 't-reparo'), 400, 'whole');
select is((select row(l.data -> 'shortened', l.data #> '{from,synonyms}', char_length(l.data #>> '{to,synonyms}'),
                      l.data #>> '{to,synonyms}' like '["sinônimo número 1", "sinônimo número 2",%')::text
             from log l where l.entity_id = 't-reparo'),
          '(true,"""[]""",80,t)', 'and the line keeps the beginning of it, and says that it was shortened');

-- Who is not of the administration, the publication of the catalog and the server
create temp table before_others as select count(*)::int as lines from log;
select tests.authenticate_as('client_b');
update public.occupations set name = 'Outro nome' where slug = 't-medico';
select tests.authenticate_service();
update public.areas set sort = 998 where slug = 't-area';
select tests.clear_authentication();
insert into public.areas (slug, name) values ('t-area', 'Área publicada'), ('t-outra', 'Outra área') on conflict (slug) do update set name = excluded.name;
update public.occupation_policies set notes = 'Publicado' where occupation_slug in ('t-reparo', 't-medico');
delete from public.areas where slug = 't-outra';
select is((select row(o.name, a.name, a.sort)::text from public.occupations o, public.areas a where o.slug = 't-medico' and a.slug = 't-area'),
          '("Médico de teste","Área publicada",998)', 'the catalog is written by the administration and by its publication');
select is((select count(*)::int from log), (select lines from before_others), 'and without a person in the session there is no line');

select is((select count(*)::int from pg_proc p
            where p.oid in (to_regprocedure('private.audit_review_publication()'), to_regprocedure('private.audit_catalog_write()'))
              and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                               where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner)), 2,
          'nobody calls the functions that record');

select * from finish();
rollback;
