-- The server asks for the terms, the privacy policy and the age before the review; the scheduler's history is cleaned (DD239).
begin;
select plan(9);
select tests.setup_fixture();

-- Registrations from before the rule on the registration itself (DD248) have no answers
alter table public.providers disable trigger providers_05_consents;
select tests.authenticate_as('client_b');
select lives_ok($$select public.become_provider('Faxina B', 't-faxina-b', 't-domestica')$$, 'client B becomes a provider');
select tests.clear_authentication();
alter table public.providers enable trigger providers_05_consents;
insert into public.provider_documents (provider_id, step, storage_path)
select tests.uid('client_b'), s.step, tests.uid('client_b') || '/' || s.step || '.pdf'
  from (select unnest(p.verification) as step from public.occupation_policies p where p.occupation_slug = 't-domestica') s;
insert into storage.objects (bucket_id, name)
select 'provider-documents', d.storage_path from public.provider_documents d where d.provider_id = tests.uid('client_b');

select tests.authenticate_as('client_b');
select throws_ok($$select public.submit_provider_for_review()$$, 'P0001', 'terms_required', 'nothing accepted: it is not sent');
insert into public.consents (purpose, version, granted) values ('terms', 't', true), ('privacy', 't', true);
select throws_ok($$select public.submit_provider_for_review()$$, 'P0001', 'terms_required', 'without the age it is not sent');
insert into public.consents (purpose, version, granted) values ('age_declaration', 't', true);
select tests.clear_authentication();

insert into public.consents (user_id, purpose, version, granted, at)
values (tests.uid('client_b'), 'privacy', 't', false, now() + interval '1 minute');
select tests.authenticate_as('client_b');
select throws_ok($$select public.submit_provider_for_review()$$, 'P0001', 'terms_required', 'the last answer is the one that counts');
select tests.clear_authentication();
insert into public.consents (user_id, purpose, version, granted, at)
values (tests.uid('client_b'), 'privacy', 't', true, now() + interval '2 minutes');
select tests.authenticate_as('client_b');
select is(public.submit_provider_for_review()::text, 'pending_review', 'everything accepted: it is sent');
select throws_ok($$select private.required_consents_given(auth.uid())$$, '42501', null, 'the check is not for the browser');
select tests.clear_authentication();

select is((select count(*)::int from cron.job where jobname = 'workeasy-offer-expiry-history'), 0, 'the job of one history is gone');
insert into cron.job_run_details (jobid, runid, username, status, start_time, end_time)
select (select jobid from cron.job where jobname = 'workeasy-cron-history'), 900000000 + v.n, current_user, v.status, now() - v.age, now() - v.age
  from (values (1, 'succeeded', interval '4 days'), (2, 'succeeded', interval '2 days'),
               (3, 'failed', interval '4 days'), (4, 'failed', interval '31 days')) v(n, status, age);
select lives_ok((select command from cron.job where jobname = 'workeasy-cron-history'), 'the cleaning runs');
select is((select array_agg(runid - 900000000 order by runid)::int[] from cron.job_run_details where runid > 900000000),
          '{2,3}'::int[], 'old lines go, and a failure stays 30 days');

select * from finish();
rollback;
