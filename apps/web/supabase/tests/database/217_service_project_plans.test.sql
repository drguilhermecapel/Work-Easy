begin;
select plan(17);
select tests.setup_fixture();

create temp table project_refs (name text primary key, id uuid not null default gen_random_uuid());
insert into project_refs (name) values ('own'), ('other');
grant select on project_refs to authenticated;

select tests.authenticate_as('client_a');
insert into public.requests (id, occupation_slug, neighborhood_id, description)
select id, 't-reparo', tests.neighborhood('t-bairro-1'), 'Reparo planejado pelo cliente A'
from project_refs where name = 'own';
select tests.authenticate_as('client_b');
insert into public.requests (id, occupation_slug, neighborhood_id, description)
select id, 't-reparo', tests.neighborhood('t-bairro-1'), 'Reparo planejado pelo cliente B'
from project_refs where name = 'other';
select tests.authenticate_as('client_a');

select is(public.save_my_service_project(0, '[{"id":1,"occupation":"t-reparo","after":[],"requestId":null}]'),
  '{"status":"saved","revision":1}'::jsonb, 'first save creates revision 1');
select is(public.save_my_service_project(0, '[{"id":1,"occupation":"t-reparo","after":[],"requestId":null}]'),
  '{"status":"saved","revision":1}'::jsonb, 'retrying the same first save returns the existing revision');
select is(public.save_my_service_project(0, '[]'), '{"status":"conflict"}'::jsonb,
  'a stale device cannot replace the stored steps with an empty plan');
select is((select revision from public.service_project_plans), 1, 'the conflict leaves the revision intact');
select is((select jsonb_array_length(steps) from public.service_project_plans), 1,
  'the owner still sees the original steps');
select throws_ok($$update public.service_project_plans set steps = '[]'$$, '42501',
  'permission denied for table service_project_plans', 'direct updates cannot bypass revision checks');
select ok(not has_function_privilege('anon', 'public.save_my_service_project(integer,jsonb)', 'EXECUTE'),
  'anonymous requests cannot run the save function');

select throws_ok($$select public.save_my_service_project(1,
  '[{"id":1,"occupation":"t-reparo","after":[2],"requestId":null}]')$$, 'P0001', 'invalid_input',
  'a dependency must precede its step');
select throws_ok($$select public.save_my_service_project(1,
  '[{"id":1,"occupation":"t-reparo","after":[],"requestId":null,"notes":"private"}]')$$, 'P0001', 'invalid_input',
  'unexpected fields are refused');
select throws_ok($$select public.save_my_service_project(1,
  jsonb_build_array(jsonb_build_object('id',1,'occupation','t-reparo','after','[]'::jsonb,'requestId',(select id from project_refs where name='other'))))$$,
  'P0001', 'invalid_input', 'the client cannot link a request of another account');
select throws_ok($$select public.save_my_service_project(1, '[0]')$$, 'P0001', 'invalid_input',
  'malformed entries are rejected by the plan validator');
select is(public.save_my_service_project(1, jsonb_build_array(
  jsonb_build_object('id',1,'occupation','t-reparo','after','[]'::jsonb,'requestId',(select id from project_refs where name='own')),
  jsonb_build_object('id',2,'occupation','t-reparo','after','[1]'::jsonb,'requestId',null)
)), '{"status":"saved","revision":2}'::jsonb, 'the owner adds a dependency and links an owned request');
select is((select count(*) from public.bookings where request_id = (select id from project_refs where name='own')),
  0::bigint, 'saving the plan does not book the linked service');

select tests.authenticate_as('client_b');
select is((select count(*) from public.service_project_plans), 0::bigint, 'another client has no access to the stored plan');
reset role;
update public.profiles set deleted_at = now() where id = tests.uid('client_a');
select is((select count(*) from public.service_project_plans), 0::bigint, 'soft deletion erases the stored plan');
select tests.authenticate_as('client_a');
select throws_ok($$select public.save_my_service_project(0, '[]')$$, 'P0001', 'not_allowed',
  'a stale session from a deleted profile cannot recreate the plan');
select is((select count(*) from public.service_project_plans), 0::bigint, 'a deleted profile sees no plan');

select * from finish();
rollback;
