begin;
select plan(15);
select tests.setup_fixture();

create temp table notice_steps (
  name text primary key, request_id uuid default gen_random_uuid(), proposal_id uuid default gen_random_uuid(),
  booking_id uuid, period tstzrange
);
insert into notice_steps(name, period) values
 ('first', tests.sp_period(tests.at(2, 0, '09:00'))),
 ('dependent', tests.sp_period(tests.at(2, 0, '12:00')));
grant select, update on notice_steps to authenticated;

select tests.authenticate_as('client_a');
insert into public.requests(id, occupation_slug, neighborhood_id, description)
select request_id, 't-reparo', tests.neighborhood('t-bairro-1'), 'Serviço de teste para o plano'
from notice_steps;

select tests.authenticate_as('provider_c');
insert into public.proposals(id, request_id, price_cents, message)
select proposal_id, request_id, 8500, 'Posso fazer o serviço'
from notice_steps;

select tests.authenticate_as('client_a');
update notice_steps set booking_id = public.accept_proposal(proposal_id, period);

select throws_ok($$select public.publish_service_project_notice(booking_id, 1, period) from notice_steps where name='dependent'$$,
 'P0001', 'not_allowed', 'a schedule without a saved project has no notice');
select is(public.save_my_service_project(0, jsonb_build_array(
 jsonb_build_object('id',1,'occupation','t-reparo','after','[]'::jsonb,'requestId',(select request_id from notice_steps where name='first')),
 jsonb_build_object('id',2,'occupation','t-reparo','after','[1]'::jsonb,'requestId',(select request_id from notice_steps where name='dependent'))
)), '{"status":"saved","revision":1}'::jsonb, 'client saves the plan with a dependency');
select throws_ok($$select public.publish_service_project_notice(booking_id, 1, period) from notice_steps where name='first'$$,
 'P0001', 'not_allowed', 'the predecessor is not the target of the dependent review notice');
select throws_ok($$select public.publish_service_project_notice(booking_id, 0, period) from notice_steps where name='dependent'$$,
 'P0001', 'not_allowed', 'the client must use the current plan revision');
select throws_ok($$select public.publish_service_project_notice(booking_id, 1, null) from notice_steps where name='dependent'$$,
 'P0001', 'slot_unavailable', 'the reviewed schedule must match the current booking');
select is((select public.publish_service_project_notice(booking_id, 1, period) from notice_steps where name='dependent'),
 true, 'client publishes the fixed notice on the dependent booking');
select is((select public.publish_service_project_notice(booking_id, 1, period) from notice_steps where name='dependent'),
 false, 'retry does not duplicate the notice');
select is((select b.status::text from public.bookings b join notice_steps s on s.booking_id=b.id where s.name='dependent'),
 'accepted', 'publishing the notice does not change the booking status');
select is((select b.period from public.bookings b join notice_steps s on s.booking_id=b.id where s.name='dependent'),
 (select period from notice_steps where name='dependent'), 'publishing the notice does not change the time');
select is((select count(*) from public.service_project_notices), 1::bigint, 'the client sees exactly one active notice');

select tests.authenticate_as('provider_c');
select is((select count(*) from public.service_project_notices), 1::bigint, 'the hired provider can read the notice');
select throws_ok($$select public.publish_service_project_notice(booking_id, 1, period) from notice_steps where name='dependent'$$,
 'P0001', 'not_allowed', 'the provider cannot publish a client project notice');
select tests.authenticate_as('client_b');
select is((select count(*) from public.service_project_notices), 0::bigint, 'an unrelated account cannot read notice data');
select ok(not has_function_privilege('anon','public.publish_service_project_notice(uuid,integer,tstzrange)','execute'),
 'anonymous visitors cannot call the publication function');

select tests.authenticate_as('client_a');
select public.transition_booking((select booking_id from notice_steps where name='dependent'), 'canceled', 'Cliente cancelou este serviço');
reset role;
select is((select count(*) from public.service_project_notices), 0::bigint, 'canceling the appointment removes its active notice');

select * from finish();
rollback;
