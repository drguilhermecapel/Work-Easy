-- An approval belongs to the registry number the team saw, and a number the team refused comes back refused. Documents enter
-- through the upload function. A decision against a professional says why. Who reports reads their own report. Texts, prices
-- and services have a largest size. Fictitious data.
begin;
select plan(126);
select tests.setup_fixture();

create temp table ids (name text primary key, id uuid not null);
grant all on ids to anon, authenticated, service_role;

-- What a registration says of one service, read by the test session
create function pg_temp.service(p_person text, p_service text) returns text language sql as $$
  select concat_ws(' ', case when po.approved then 'approved' else 'waiting' end, po.registry_status, po.registry_number, po.registry_uf)
    from public.provider_occupations po where po.provider_id = tests.uid(p_person) and po.occupation_slug = p_service;
$$;

-- A proposal and a direct request that wait for an answer, made as the app makes them
create function pg_temp.open_work(p_name text, p_person text, p_service text, p_at text) returns void language plpgsql as $$
begin
  perform tests.authenticate_as('client_a');
  with r as (insert into public.requests (occupation_slug, neighborhood_id, description)
             values (p_service, tests.neighborhood('t-bairro-2'), 'Pedido de teste: ' || p_name) returning id)
  insert into ids select p_name || ' request', r.id from r;
  perform tests.authenticate_as(p_person);
  with p as (insert into public.proposals (request_id, price_cents)
             values ((select i.id from ids i where i.name = p_name || ' request'), 9000) returning id)
  insert into ids select p_name || ' proposal', p.id from p;
  perform tests.clear_authentication();
  insert into ids values (p_name || ' booking',
                          tests.make_booking(p_person, 'client_a', p_service, tests.sp_period(p_at, 1), 'requested'));
end;
$$;
create function pg_temp.work(p_name text) returns text language sql as $$
  select concat_ws(', ', (select p.status::text from public.proposals p join ids i on i.id = p.id where i.name = p_name || ' proposal'),
                         (select concat_ws(' ', b.status, b.canceled_reason) from public.bookings b join ids i on i.id = b.id
                           where i.name = p_name || ' booking'));
$$;

-- What the database answers: 'done', or the code and the detail of the refusal
create function pg_temp.answer(p_sql text) returns text language plpgsql as $$
declare
  v_detail text;
begin
  execute p_sql;
  return 'done';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return concat_ws(' / ', sqlerrm, nullif(v_detail, ''));
end;
$$;

-- Numbers on file as refused, null while there is no such file
create function pg_temp.refusals(p_person text) returns int language plpgsql as $$
declare
  v_count int;
begin
  execute 'select count(*) from private.registry_refusals r where r.provider_id = $1' into v_count using tests.uid(p_person);
  return v_count;
exception when undefined_table then
  return null;
end;
$$;

-- ================================================================ reports
select tests.authenticate_as('client_a');
insert into public.requests (occupation_slug, neighborhood_id, description)
values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Trocar a torneira da cozinha.');
insert into ids select 'reported', r.id from public.requests r;
select tests.authenticate_as('provider_d');
insert into ids select 'report', public.report_content('request', (select id from ids where name = 'reported'), 'spam', 'Parece propaganda.');
select results_eq($$select id, reporter_id, target_type, target_id, reason, details, status, resolved_at from public.content_reports$$,
                  $$select (select id from ids where name = 'report'), tests.uid('provider_d'), 'request',
                           (select id from ids where name = 'reported'), 'spam', 'Parece propaganda.', 'open', null::timestamptz$$,
                  'who reported reads what they wrote');
select throws_ok($$select target_user_id from public.content_reports$$, '42501', null, 'but not who is behind the content');
select throws_ok($$select * from public.content_reports$$, '42501', null, 'not even with every column asked for at once');

select tests.authenticate_as('admin');
select is((select count(*)::int from public.content_reports where status = 'open'), 1, 'the team goes on counting the open reports');
select results_eq($$select target_user_id, reporter_id from public.admin_list_reports('open')$$,
                  $$select tests.uid('client_a'), tests.uid('provider_d')$$, 'and reads who is behind the content in its own list');
select lives_ok($$select public.admin_resolve_report((select id from ids where name = 'report'), 'dismissed', 'Nota só da equipe')$$,
                'the team closes the report with a note');
select is((select resolution_note from public.admin_list_reports('dismissed')), 'Nota só da equipe', 'which stays in its list');

select tests.authenticate_as('provider_d');
select results_eq($$select status, resolved_at is not null from public.content_reports$$, $$values ('dismissed', true)$$,
                  'who reported sees that it was closed');
select throws_ok($$select resolution_note from public.content_reports$$, '42501', null, 'without the note of the team');
select throws_ok($$select resolved_by from public.content_reports$$, '42501', null, 'or who closed it');
select tests.authenticate_as('client_a');
select is((select count(id)::int from public.content_reports), 0, 'and who was reported still sees nothing');

-- ================================================================ documents
select tests.authenticate_as('provider_d');
select throws_ok($$insert into public.provider_documents (provider_id, step, storage_path)
                   values (auth.uid(), 'documento_selfie', auth.uid() || '/rg.png')$$, '42501', null,
                 'a professional does not write the record of a document');
select tests.clear_authentication();
select is((select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = 'provider_documents'
            and p.cmd in ('INSERT', 'ALL')), 0, 'and no rule of the table would let them');
select ok(not has_table_privilege('authenticated', 'public.provider_documents', 'insert'), 'nor a permission of the role');
select tests.authenticate_service();
select lives_ok($$insert into public.provider_documents (provider_id, step, storage_path)
                  values (tests.uid('provider_d'), 'documento_selfie', tests.uid('provider_d') || '/rg.png')$$, 'the upload function does');
select tests.authenticate_as('provider_d');
select results_eq($$select d.step::text, d.status::text from public.provider_documents d$$, $$values ('documento_selfie', 'submitted')$$,
                  'and the professional reads it there');

-- The purge of the certificates somebody withdrew
select tests.clear_authentication();
insert into public.provider_documents (provider_id, step, storage_path, status, deletion_requested_at) values
  (tests.uid('provider_a'), 'antecedentes', tests.uid('provider_a') || '/alone.pdf', 'submitted', now() - interval '31 days'),
  (tests.uid('provider_a'), 'antecedentes', tests.uid('provider_a') || '/shared.pdf', 'submitted', now() - interval '31 days'),
  (tests.uid('provider_a'), 'documento_selfie', tests.uid('provider_a') || '/shared.pdf', 'accepted', null);
select tests.authenticate_service();
select results_eq($$select split_part(c.storage_path, '/', 2) from public.background_check_purge_candidates() c order by 1$$,
                  $$values ('alone.pdf')$$, 'a file that another document still uses is not purged');
update public.provider_documents set deletion_requested_at = now() - interval '31 days' where storage_path like '%/shared.pdf';
select results_eq($$select split_part(c.storage_path, '/', 2) from public.background_check_purge_candidates() c order by 1$$,
                  $$values ('alone.pdf'), ('shared.pdf'), ('shared.pdf')$$, 'and is, when every document that uses it was withdrawn');

-- ================================================================ the number the team approved
insert into public.provider_documents (provider_id, step, storage_path, status) values
  (tests.uid('provider_b'), 'documento_selfie', tests.uid('provider_b') || '/rg.png', 'accepted'),
  (tests.uid('provider_b'), 'registro_profissional', tests.uid('provider_b') || '/crm.pdf', 'accepted');
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'approved informed 123456 SP', 'the occupation was approved with the number only informed');
select pg_temp.open_work('first', 'provider_b', 't-medico', tests.at(50, 0, '09:00'));
insert into ids values ('agreed', tests.make_booking('provider_b', 'client_a', 't-medico', tests.sp_period(tests.at(50, 1, '09:00'), 1), 'accepted'));

select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_number = ' 123456 ', registry_uf = 'SP' where provider_id = auth.uid();
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'approved informed 123456 SP', 'saving the same number keeps the approval');
select is(pg_temp.work('first'), 'sent, requested', 'and what waits for an answer');

select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_number = '654321' where provider_id = auth.uid();
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'waiting informed 654321 SP', 'another number waits for another approval');
select is(pg_temp.work('first'), 'withdrawn, canceled provider_not_approved', 'and what was open under the old one ends');
select is((select b.status::text from public.bookings b join ids i on i.id = b.id where i.name = 'agreed'), 'accepted',
          'what was already agreed stays');

select tests.authenticate_as('admin');
select lives_ok($$select public.admin_set_registry_status(tests.uid('provider_b'), 't-medico', 'confirmed')$$,
                'the team confirms the new number, and needs no words for it');
select lives_ok($$select public.admin_set_occupation_approval(tests.uid('provider_b'), 't-medico', true)$$, 'and approves the occupation again');
select pg_temp.open_work('second', 'provider_b', 't-medico', tests.at(51, 0, '09:00'));
select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_uf = 'RJ' where provider_id = auth.uid();
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'waiting informed 654321 RJ', 'the state is part of a confirmed registry');
select is(pg_temp.work('second'), 'withdrawn, canceled provider_not_approved', 'and what was open under it ends too');
update public.provider_occupations set approved = true where provider_id = tests.uid('provider_b');
select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_uf = 'SP' where provider_id = auth.uid();
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'waiting informed 654321 SP', 'the same when the approval was given with the registry only informed');
update public.provider_occupations set registry_uf = 'RJ' where provider_id = tests.uid('provider_b');

-- ================================================================ the number the team refused
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_set_registry_status(tests.uid('provider_b'), 't-medico', 'rejected', 'Não consta no conselho')$$,
                'the team refuses the number');
select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_number = '777777' where provider_id = auth.uid();
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'waiting informed 777777 RJ', 'another number goes to the team');
select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_number = '654.321 ' where provider_id = auth.uid();
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'waiting rejected 654.321 RJ', 'the refused one comes back refused, however it is written');
select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_uf = 'SP' where provider_id = auth.uid();
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'waiting informed 654.321 SP', 'the same number of another state is another registry');
create function pg_temp.informs(p_number text, p_uf text) returns text language plpgsql as $$
begin
  perform tests.authenticate_as('provider_b');
  update public.provider_occupations set registry_number = p_number, registry_uf = p_uf where provider_id = auth.uid();
  perform tests.clear_authentication();
  return pg_temp.service('provider_b', 't-medico');
end $$;
select is(pg_temp.informs(n, uf), concat_ws(' ', 'waiting', s, n, uf), format('%s %s: %s', n, coalesce(uf, 'without a state'), s))
  from (values (1, 'CRM 654321', 'RJ', 'rejected'), (2, 'CRM/RJ 0654321', 'RJ', 'rejected'), (3, '６５４３２１', 'RJ', 'rejected'), (4, '654321', null, 'rejected'),
               (5, '654321-RJ', 'RJ', 'rejected'), (6, '1654321', 'RJ', 'informed'), (7, '654321-T', 'RJ', 'informed'), (8, '654321', 'SP', 'informed'),
               (9, '654321-TE', 'RJ', 'informed')) v(i, n, uf, s) order by i;
insert into private.registry_refusals (provider_id, occupation_slug, registry_key) values (tests.uid('provider_d'), 't-medico', private.registry_key('654321', null));
select ok(private.registry_refused(tests.uid('provider_d'), 't-medico', '654321', 'RJ'), 'a number refused without a state is refused with one');
select ok(not private.registry_refused(tests.uid('provider_d'), 't-medico', '777777', 'RJ'), 'and another number is not');

select tests.authenticate_as('provider_b');
select lives_ok($$select public.save_my_occupations('t-reparo')$$, 'the professional takes the service off the profile');
select lives_ok($$select public.save_my_occupations('t-medico', '{t-reparo}', '{"t-medico": {"number": "654321", "uf": "rj"}}')$$,
                'and chooses it again');
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'waiting rejected 654321 RJ', 'the number is still the one the team refused');
select tests.authenticate_as('provider_c');
select lives_ok($$select public.save_my_occupations('t-reparo', '{t-medico}', '{"t-medico": {"number": "654321", "uf": "RJ"}}')$$,
                'somebody else informs the same number');
select tests.clear_authentication();
select is(pg_temp.service('provider_c', 't-medico'), 'waiting informed 654321 RJ', 'the refusal was not about them');

-- Two refused numbers: a decision is about the one on the registration
select tests.authenticate_as('admin');
select is(pg_temp.answer($$select public.admin_set_registry_status(tests.uid('provider_b'), 't-medico', 'rejected', 'Continua sem constar')$$), 'done',
          'the team can refuse again a number that came back refused');
select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_number = '888888' where provider_id = auth.uid();
select tests.authenticate_as('admin');
select public.admin_set_registry_status(tests.uid('provider_b'), 't-medico', s, 'Consulta ao conselho') from unnest(array['rejected', 'confirmed']::public.registry_status[]) s;
select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_number = '654321' where provider_id = auth.uid();
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'waiting rejected 654321 RJ', 'the confirmation of another number does not bring this one back');

-- The last decision about a number is the one that counts
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_set_registry_status(tests.uid('provider_b'), 't-medico', 'confirmed', 'Consta no conselho')$$,
                'the team looks again and confirms the number');
select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_number = '777777' where provider_id = auth.uid();
update public.provider_occupations set registry_number = '654321' where provider_id = auth.uid();
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'waiting informed 654321 RJ', 'it is not a refused number any more');
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_set_registry_status(tests.uid('provider_b'), 't-medico', 'rejected', 'Situação irregular')$$, 'the team refuses it once more');
select lives_ok($$select public.admin_set_registry_status(tests.uid('provider_b'), 't-medico', 'informed', 'Recusado por engano')$$, 'and takes the refusal back');
select tests.authenticate_as('provider_b');
update public.provider_occupations set registry_number = '777777' where provider_id = auth.uid();
update public.provider_occupations set registry_number = '654321' where provider_id = auth.uid();
select tests.clear_authentication();
select is(pg_temp.service('provider_b', 't-medico'), 'waiting informed 654321 RJ', 'a refusal taken back leaves nothing behind');
create function pg_temp.refused_then_confirmed(p_refused text, p_confirmed text) returns text language plpgsql as $$
begin
  perform pg_temp.informs('654321', p_refused);
  perform tests.authenticate_as('admin');
  perform public.admin_set_registry_status(tests.uid('provider_b'), 't-medico', 'rejected', 'Não consta no conselho');
  perform pg_temp.informs('654321', p_confirmed);
  perform tests.authenticate_as('admin');
  perform public.admin_set_registry_status(tests.uid('provider_b'), 't-medico', 'confirmed', 'Consta no conselho');
  perform pg_temp.informs('777777', p_confirmed);
  return pg_temp.informs('654321', p_refused);
end $$;
select is(pg_temp.refused_then_confirmed(r, c), concat_ws(' ', 'waiting', s, '654321', r), w)
  from (values (1, 'RJ', null, 'informed', 'refused with the state and confirmed without it, it is not a refused number any more'),
               (2, null, 'RJ', 'informed', 'nor when it was refused without the state and confirmed with it'),
               (3, 'RJ', 'SP', 'rejected', 'the confirmation of the same number of another state changes nothing')) v(i, r, c, s, w) order by i;

-- A new name for a service in the catalog is not a new number
insert into public.occupations (slug, area_slug, name, synonyms)
select 't-oficio-' || n, 't-area', 'Ofício de teste ' || n, '{}' from generate_series(1, 12) n;
insert into public.occupation_policies (occupation_slug, regulated, verification, billing, rating_ranking, labor_lock, price_units, locations, confidence)
select 't-oficio-' || n, false, '{documento_selfie}', 'so_assinatura', false, false, '{hora}', '{domicilio}', 'conferido' from generate_series(1, 12) n;
insert into public.provider_occupations (provider_id, occupation_slug, approved) values (tests.uid('provider_e'), 't-oficio-12', true);
update public.occupations set slug = 't-oficio-doze' where slug = 't-oficio-12';
select is(pg_temp.service('provider_e', 't-oficio-doze'), 'approved not_required', 'a service renamed in the catalog keeps its approvals');
-- The same for a service that asks for a registry, with the number confirmed and a direct request waiting for an answer
insert into public.provider_occupations (provider_id, occupation_slug, registry_number, registry_uf, approved)
values (tests.uid('provider_d'), 't-medico', '222222', 'SP', true);
select tests.authenticate_as('admin');
select public.admin_set_registry_status(tests.uid('provider_d'), 't-medico', 'confirmed');
select tests.clear_authentication();
insert into ids values ('waiting', tests.make_booking('provider_d', 'client_a', 't-medico', tests.sp_period(tests.at(52, 0, '09:00'), 1), 'requested'));
update public.occupations set slug = 't-medicina' where slug = 't-medico';
select is(pg_temp.service('provider_d', 't-medicina') || ', ' || (select status from public.bookings where id = (select id from ids where name = 'waiting')),
          'approved confirmed 222222 SP, requested', 'with the number that was confirmed and the request that is waiting, when the service asks for a registry');
update public.occupations set slug = 't-medico' where slug = 't-medicina';
delete from public.provider_occupations where provider_id = tests.uid('provider_d') and occupation_slug = 't-medico';

-- Who reads the refused numbers, and until when
select is((select count(*)::int from pg_class c, unnest(array['anon', 'authenticated', 'service_role']) as r(name)
            where c.oid = to_regclass('private.registry_refusals') and c.relrowsecurity
              and not has_table_privilege(r.name, c.oid, 'select, insert, update, delete, truncate')), 3, 'no role of the app reads or writes the refused numbers');
select ok(not has_function_privilege('anon', to_regprocedure('private.registry_refused(uuid,text,text,text)'), 'execute'), 'nor does a visitor ask about them');
select is((select array_agg(r.name order by r.name) from unnest(array['anon', 'authenticated', 'service_role']) as r(name)
            where has_function_privilege(r.name, to_regprocedure('private.registry_refused(uuid,text,text,text)'), 'execute')),
          array['authenticated', 'service_role'], 'who writes a registration can, because the rule runs as who writes');
select is(private.registry_key('Crm 65.43-21 f', ' rj '), '654321F|RJ', 'a number is compared without spaces, dots or letter case, and with its state');
select is(array[private.registry_key('12345-SP', 'SP'), private.registry_key('12345-TO', 'SP'), private.registry_key('12345-TO', 'TO'),
                private.registry_key('12345-RJ', 'SP')],
          array['12345|SP', '12345TO|SP', '12345TO|TO', '12345RJ|SP'], 'only its own state after it is not part of it, except "TO", the category of the occupational therapist');
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_set_registry_status(tests.uid(p), 't-medico', 'rejected', 'Não consta no conselho')
                    from unnest(array['provider_b', 'provider_c']) p$$, 'two professionals have a number refused');
select tests.authenticate_service();
select lives_ok($$select public.anonymize_user(tests.uid('provider_b'))$$, 'one of them erases the account');
select tests.clear_authentication();
select is(pg_temp.refusals('provider_b'), 0, 'the refused number goes with the account');
select is(pg_temp.refusals('provider_c'), 1, 'and the one of the other professional stays');
delete from public.provider_occupations where provider_id = tests.uid('provider_c') and occupation_slug = 't-medico';
insert into public.provider_occupations (provider_id, occupation_slug, registry_number, registry_uf, approved) values (tests.uid('provider_c'), 't-medico', '654321', 'RJ', true);
select is(pg_temp.service('provider_c', 't-medico'), 'waiting rejected 654321 RJ', 'a refused number is not written as approved, whoever writes it');
update public.occupation_policies set regulated = true, verification = '{documento_selfie,registro_profissional}' where occupation_slug = 't-cuidado';
insert into public.provider_occupations (provider_id, occupation_slug, registry_number, registry_uf) values (tests.uid('provider_c'), 't-cuidado', '654321', 'RJ');
select is(pg_temp.service('provider_c', 't-cuidado'), 'waiting informed 654321 RJ', 'the refusal is for one service, and not for another');

-- ================================================================ the reason of a decision
select tests.authenticate_as('admin');
select is(pg_temp.answer(format($$select public.admin_set_provider_status(tests.uid('provider_c'), %L, %L)$$, s.status, s.reason)),
          'not_allowed / reason required', 'a registration does not go to ' || s.status || ' without a reason')
  from (values ('suspended', null), ('pending_review', '   '), ('draft', '')) as s(status, reason);
select is((select p.status::text from public.providers p where p.id = tests.uid('provider_c')), 'approved', 'nothing changed');
select is(pg_temp.answer($$select public.admin_set_provider_status(tests.uid('provider_c'), 'suspended', 'Documento vencido')$$), 'done', 'with a reason it is suspended');
select is(pg_temp.answer($$select public.admin_set_provider_status(tests.uid('provider_c'), 'approved')$$), 'done', 'and the way back needs none');
select is(pg_temp.answer($$select public.admin_set_occupation_approval(tests.uid('provider_d'), 't-reparo', false)$$), 'not_allowed / reason required',
          'an occupation does not lose its approval without a reason');
select is(pg_temp.answer($$select public.admin_set_occupation_approval(tests.uid('provider_d'), 't-reparo', false, '   ')$$), 'not_allowed / reason required', 'nor with an empty one');
select is(pg_temp.answer($$select public.admin_set_occupation_approval(tests.uid('provider_d'), 't-reparo', false, 'Não faz mais este serviço')$$), 'done', 'with one it does');
select is(pg_temp.answer(format($$select public.admin_set_registry_status(tests.uid('provider_c'), 't-medico', %L, ' ')$$, s.status)),
          'not_allowed / reason required', 'a registry does not go to ' || s.status || ' without a reason')
  from (values ('rejected'), ('informed')) as s(status);
select ok(exists (select 1 from public.audit_log a
                   where a.action = 'registry.status' and a.entity_id = tests.uid('provider_c') || ':t-medico'
                     and a.data @> '{"from": "informed", "to": "rejected", "reason": "Não consta no conselho",
                                     "registry_end": "321", "registry_uf": "RJ"}'),
          'the history of a registry tells which number was decided');
select ok(not exists (select 1 from public.audit_log a where a.action = 'registry.status' and a.data::text ~ '654321|123456|777777'),
          'without keeping the number, because audit_log is never erased');
-- Many councils end the number with letters, the same ones for everybody
select tests.clear_authentication();
update public.provider_occupations set registry_number = '908172-ENF', registry_uf = 'SP' where provider_id = tests.uid('provider_c') and occupation_slug = 't-medico';
select tests.authenticate_as('admin');
select is(pg_temp.answer($$select public.admin_set_registry_status(tests.uid('provider_c'), 't-medico', 'rejected', 'Número de outra pessoa')$$), 'done',
          'a number that ends with letters is refused');
select is((select a.data ->> 'registry_end' from public.audit_log a
            where a.action = 'registry.status' and a.data ->> 'reason' = 'Número de outra pessoa'), '172', 'and the history keeps its last digits');

-- ================================================================ sizes
select tests.authenticate_as('provider_d');
select throws_ok($$update public.providers set avatar_path = repeat('a', 301) where id = auth.uid()$$, 'P0001', 'invalid_input', 'the address of a photo has at most 300 characters');
select lives_ok($$update public.providers set avatar_path = repeat('a', 300) where id = auth.uid()$$, 'and may have 300');
select throws_ok($$update public.profiles set city = repeat('b', 121) where id = auth.uid()$$, 'P0001', 'invalid_input', 'the name of a city has at most 120');
select lives_ok($$update public.profiles set city = repeat('b', 120) where id = auth.uid()$$, 'and may have 120');
select tests.clear_authentication();
select throws_ok($$insert into public.providers (id, display_name, slug, avatar_path) values (tests.uid('client_a'), 'Nome de teste', 't-nome', repeat('a', 301))$$,
                 'P0001', 'invalid_input', 'the same in a registration that is new');
select throws_ok($$insert into public.profiles (id, city) values (gen_random_uuid(), repeat('b', 121))$$, 'P0001', 'invalid_input', 'and in a new account');
-- Longer ones written before this rule
select tests.clear_authentication();
alter table public.providers disable trigger providers_10_avatar_path;
alter table public.profiles disable trigger profiles_10_city;
update public.providers set avatar_path = repeat('a', 400) where id = tests.uid('provider_c');
update public.profiles set city = repeat('b', 400) where id = tests.uid('client_b');
alter table public.providers enable trigger providers_10_avatar_path;
alter table public.profiles enable trigger profiles_10_city;
select tests.authenticate_as('admin');
select is(pg_temp.answer($$select public.admin_set_provider_status(tests.uid('provider_c'), 'suspended', 'Foto imprópria')$$), 'done', 'a longer one of before does not stop a suspension');
select tests.authenticate_service();
select lives_ok($$select public.anonymize_user(tests.uid('client_b'))$$, 'nor the closing of an account');
-- The screen of the account sends the name, the phone and the city together
select tests.clear_authentication();
alter table public.profiles disable trigger profiles_10_city;
update public.profiles set city = repeat('c', 400) where id = tests.uid('client_a');
alter table public.profiles enable trigger profiles_10_city;
select tests.authenticate_as('client_a');
select lives_ok($$update public.profiles set full_name = 'Nome Novo', city = repeat('c', 400) where id = auth.uid()$$, 'nor a new name sent with the same city');
select is((select p.full_name || ' ' || char_length(p.city) from public.profiles p where p.id = auth.uid()), 'Nome Novo 400', 'the name is saved and the city is as it was');
select throws_ok($$update public.profiles set city = repeat('d', 121) where id = auth.uid()$$, 'P0001', 'invalid_input', 'another long city is refused');
select lives_ok($$update public.profiles set city = 'Santos' where id = auth.uid()$$, 'and a short one takes its place');

-- ================================================================ how many prices and services
select tests.authenticate_as('provider_a');
select lives_ok($$insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit)
                  select auth.uid(), 't-reparo', 'Preço ' || n, 1000, 'hora' from generate_series(1, 200) n$$, 'two hundred prices fit in one profile');
select throws_ok($$insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit)
                   values (auth.uid(), 't-reparo', 'Mais um', 1000, 'hora')$$, 'P0001', 'invalid_input', 'one more does not');
select lives_ok($$with gone as (delete from public.services where provider_id = auth.uid() and title = 'Preço 1' returning id)
                  update public.services set price_min_cents = 2000 where title = 'Preço 2'$$, 'a full list is still changed');
select lives_ok($$insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit)
                  values (auth.uid(), 't-reparo', 'No lugar do outro', 1000, 'hora')$$, 'and a price that left makes room for another');
select tests.authenticate_as('provider_e');
select lives_ok($$insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit)
                  values (auth.uid(), 't-reparo', 'Conserto', 1000, 'hora')$$, 'and the prices of one profile take no room in another');
select tests.authenticate_as('provider_a');

select lives_ok($$insert into public.provider_occupations (provider_id, occupation_slug) select auth.uid(), 't-oficio-' || n from generate_series(1, 8) n;
                  set constraints all immediate$$, 'ten services fit in one profile');
set constraints all deferred;
insert into public.provider_occupations (provider_id, occupation_slug) values (auth.uid(), 't-oficio-9');
select throws_ok('set constraints all immediate', 'P0001', 'too_many_services', 'the eleventh does not');
delete from public.provider_occupations where provider_id = auth.uid() and occupation_slug = 't-oficio-9';
select lives_ok($$select public.save_my_occupations('t-domestica', '{t-reparo,t-oficio-1,t-oficio-2,t-oficio-3,t-oficio-4,t-oficio-5,t-oficio-6,t-oficio-10,t-oficio-11}');
                  set constraints all immediate$$, 'two services give their place to two others in one save');
set constraints all deferred;
select is((select count(*)::int from public.provider_occupations po where po.provider_id = auth.uid()), 10, 'and the profile goes on with ten');
select tests.authenticate_service();
select lives_ok($$insert into public.provider_occupations (provider_id, occupation_slug) values (tests.uid('provider_a'), 't-oficio-9');
                  set constraints all immediate$$, 'the limit is for what people write for themselves');
set constraints all deferred;
select tests.authenticate_as('admin');
update public.occupations set is_active = false, merged_into = 't-oficio-7' where slug = 't-oficio-9';
select lives_ok('set constraints public.occupations_merged immediate; set constraints all immediate',
                'a service merged in the catalog does not stop at a full profile');
select tests.clear_authentication();
select is(pg_temp.service('provider_a', 't-oficio-7'), 'waiting not_required', 'and the main service is there');
set constraints all deferred;
select lives_ok($$insert into public.provider_occupations (provider_id, occupation_slug) values (tests.uid('provider_b'), 't-oficio-8');
                  alter table public.provider_occupations alter column registry_number set statistics 100$$,
                'a migration can write services and alter their table in one transaction');

-- The refused numbers follow the name of the service, and do not hold the login of who had one
select lives_ok($$update public.occupations set slug = 't-medico-novo' where slug = 't-medico'$$, 'a service with a refused number can have another name');
select is((select string_agg(distinct r.occupation_slug, ' ') from private.registry_refusals r where r.provider_id = tests.uid('provider_c')), 't-medico-novo', 'which the refused numbers follow');
select lives_ok($$delete from auth.users where id = tests.uid('provider_c')$$, 'a login with a refused number can be removed');
select is((select confdeltype::text || confupdtype::text from pg_constraint where conrelid = 'private.registry_refusals'::regclass and confrelid = 'public.occupations'::regclass), 'cc',
          'and so can a service');
-- Two sessions at the same time do not fit in this file, so this keeps the definitions themselves, without their comments
select ok(regexp_replace(pg_get_functiondef(v.f::regprocedure), '--[^\n]*', '', 'g') ~ v.lock, 'one at a time: ' || v.f)
  from (values ('public.admin_set_registry_status(uuid,text,public.registry_status,text)',
                'require_admin\(\);\s*perform private\.lock_registration\(p_provider\);[^;]*from public\.providers [^;]* for key share;[^;]*for update;'),
               ('public.admin_set_provider_status(uuid,public.provider_status,text)', 'require_admin\(\);\s*perform private\.lock_registration\(p_provider\);[^;]*for update;'),
               ('public.admin_set_occupation_approval(uuid,text,boolean,text)', 'require_admin\(\);\s*perform private\.lock_registration\(p_provider\);[^;]*for update;'),
               ('public.admin_review_document(uuid,boolean,text)',
                'require_admin\(\);\s*perform private\.lock_registration\(d\.provider_id\) from public\.provider_documents d where d\.id = p_document;'),
               ('private.refresh_review_date()', 'and p\.status = ''pending_review''\s+for no key update;'),
               ('private.limit_provider_services()', 'pg_advisory_xact_lock\([^;]*from new_services [^;]*order by [^;]*;\s*if exists'),
               ('private.limit_provider_occupations()', 'pg_advisory_xact_lock\([^;]*new\.provider_id[^;]*;\s*if \(select count')) as v(f, lock);
create function pg_temp.held(p_who text) returns int language sql as $$
  select count(*)::int from pg_locks l where l.pid = pg_backend_pid() and l.locktype = 'advisory' and l.granted
     and ((l.classid::bigint << 32) | l.objid::bigint) = hashtextextended('save_my_occupations:' || tests.uid(p_who)::text, 0) $$;
select is(pg_temp.held('client_a'), 0, 'nobody decides about who has no registration');
select private.lock_registration(tests.uid('client_a'));
select is(pg_temp.held('client_a'), 1, 'a decision of the team and the list of services of the person wait for the same lock');
select has_index('public', 'services', 'services_provider_all_idx', array['provider_id'], 'the prices of one professional are counted without reading the others');

select * from finish();
rollback;
