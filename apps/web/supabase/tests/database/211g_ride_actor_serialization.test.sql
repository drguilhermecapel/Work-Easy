-- Invitations keep their authorized RPC surface after profile serialization.
-- The real two-session erasure races live in test-ride-party-races.mjs and
-- test-ride-mode-races.mjs; these checks cover ACLs and stale sessions separately.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
create temp table t(k text primary key,data jsonb not null);
grant all on t to authenticated;
create function pg_temp.data(p text) returns jsonb language sql stable as $$select data from t where k=p$$;
create function pg_temp.trip() returns jsonb language sql immutable as $$
 select '[{"origin":"Saúde","destination":"Jabaquara","payer":"passenger"}]'::jsonb$$;
grant execute on function pg_temp.data(text),pg_temp.trip() to authenticated;

select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace
 and p.proname in ('ride_invite_rider_before_actor_lock','ride_answer_rider_invite_before_actor_lock',
   'guard_ride_shuttle_schedule','guard_ride_leg_shuttle_conflict')
 and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
   or has_function_privilege('service_role',p.oid,'execute'))),0,'no API role can bypass the new actor or calendar guards');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace
 and p.proname in ('ride_invite_rider','ride_answer_rider_invite')
 and has_function_privilege('authenticated',p.oid,'execute')
 and not has_function_privilege('anon',p.oid,'execute')
 and not has_function_privilege('service_role',p.oid,'execute')),2,'both invitation RPCs remain authenticated-only');
select tests.authenticate_anon();
select throws_ok($$select public.ride_invite_rider(null,'nobody@example.test',60,null,gen_random_uuid())$$,
 '42501',null,'anonymous caller cannot create an invitation');
select throws_ok($$select public.ride_answer_rider_invite('invalid',true,gen_random_uuid())$$,
 '42501',null,'anonymous caller cannot accept an invitation');
select tests.authenticate_service();
select throws_ok($$select public.ride_answer_rider_invite('invalid',true,gen_random_uuid())$$,
 '42501',null,'service role cannot impersonate the invited rider');

select tests.authenticate_as('client_a');
select throws_ok($$select private.ride_invite_rider_before_actor_lock(null,'nobody@example.test',60,null,gen_random_uuid())$$,
 '42501',null,'authenticated caller cannot bypass the sponsor profile lock');
select throws_ok($$select private.ride_answer_rider_invite_before_actor_lock('invalid',true,gen_random_uuid())$$,
 '42501',null,'authenticated caller cannot bypass the two-profile locks');
insert into t values('quote_a',public.ride_quote(gen_random_uuid(),null,null,pg_temp.trip()));
insert into t values('invite_a',public.ride_invite_rider((pg_temp.data('quote_a')->>'id')::uuid,
 'client_b@test.local',60,null,gen_random_uuid()));
select tests.authenticate_as('provider_a');
insert into t values('quote_provider',public.ride_quote(gen_random_uuid(),null,null,pg_temp.trip()));
insert into t values('invite_provider',public.ride_invite_rider((pg_temp.data('quote_provider')->>'id')::uuid,
 'client_b@test.local',60,null,gen_random_uuid()));
select tests.authenticate_as('provider_b');
select throws_ok($$select public.ride_answer_rider_invite(pg_temp.data('invite_a')->>'token',true,gen_random_uuid())$$,
 'P0001','ride_invite_unavailable','locking profiles does not grant another account the invitation');

select tests.clear_authentication();
update public.profiles set deleted_at=now() where id=tests.uid('client_a');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_invite_rider((pg_temp.data('quote_a')->>'id')::uuid,'client_b@test.local',60,null,gen_random_uuid())$$,
 'P0001','not_allowed','a stale sponsor session cannot issue a new invitation');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_answer_rider_invite(pg_temp.data('invite_a')->>'token',true,gen_random_uuid())$$,
 'P0001','ride_invite_unavailable','a live recipient cannot accept after the sponsor was erased');
select tests.clear_authentication();
update public.profiles set deleted_at=now() where id=tests.uid('client_b');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_answer_rider_invite(pg_temp.data('invite_provider')->>'token',true,gen_random_uuid())$$,
 'P0001','not_allowed','a stale recipient session cannot accept another live sponsor invitation');
select tests.clear_authentication();
select is((select count(*)::int from public.rides where passenger_id=tests.uid('client_b')),0,
 'denied accepts created no ride for the erased recipient');
select is((select count(*)::int from private.ride_rider_invites where sponsor_id=tests.uid('client_a')),0,
 'the erased sponsor retains no invitation');
select * from finish();
rollback;
