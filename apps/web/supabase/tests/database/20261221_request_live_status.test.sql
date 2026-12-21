-- Plan SC-06: the live wait of a request (status, second wave, who answered). Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, anon, service_role;

-- Ana, Carla, Davi and Eva do t-reparo in Bairro Um: all four are told when the request arrives.
select tests.authenticate_as('client_a');
with r as (
  insert into public.requests (occupation_slug, neighborhood_id, description)
  values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Consertar a porta do armário que caiu.')
  returning id
)
insert into ids select 'req', id from r;
select tests.clear_authentication();

select is((select count(*)::int from private.request_candidates((select id from ids where name = 'req'))), 4,
          'the shared selection finds the four providers of the occupation and neighborhood');
select is((select count(*)::int from public.notifications
            where template = 'pedido_novo' and params ->> 'request_id' = (select id::text from ids where name = 'req')), 4,
          'the first notice still reaches the same four providers');

-- Status, as the owner
select tests.authenticate_as('client_a');
select is((public.request_live_status((select id from ids where name = 'req')) ->> 'notified')::int, 4,
          'the owner sees how many were told');
select is(public.request_live_status((select id from ids where name = 'req')) ->> 'eligible', 'many',
          'four or more eligible read as many, never as a number');
select is((public.request_live_status((select id from ids where name = 'req')) ->> 'proposals')::int, 0,
          'no proposal yet');
select throws_ok(format('select public.renotify_request(%L)', (select id from ids where name = 'req')),
                 'P0001', 'rate_limited', 'the first day belongs to the first wave');
select throws_ok($$update public.requests set last_renotify_at = now() - interval '2 days'$$,
                 'P0001', 'not_allowed', 'the client cannot write the time of the last wave');
select tests.clear_authentication();

-- Someone else cannot read or poke the request
select tests.authenticate_as('client_b');
select throws_ok(format('select public.request_live_status(%L)', (select id from ids where name = 'req')),
                 'P0001', 'not_found', 'another account does not read the status');
select throws_ok(format('select public.renotify_request(%L)', (select id from ids where name = 'req')),
                 'P0001', 'not_found', 'another account cannot ask for a second wave');
select throws_ok(format('select * from public.request_responders(%L)', (select id from ids where name = 'req')),
                 'P0001', 'not_found', 'another account does not read who answered');
select tests.clear_authentication();
select tests.authenticate_anon();
select throws_ok(format('select public.request_live_status(%L)', (select id from ids where name = 'req')),
                 '42501', null, 'a visitor cannot call the status function');
select tests.clear_authentication();

-- A day later, with a new provider in the neighborhood: the second wave tells only the new one
update public.requests set created_at = now() - interval '25 hours' where id = (select id from ids where name = 'req');
select tests.create_user('provider_f', 'Prestador F');
update public.profiles set role = 'provider' where id = tests.uid('provider_f');
insert into public.providers (id, display_name, slug, status, base_neighborhood_id)
values (tests.uid('provider_f'), 'Fábio Novo Teste', 't-fabio', 'approved', tests.neighborhood('t-bairro-1'));
insert into public.provider_occupations (provider_id, occupation_slug, is_primary, approved)
values (tests.uid('provider_f'), 't-reparo', true, true);
insert into public.provider_neighborhoods (provider_id, neighborhood_id) values (tests.uid('provider_f'), tests.neighborhood('t-bairro-1'));

select tests.authenticate_as('client_a');
select is(public.renotify_request((select id from ids where name = 'req')), 1, 'the second wave tells one provider');
select throws_ok(format('select public.renotify_request(%L)', (select id from ids where name = 'req')),
                 'P0001', 'rate_limited', 'at most one wave a day');
select tests.clear_authentication();
select is((select count(*)::int from public.notifications
            where template = 'pedido_novo' and params ->> 'request_id' = (select id::text from ids where name = 'req')), 5,
          'no provider is told twice');
select is((select count(*)::int from public.notifications
            where template = 'pedido_novo' and user_id = tests.uid('provider_f')), 1,
          'the new provider got the notice');

-- A proposal arrives: the card shows the first name, neighborhood and what the team checked
update public.providers set approved_at = '2026-12-01 12:00-03' where id = tests.uid('provider_c');
insert into public.proposals (request_id, provider_id, price_cents, message)
values ((select id from ids where name = 'req'), tests.uid('provider_c'), 12000, 'Posso ir amanhã.');

select tests.authenticate_as('client_a');
select is((public.request_live_status((select id from ids where name = 'req')) ->> 'proposals')::int, 1,
          'the proposal is counted');
select is((select first_name from public.request_responders((select id from ids where name = 'req'))), 'Carla',
          'only the first name of who answered');
select is((select neighborhood from public.request_responders((select id from ids where name = 'req'))), 'Bairro Um',
          'and the base neighborhood');
select is((select approved_at from public.request_responders((select id from ids where name = 'req'))),
          '2026-12-01 12:00-03'::timestamptz, 'and when the team approved the account');
select is((select count(*)::int from public.request_responders((select id from ids where name = 'req'))), 1,
          'providers who did not answer do not appear');

-- Cancel: an open request can be canceled, a closed one cannot change again, and no wave after it
select lives_ok($$update public.requests set status = 'canceled' where description = 'Consertar a porta do armário que caiu.'$$,
                'the client cancels an open request');
select throws_ok($$update public.requests set status = 'open' where description = 'Consertar a porta do armário que caiu.'$$,
                 'P0001', 'invalid_transition', 'a canceled request does not reopen');
select tests.clear_authentication();
update public.requests set last_renotify_at = now() - interval '2 days' where id = (select id from ids where name = 'req');
select tests.authenticate_as('client_a');
select throws_ok(format('select public.renotify_request(%L)', (select id from ids where name = 'req')),
                 'P0001', 'invalid_transition', 'no second wave for a canceled request');
select tests.clear_authentication();

select * from finish();
rollback;
