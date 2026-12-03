-- IA-07 rehearsal. Operations coordinates the order from outside the product.
-- The marketplace handles each request, proposal, acceptance and booking individually.
begin;
select plan(18);
select has_function('tests', 'setup_fixture', 'test helpers are installed');
select tests.setup_fixture();

create temp table scenario_steps (
  stage text primary key,
  provider_key text not null,
  scope text not null,
  price_cents int not null,
  period tstzrange not null,
  request_id uuid not null default gen_random_uuid(),
  proposal_id uuid not null default gen_random_uuid(),
  booking_id uuid
);
grant select, update on scenario_steps to authenticated;

insert into scenario_steps (stage, provider_key, scope, price_cents, period) values
  ('A', 'provider_a', 'Desmontar a bancada de trabalho', 8500, tests.sp_period(tests.at(2, 0, '09:00'))),
  ('B', 'provider_c', 'Montar a bancada após a desmontagem', 10000, tests.sp_period(tests.at(2, 0, '12:00'))),
  ('C', 'provider_d', 'Reparar a maçaneta da sala ao lado', 6000, tests.sp_period(tests.at(2, 0, '15:00'))),
  ('B2', 'provider_c', 'Montar a bancada e ajustar o suporte no dia seguinte', 12500, tests.sp_period(tests.at(2, 1, '12:00')));

select tests.authenticate_as('client_a');
insert into public.requests (id, occupation_slug, neighborhood_id, description)
select request_id, 't-reparo', tests.neighborhood('t-bairro-1'), scope
from scenario_steps where stage in ('A', 'B', 'C');

select tests.authenticate_as('provider_a');
insert into public.proposals (id, request_id, price_cents, message)
select proposal_id, request_id, price_cents, scope from scenario_steps where stage = 'A';
select tests.authenticate_as('provider_c');
insert into public.proposals (id, request_id, price_cents, message)
select proposal_id, request_id, price_cents, scope from scenario_steps where stage = 'B';
select tests.authenticate_as('provider_d');
insert into public.proposals (id, request_id, price_cents, message)
select proposal_id, request_id, price_cents, scope from scenario_steps where stage = 'C';

select tests.authenticate_as('client_a');
select is((select count(*) from public.proposals where id in (select proposal_id from scenario_steps) and status = 'sent'),
          3::bigint, 'each of the three services has its own offer');
select is((select count(*) from public.bookings where request_id in (select request_id from scenario_steps)),
          0::bigint, 'the plan and its offers do not book any service');
select lives_ok($$update scenario_steps set booking_id = public.accept_proposal(proposal_id, period) where stage = 'A'$$,
                'the client accepts the disassembly');
select lives_ok($$update scenario_steps set booking_id = public.accept_proposal(proposal_id, period) where stage = 'B'$$,
                'the client accepts the assembly separately');
select lives_ok($$update scenario_steps set booking_id = public.accept_proposal(proposal_id, period) where stage = 'C'$$,
                'the client accepts the independent repair separately');
select is((
  select count(*) from scenario_steps s
  join public.bookings b on b.id = s.booking_id and b.request_id = s.request_id and b.proposal_id = s.proposal_id
  join public.proposals p on p.id = s.proposal_id
  where b.status = 'accepted' and b.price_cents = s.price_cents and b.period = s.period
    and b.provider_id = tests.uid(s.provider_key) and p.message = s.scope and p.status = 'accepted'
), 3::bigint, 'each original booking preserves its own scope, price, provider, slot and acceptance');

-- Operations learns of a disassembly delay. It stops the dependent assembly and
-- proposes revised scope, price and timing separately. The repair can proceed.
select throws_ok($$update public.bookings set period = (select period from scenario_steps where stage = 'B2')
                   where id = (select booking_id from scenario_steps where stage = 'B')$$,
                 'P0001', 'not_allowed', 'the client cannot silently change the accepted slot');
select tests.authenticate_as('provider_d');
select throws_ok($$select public.transition_booking((select booking_id from scenario_steps where stage = 'B'), 'canceled', 'Atraso informado')$$,
                 'P0001', 'not_allowed', 'the independent repair provider cannot cancel the assembly');
select tests.authenticate_as('client_a');
select is(public.transition_booking((select booking_id from scenario_steps where stage = 'B'), 'canceled', 'Atraso informado pela operação')::text,
          'canceled', 'the client cancels only the dependent assembly before payment');
select is((
  select count(*) from scenario_steps s join public.bookings b on b.id = s.booking_id
  where s.stage in ('A', 'C') and b.status = 'accepted' and b.period = s.period and b.price_cents = s.price_cents
), 2::bigint, 'the predecessor and independent repair keep their original commitments');
select throws_ok($$select public.accept_proposal(proposal_id, period) from scenario_steps where stage = 'B'$$,
                 'P0001', 'request_not_open', 'replaying the original acceptance cannot create another booking');

insert into public.requests (id, occupation_slug, neighborhood_id, description)
select request_id, 't-reparo', tests.neighborhood('t-bairro-1'), scope from scenario_steps where stage = 'B2';
select tests.authenticate_as('provider_c');
insert into public.proposals (id, request_id, price_cents, message)
select proposal_id, request_id, price_cents, scope from scenario_steps where stage = 'B2';
select tests.authenticate_as('client_a');
select is((select count(*) from public.bookings where request_id = (select request_id from scenario_steps where stage = 'B2')),
          0::bigint, 'the revised offer has no booking before a new acceptance');
select lives_ok($$update scenario_steps set booking_id = public.accept_proposal(proposal_id, period) where stage = 'B2'$$,
                'the client explicitly accepts the revised assembly');
select is((
  select count(*) from scenario_steps s
  join public.bookings b on b.id = s.booking_id and b.request_id = s.request_id and b.proposal_id = s.proposal_id
  join public.proposals p on p.id = s.proposal_id
  where s.stage = 'B2' and b.status = 'accepted' and b.price_cents = s.price_cents and b.period = s.period
    and b.provider_id = tests.uid(s.provider_key) and p.message = s.scope and p.status = 'accepted'
), 1::bigint, 'the replacement records only its own accepted terms');
select results_eq($$
  select status::text from public.bookings where request_id in (select request_id from scenario_steps)
  order by status::text
$$, array['accepted', 'accepted', 'accepted', 'canceled'], 'the final schedule has three active bookings and one canceled record');
select results_eq($$
  select to_status::text from public.booking_events
  where booking_id = (select booking_id from scenario_steps where stage = 'B') order by to_status::text
$$, array['accepted', 'canceled'], 'the original assembly keeps its acceptance and cancellation history');
select tests.clear_authentication();
select is((select count(*) from public.payments where booking_id in (select booking_id from scenario_steps)),
          0::bigint, 'these confirmations and the unpaid cancellation create no payment');

select * from finish();
rollback;
