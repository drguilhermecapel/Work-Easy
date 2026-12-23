begin;
select plan(12);
-- DD222: one attempt at a time to create the charge of a booking or a quote.
select tests.setup_fixture();

select is((select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('claim_charge', 'release_charge')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')
        or not has_function_privilege('service_role', p.oid, 'execute'))), null, 'only the server claims and gives back');
select ok(not has_table_privilege('service_role', 'private.charge_claims', 'select')
    and not has_table_privilege('authenticated', 'private.charge_claims', 'select')
    and (select relrowsecurity from pg_class where oid = 'private.charge_claims'::regclass), 'nobody reads the table');

select tests.authenticate_service();
create temporary table held as
  select public.claim_charge('booking:00000000-0000-4000-8000-000000000001') as token;
select ok((select token from held) is not null, 'the first attempt holds the reference');
select is(public.claim_charge('booking:00000000-0000-4000-8000-000000000001'), null, 'a second one does not');
select ok(public.claim_charge('quote:00000000-0000-4000-8000-000000000001') is not null, 'another reference is free');
select throws_ok($$select public.claim_charge('user:1')$$, '23514', null, 'only a booking or a quote');

select lives_ok($$select public.release_charge('booking:00000000-0000-4000-8000-000000000001', gen_random_uuid())$$, 'a stranger token is accepted');
select is(public.claim_charge('booking:00000000-0000-4000-8000-000000000001'), null, 'and gives nothing back');

reset role;
update private.charge_claims set claimed_at = clock_timestamp() - interval '2 minutes 50 seconds' where reference like 'booking:%';
update private.charge_claims set claimed_at = clock_timestamp() - interval '2 days' where reference like 'quote:%';
select tests.authenticate_service();
select is(public.claim_charge('booking:00000000-0000-4000-8000-000000000001'), null, 'still held while a call may be running');
reset role;
select is((select count(*)::int from private.charge_claims where reference like 'quote:%'), 0, 'a claim nobody came back to is cleaned');
update private.charge_claims set claimed_at = clock_timestamp() - interval '3 minutes 1 second';
select tests.authenticate_service();
create temporary table taken as
  select public.claim_charge('booking:00000000-0000-4000-8000-000000000001') as token;
select public.release_charge('booking:00000000-0000-4000-8000-000000000001', (select token from held));
select ok((select token from taken) is not null and public.claim_charge('booking:00000000-0000-4000-8000-000000000001') is null,
  'after 3 minutes another attempt takes over, and the late one cannot give it back');
select public.release_charge('booking:00000000-0000-4000-8000-000000000001', (select token from taken));
select ok(public.claim_charge('booking:00000000-0000-4000-8000-000000000001') is not null, 'once given back, it is free at once');

reset role;
select * from finish();
rollback;
