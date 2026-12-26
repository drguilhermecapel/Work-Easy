-- Plan QT-06: the review queue by expected date, its counters and who reads them. Only fictitious data.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);
select tests.setup_fixture();
select tests.accept_terms('client_b');

update public.platform_settings set value = 'true' where key = 'progressive_verification_enabled';
update public.occupation_policies set verification = '{documento_selfie,antecedentes}' where occupation_slug = 't-domestica';
create function pg_temp.put(p_step public.verification_step, p_part text) returns void language sql as $$
  with file as (insert into storage.objects (bucket_id, name)
    values ('provider-documents', tests.uid('client_b') || '/' || p_step || coalesce('-' || p_part, '') || '-' || gen_random_uuid()) returning name)
  insert into public.provider_documents (provider_id, step, part, storage_path)
  select tests.uid('client_b'), p_step, p_part, name from file
$$;
create function pg_temp.review(p_step public.verification_step, p_part text, p_accept boolean) returns void language sql as $$
  select public.admin_review_document((select id from public.provider_documents
    where provider_id = tests.uid('client_b') and step = p_step and part is not distinct from p_part and status = 'submitted'),
    p_accept, 'Foto ilegível')
$$;
create function pg_temp.situation() returns text language sql as $$
  select situation from public.admin_provider_queue_v2 where provider_id = tests.uid('client_b')
$$;

-- ---------------------------------------------------------------- who reads
select tests.authenticate_anon();
select throws_ok($$select 1 from public.admin_provider_queue_v2$$, '42501', null, 'a visitor does not read the queue');
select throws_ok($$select public.admin_review_counts()$$, '42501', null, 'nor the counters');
select tests.clear_authentication();
select tests.authenticate_as('client_b');
select lives_ok($$select public.become_provider('Faxina B', 't-faxina-b', 't-domestica')$$, 'client B starts a registration');
select tests.clear_authentication();
select pg_temp.put('documento_selfie', 'documento');
select pg_temp.put('documento_selfie', 'selfie');
select tests.authenticate_as('admin');
select is(pg_temp.situation(), null, 'a draft is not in the queue');
select tests.authenticate_as('client_b');
select is(public.submit_provider_for_review()::text, 'pending_review', 'the registration is sent');
select is((select count(*)::int from public.admin_provider_queue_v2), 0, 'the person in review reads no row');
select is(private.provider_review_facts(auth.uid()), null, 'nor the facts behind it');
select throws_ok($$select public.admin_review_counts()$$, 'P0001', 'not_allowed', 'nor the counters');

-- ---------------------------------------------------------------- situations while in review
select tests.authenticate_as('admin');
select is(pg_temp.situation(), 'review', 'with days left, the team has something to do');
select is((select missing_steps from public.admin_provider_queue_v2 where provider_id = tests.uid('client_b')),
          '{"t-domestica": ["documento_selfie", "antecedentes"]}'::jsonb, 'it says what each occupation misses');
select is((select review_due_at from public.admin_provider_queue_v2 where provider_id = tests.uid('client_b')),
          (select review_due_at from public.providers where id = tests.uid('client_b')), 'with the date the person sees');
select tests.clear_authentication();
update public.providers set review_due_at = private.sp_date(now()) where id = tests.uid('client_b');
select tests.authenticate_as('admin');
select is(pg_temp.situation(), 'today', 'on the day itself it is due today');
select is((public.admin_review_counts() ->> 'late')::int, 0, 'and it is not late');
select tests.clear_authentication();
update public.providers set review_due_at = private.sp_date(now()) - 1 where id = tests.uid('client_b');
select tests.authenticate_as('admin');
select is(pg_temp.situation(), 'late', 'the day after it is late');
select is((select provider_id from public.admin_provider_queue_v2 limit 1), tests.uid('client_b'), 'and comes first');
select is((public.admin_review_counts() ->> 'late')::int, 1, 'the menu counts it as late');
select is((public.admin_review_counts() ->> 'documents')::int,
          (select sum(documents_submitted)::int from public.admin_provider_queue_v2), 'and the documents to check');

-- ---------------------------------------------------------------- returned to the person
select pg_temp.review('documento_selfie', 'documento', false);
select is(pg_temp.situation(), 'review', 'one refused and one still to check: it is the turn of the team');
select pg_temp.review('documento_selfie', 'selfie', true);
select is(pg_temp.situation(), 'waiting', 'refused and not sent again: it waits for the person');
select is((select priority from public.admin_provider_queue_v2 where provider_id = tests.uid('client_b')), 4, 'and goes to the end');
create temp table before as select public.admin_review_counts() as v, public.admin_today() -> 'counts' as today;
select is((select (today ->> 'providers_to_review')::int from before),
          (select count(*)::int from public.admin_provider_queue_v2 where status = 'pending_review' and situation <> 'waiting'),
          'the "Hoje" screen does not count it either');
select tests.clear_authentication();
select pg_temp.put('documento_selfie', 'documento');
select tests.authenticate_as('admin');
select is(pg_temp.situation(), 'review', 'sent again, it is back with a new date');
select is((public.admin_review_counts() ->> 'to_review')::int, (select (v ->> 'to_review')::int + 1 from before), 'and back in the counter');

-- ---------------------------------------------------------------- approved, with an occupation to release
select pg_temp.review('documento_selfie', 'documento', true);
select is(public.admin_set_provider_status(tests.uid('client_b'), 'approved', 'Documento e selfie conferidos.')::text, 'approved', 'the registration is approved');
select is((select situation || coalesce(review_due_at::text, '/no date') from public.admin_provider_queue_v2
            where provider_id = tests.uid('client_b')), 'waiting/no date', 'the certificate was not sent: it waits, without a date');
select tests.clear_authentication();
select pg_temp.put('antecedentes', null);
select tests.authenticate_as('admin');
select is(pg_temp.situation(), 'review', 'the certificate arrived: something to check');
select pg_temp.review('antecedentes', null, true);
select is(pg_temp.situation(), 'review', 'everything accepted: ready to release');
select public.admin_set_occupation_approval(tests.uid('client_b'), 't-domestica', true, 'Documentos conferidos.');
select is(pg_temp.situation(), null, 'released, it leaves the queue');

-- ---------------------------------------------------------------- taken back on purpose
select public.admin_set_occupation_approval(tests.uid('client_b'), 't-domestica', false, 'Reclamação grave em apuração.');
select is(pg_temp.situation(), 'waiting', 'an approval taken back by the team is not work left to do');
select ok((select withdrawn from public.admin_provider_queue_v2 where provider_id = tests.uid('client_b')), 'and the queue says so');
select public.admin_set_occupation_approval(tests.uid('client_b'), 't-domestica', true, 'Reclamação resolvida.');
select is(pg_temp.situation(), null, 'released again, it leaves the queue');

-- ---------------------------------------------------------------- one occupation complete, another returned, still in review
select tests.clear_authentication();
update public.occupation_policies set verification = '{documento_selfie,cnh}' where occupation_slug = 't-reparo';
insert into public.provider_occupations (provider_id, occupation_slug) values (tests.uid('client_b'), 't-reparo');
update public.provider_occupations set approved = false where provider_id = tests.uid('client_b');
select pg_temp.put('cnh', null);
update public.providers set status = 'pending_review' where id = tests.uid('client_b');
select tests.authenticate_as('admin');
select pg_temp.review('cnh', null, false);
select is((select review_due_at from public.admin_provider_queue_v2 where provider_id = tests.uid('client_b')), null, 'a refused document takes the date away');
select is(pg_temp.situation(), 'review', 'but the complete occupation can already be approved: it is the turn of the team');
select tests.clear_authentication();

select * from finish();
rollback;
