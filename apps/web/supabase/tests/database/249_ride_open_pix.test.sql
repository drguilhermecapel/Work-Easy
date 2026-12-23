-- Plan CP-10: a finished ride with an open Pix is known to the panel and holds the next request, on every way of
-- asking; what the person cannot pay does not hold them. Only fictitious data; no provider is called.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by)
  values (tests.uid('provider_c'), 'simulation', 'sedan', 'approved', current_date + 30, tests.uid('admin'));
create function pg_temp.leg() returns uuid language sql immutable as $$select '24900000-0000-4000-8000-000000000001'::uuid$$;
create function pg_temp.ask(p_n text) returns uuid language sql as $$
  select (public.ride_quote(md5('249' || p_n)::uuid, null, null, '[{"origin":"Saúde","destination":"Jabaquara","payer":"passenger"}]') ->> 'id')::uuid $$;
create function pg_temp.owed() returns text language sql as $$select public.ride_dashboard() ->> 'unpaid_leg'$$;
with q as (
  insert into private.ride_quotes (environment, actor_id, request_key, passenger_id, request_legs, legs, required_users, tariff_id, expires_at, status, total_cents)
    select 'simulation', tests.uid('client_a'), gen_random_uuid(), tests.uid('client_a'), '[]', '[]', array[tests.uid('client_a')], id, now() + interval '10 minutes', 'requested', 3309
      from private.ride_tariffs where environment = 'simulation' limit 1 returning id, tariff_id
), r as (
  insert into public.rides (quote_id, environment, passenger_id) select id, 'simulation', tests.uid('client_a') from q returning id, quote_id
)
insert into public.ride_legs (id, ride_id, seq, origin, destination, pickup_at, duration_minutes, slot, fare_cents, fee_cents, extras_cents,
    driver_cents, payer_id, driver_id, tariff_id, status, environment)
  select pg_temp.leg(), r.id, 1, 'Saúde', 'Jabaquara', now(), 18, tstzrange(now(), now() + interval '18 minutes', '[)'), 3309, 300, 300,
    3009, tests.uid('client_a'), tests.uid('provider_c'), q.tariff_id, 'boarded', 'simulation' from r join q on q.id = r.quote_id;
insert into private.ride_sandbox_customers values (tests.uid('client_a'), 'cus_ficticio249');

select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r
  where has_function_privilege(r, 'private.ride_unpaid_leg(uuid)', 'execute')), 'nobody asks whether another person owes');

-- ── What counts as owed ──
select tests.authenticate_as('client_a');
select is(pg_temp.owed(), null, 'a ride under way is not owed');
select tests.clear_authentication();
update public.ride_legs set status = 'completed' where id = pg_temp.leg();
select tests.authenticate_as('client_a');
select ok(public.ride_dashboard() ? 'unpaid_leg', 'the panel always says it');
select is(pg_temp.owed(), null, 'with no way to pay in this environment, nothing is owed');
select tests.clear_authentication();
update private.ride_sandbox_psp set enabled = true;
select tests.authenticate_as('client_a');
select is(pg_temp.owed(), pg_temp.leg()::text, 'the finished ride is owed as soon as it can be paid');
select is(public.ride_sandbox_payment_view(pg_temp.leg()) ->> 'state', 'available', 'and the payment is open for it');
select tests.authenticate_as('client_b');
select is(pg_temp.owed(), null, 'only the person who owes sees it');

-- ── The next request ──
select tests.authenticate_as('client_a');
create temp table asked249 as select pg_temp.ask('um') as quote;
select throws_ok(format('select public.ride_consent(%L, true)', quote), 'P0001', 'ride_payment_pending', 'the full page does not make a new ride') from asked249;
select throws_ok(format('select public.ride_request_confirm(%L, 999999)', quote), 'P0001', 'ride_payment_pending', 'the one-tap path does not either') from asked249;
select throws_ok($$select public.ride_request_begin(gen_random_uuid(), '{"lat":-23.61,"lng":-46.63,"label":"Embarque"}', '{"lat":-23.65,"lng":-46.64,"label":"Destino"}', null)$$,
  'P0001', 'ride_payment_pending', 'and it is refused before any route is measured');
select tests.clear_authentication();
select is((select count(*)::int from public.rides where passenger_id = tests.uid('client_a')), 1, 'no second ride was made');

-- ── The charge changes, the answer follows ──
create function pg_temp.charge(p_state text, p_sent boolean) returns text language plpgsql as $$
begin
  perform tests.clear_authentication();
  update private.ride_sandbox_charges set state = p_state, send_claimed = p_sent where leg_id = pg_temp.leg();
  perform tests.authenticate_as('client_a');
  return pg_temp.owed();
end $$;
select tests.authenticate_service();
select public.ride_sandbox_prepare_charge(pg_temp.leg(), tests.uid('client_a'));
select is(pg_temp.charge('unknown', false), pg_temp.leg()::text, 'prepared and not sent: still to pay');
select is(pg_temp.charge('unknown', true), null, 'sent and without an answer of the provider: not held for it');
select is(pg_temp.charge('pending', true), pg_temp.leg()::text, 'the Pix waiting for payment is owed');
select is(pg_temp.charge('review', true), null, 'in review by the team: not held');
select is(pg_temp.charge('cancelled', true), null, 'cancelled: not held');
select is(pg_temp.charge('refunded', true), null, 'refunded: not held');
select is(pg_temp.charge('pending', true), pg_temp.leg()::text, 'open again');
select tests.clear_authentication();
update private.ride_sandbox_psp set enabled = false;
select tests.authenticate_as('client_a');
select is(pg_temp.owed(), pg_temp.leg()::text, 'a Pix already issued is owed also after new ones are turned off');
select tests.clear_authentication();
update private.ride_sandbox_psp set enabled = true;

-- Another person as payer, and a ride of a booking, do not hold the passenger
update public.ride_legs set payer_id = tests.uid('client_b') where id = pg_temp.leg();
select is(private.ride_unpaid_leg(tests.uid('client_a')), null, 'who did not pay for it does not owe it');
select is(private.ride_unpaid_leg(tests.uid('client_b')), null, 'and who pays for somebody else keeps asking for their own rides');
update public.ride_legs set payer_id = tests.uid('client_a') where id = pg_temp.leg();

-- ── Paid: the canonical reading of the provider frees the person ──
select tests.authenticate_service();
select public.ride_sandbox_observe_charge(pg_temp.leg(), 'pay_ficticio249', 'cus_ficticio249', 3309, 'paid', 0, null);
select tests.authenticate_as('client_a');
select is(pg_temp.owed(), null, 'paid: nothing owed');
select is((select public.ride_consent(quote, true) ->> 'status' from asked249), 'requested', 'and the same price is accepted now');
select tests.clear_authentication();
select is((select count(*)::int from public.rides where passenger_id = tests.uid('client_a')), 2, 'the new ride exists');

select * from finish();
rollback;
