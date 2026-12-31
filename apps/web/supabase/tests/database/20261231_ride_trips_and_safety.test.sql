-- Rides, the trip and the safety desk: what a restriction stops, who interrupts a trip with the passenger in the car, what
-- each person reads of a trip, who works on an incident, the record of an opened dossier file, and a block of Work Easy in
-- the rides. Fictitious data.
begin;
select plan(129);
select tests.setup_fixture();
do $$ begin
  perform tests.create_user(u) from unnest('{driver_x,driver_y,driver_z,driver_w,driver_o,driver_l,driver_m,admin_b,admin_c}'::text[]) u;
end $$;
insert into public.admins (user_id) values (tests.uid('admin_b')), (tests.uid('admin_c'));
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
-- Two people on duty at the safety desk: admin and admin_b
with pilot as (insert into private.ride_pilot (period, approved_ref, budget_cents)
    values (tstzrange(now() - interval '10 minutes', now() + interval '5 days'), 'ENSAIO-1', 900000) returning id, period),
  roster as (insert into private.ride_coverage (pilot, period, lead_id, backup_id)
    select id, period, tests.uid('admin'), tests.uid('admin_b') from pilot returning id)
insert into private.ride_support_channels (coverage_id, channel, address, team, verified_ref)
  select id, 'email', 'plantao@example.test', 'Equipe de ensaio', 'ENSAIO-1' from roster;

create temp table ids (name text primary key, id uuid not null);
grant all on ids to authenticated, service_role;
create function pg_temp.id(p text) returns uuid language sql as $$select id from ids where name = p$$;
-- What this file wrote in the audit trail: a line takes the time of the transaction
create temp view log as select action, entity, entity_id, actor_id, data from public.audit_log where at = now();

-- What a call answers, or the error the person reads. Nothing of it stays
create function pg_temp.would(p_sql text) returns text language plpgsql as $$
declare v text;
begin
  execute p_sql into v;
  raise exception using errcode = 'ZZ001', message = coalesce(v, 'nothing');
exception when others then
  return case when sqlstate = 'ZZ001' then sqlerrm else 'refused: ' || sqlerrm end;
end $$;
create function pg_temp.take(p_trip text) returns text language sql as
  $$select pg_temp.would(format('select public.ride_accept_offer(%L, gen_random_uuid()) ->> ''status''', pg_temp.id(p_trip)))$$;
create function pg_temp.accept(p_trip text) returns text language plpgsql as $$
begin
  return public.ride_accept_offer(pg_temp.id(p_trip), gen_random_uuid()) ->> 'status';
exception when others then return 'refused: ' || sqlerrm;
end $$;
create function pg_temp.move(p_trip text, p_to text) returns text language sql as
  $$select pg_temp.would(format('select public.ride_transition(%L, %L, gen_random_uuid()) ->> ''status''', pg_temp.id(p_trip), p_to))$$;
create function pg_temp.trust(p_trip text, p_path text) returns text language sql as
  $$select pg_temp.would(format('select public.ride_trust_overview(%L) #>> %L', pg_temp.id(p_trip), p_path))$$;
create function pg_temp.block(p_trip text, p_on boolean) returns text language sql as
  $$select pg_temp.would(format('select public.ride_block_pair(%L, %L)', pg_temp.id(p_trip), p_on))$$;
create function pg_temp.settle(p_trip text, p_to text) returns text language sql as
  $$select pg_temp.would(format('select public.ride_resolve(%L, %L, gen_random_uuid()) ->> ''status''', pg_temp.id(p_trip), p_to))$$;

-- The state of a trip and who has it
create function pg_temp.state(p_trip text) returns text language sql security definer as $$
  select l.status || ' ' || coalesce(split_part(u.email, '@', 1), '-') from public.ride_legs l left join auth.users u on u.id = l.driver_id
    where l.id = (select id from ids where name = p_trip)$$;
-- What the person of the session reads of a trip on the dashboard: who travels, who drives, and whether it can be cancelled
create function pg_temp.who(p_id text) returns text language sql as
  $$select case when p_id is null then 'hidden' when p_id::uuid = auth.uid() then 'me' else 'shown' end$$;
create function pg_temp.seen(p_trip text) returns text language sql as $$
  select concat_ws(' ', pg_temp.who(r ->> 'passenger_id'), pg_temp.who(l ->> 'driver_id'), l ->> 'can_cancel')
    from jsonb_array_elements(public.ride_dashboard() -> 'rides') r, jsonb_array_elements(r -> 'legs') l where (l ->> 'id')::uuid = pg_temp.id(p_trip)$$;

-- An approved driver, online
create function pg_temp.driver(p_who text) returns void language plpgsql as $$
begin
  perform tests.authenticate_as(p_who); perform public.ride_apply_driver('sedan');
  perform tests.authenticate_as('admin'); perform public.ride_review_driver(tests.uid(p_who), true, current_date + 20);
  perform tests.authenticate_as(p_who); perform public.ride_set_online(true);
  perform tests.clear_authentication();
end $$;
-- A way measured by the operation, for who travels
create function pg_temp.route(p_route text, p_who text, p_to text, p_lat numeric, p_stop text default null) returns void language plpgsql as $$
declare v_route uuid;
begin
  perform tests.authenticate_as(p_who);
  v_route := (public.ride_prepare_route(gen_random_uuid(), null, 'Saúde', 'Jabaquara', '{"label": "Casa, Rua Um 10", "lat": -23.61, "lng": -46.63}',
    jsonb_build_object('label', p_to, 'lat', p_lat, 'lng', -46.64), null) ->> 'id')::uuid;
  if p_stop is not null then
    perform public.ride_route_waypoints(v_route, jsonb_build_array(jsonb_build_object('label', p_stop, 'lat', -23.63, 'lng', -46.635)), null);
  end if;
  perform tests.authenticate_as('admin');
  perform public.ride_claim_route(v_route); perform public.ride_verify_route(v_route, 3000, 15, 'ENSAIO-1');
  perform tests.clear_authentication();
  insert into ids values (p_route, v_route);
end $$;
-- A trip asked by who travels
create function pg_temp.ask(p_trip text, p_who text, p_at timestamptz default null, p_route text default null) returns void language plpgsql as $$
declare v_ride uuid;
begin
  perform tests.authenticate_as(p_who);
  v_ride := (public.ride_consent((public.ride_quote(gen_random_uuid(), null, p_at, jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
    'origin', 'Saúde', 'destination', 'Jabaquara', 'payer', 'passenger', 'route_id', pg_temp.id(p_route))))) ->> 'id')::uuid, true) ->> 'ride_id')::uuid;
  perform tests.clear_authentication();
  insert into ids select p_trip, id from public.ride_legs where ride_id = v_ride;
end $$;
-- The trip goes on, one step after the other, with the code of the passenger at the boarding
create function pg_temp.drive(p_trip text, p_driver text, variadic p_steps text[]) returns void language plpgsql as $$
declare v_leg uuid := pg_temp.id(p_trip); v_passenger text; v_step text; v_pin text;
begin
  select split_part(u.email, '@', 1) into strict v_passenger from public.ride_legs l join public.rides r on r.id = l.ride_id
    join auth.users u on u.id = r.passenger_id where l.id = v_leg;
  foreach v_step in array p_steps loop
    perform tests.authenticate_as(p_driver);
    if v_step = 'accepted' then perform public.ride_accept_offer(v_leg, gen_random_uuid());
    elsif v_step = 'boarded' then
      perform public.ride_mark_at_pickup(v_leg);
      perform tests.authenticate_as(v_passenger); v_pin := public.ride_issue_pin(v_leg) ->> 'pin';
      perform tests.authenticate_as(p_driver); perform public.ride_verify_boarding(v_leg, v_pin, gen_random_uuid());
    else perform public.ride_transition(v_leg, v_step, gen_random_uuid());
    end if;
  end loop;
  perform tests.clear_authentication();
end $$;
-- Somebody of the trip tells the safety desk
create function pg_temp.report(p_case text, p_trip text, p_who text) returns void language plpgsql as $$
begin
  perform tests.authenticate_as(p_who);
  insert into ids values (p_case, public.ride_safety_case(pg_temp.id(p_trip), 'harassment', gen_random_uuid()));
  perform tests.clear_authentication();
end $$;
-- The person on duty takes the case and restricts one side of the trip for 30 days
create function pg_temp.restrict(p_restriction text, p_case text, p_side text) returns void language plpgsql as $$
begin
  perform tests.authenticate_as('admin');
  perform public.admin_ride_support_action(pg_temp.id(p_case), 'claim', null);
  insert into ids values (p_restriction, public.admin_ride_restrict(pg_temp.id(p_case), p_side, 'safety', 'PROVA-1', 30));
  perform tests.clear_authentication();
end $$;
create function pg_temp.appeal(p_restriction text, p_lift boolean) returns text language sql as
  $$select pg_temp.would(format('select public.admin_ride_decide_appeal(%L, %L, ''REVISAO-1'')', pg_temp.id(p_restriction), p_lift))$$;

-- At most three drivers wait at a time, so that each of them gets the offer of a trip
select pg_temp.driver(d) from unnest('{driver_x,driver_y}'::text[]) d;

-- ================================================================ a change of route proposed before the trip
create function pg_temp.changes(p_trip text) returns text language sql as $$
  select concat_ws(' | ', c ->> 'previous_destination', c ->> 'destination', coalesce(c ->> 'stops', 'no stops'))
    from jsonb_array_elements(public.ride_amendment_state(pg_temp.id(p_trip)) -> 'changes') c$$;
create function pg_temp.propose(p_change text, p_trip text, p_who text) returns void language plpgsql as $$
begin
  perform pg_temp.route(p_change || '_way', p_who, 'Casa da avó, Rua Três 30', -23.655, 'Escola, Rua Quatro 40');
  perform tests.authenticate_as(p_who);
  insert into ids values (p_change, (public.ride_propose_amendment(pg_temp.id(p_trip), pg_temp.id(p_change || '_way'), gen_random_uuid()) ->> 'id')::uuid);
  perform tests.clear_authentication();
end $$;
select pg_temp.route('way_soon', 'client_a', 'Trabalho, Rua Dois 20', -23.65);
select pg_temp.ask('soon', 'client_a', now() + interval '25 minutes', 'way_soon');
select pg_temp.drive('soon', 'driver_y', 'accepted');
select pg_temp.propose('change_soon', 'soon', 'client_a');
select pg_temp.route('way_later', 'client_b', 'Trabalho, Rua Dois 20', -23.65);
select pg_temp.ask('later', 'client_b', now() + interval '5 hours', 'way_later');
select pg_temp.drive('later', 'driver_x', 'accepted');
select pg_temp.propose('change_later', 'later', 'client_b');

select tests.authenticate_as('client_b');
select is(pg_temp.changes('later'), 'Trabalho, Rua Dois 20 | Casa da avó, Rua Três 30 | ["Escola, Rua Quatro 40"]', 'the passenger reads the addresses of the change');
select tests.authenticate_as('driver_x');
select is(pg_temp.changes('later'), 'Jabaquara | Jabaquara | no stops', 'the driver of a trip for later reads the areas, as in the trip itself');
select is((select concat_ws(' ', c ->> 'may_decide', (c ->> 'driver_cents')::int > 0, c ->> 'remaining_minutes') from jsonb_array_elements(public.ride_amendment_state(pg_temp.id('later')) -> 'changes') c),
  'true t 15', 'with what the answer needs: the price and the minutes');
select is(pg_temp.would(format('select public.ride_decide_amendment(%L, true) ->> ''status''', pg_temp.id('change_later'))), 'pending', 'and can answer');
select tests.authenticate_as('driver_y');
select is(pg_temp.changes('soon'), 'Trabalho, Rua Dois 20 | Casa da avó, Rua Três 30 | ["Escola, Rua Quatro 40"]', 'from 30 minutes before the pickup, the driver reads the addresses');
select tests.clear_authentication();
select pg_temp.drive('soon', 'driver_y', 'arriving', 'boarded', 'completed');
select tests.authenticate_as('driver_y');
select is(pg_temp.changes('soon'), 'no stops', 'and neither the addresses nor the areas once the trip is over');
select tests.clear_authentication();

-- ================================================================ a restriction and what the driver had already accepted
-- driver_x: the trip for later, a finished one, one that already has a payment, and three vans
select pg_temp.ask('done', 'client_a');
select pg_temp.drive('done', 'driver_x', 'accepted', 'arriving', 'boarded', 'completed');
select pg_temp.ask('paid', 'provider_c');
select pg_temp.drive('paid', 'driver_x', 'accepted');
insert into private.ride_financial_accounts (leg_id, environment, payer_id, driver_id, fare_cents, extras_cents, fee_cents, driver_cents)
  select id, environment, payer_id, driver_id, fare_cents, extras_cents, fee_cents, driver_cents from public.ride_legs where id = pg_temp.id('paid');
insert into ids values ('line', gen_random_uuid()), ('van', gen_random_uuid()), ('old_van', gen_random_uuid()), ('road_van', gen_random_uuid());
select tests.authenticate_as('admin');
do $$ begin
  perform public.ride_validate_capacity(tests.uid('driver_x'), 4, false, false, now() + interval '20 days', 'ENSAIO-1');
  perform public.admin_save_ride_shuttle_line(pg_temp.id('line'), 'Saúde', 'Jabaquara', 'OP-1', 1500, 40, 'ENSAIO-1', now() + interval '60 days', true);
  perform public.admin_save_ride_shuttle_departure(pg_temp.id('van'), pg_temp.id('line'), now() + interval '3 hours', 4);
  perform public.admin_save_ride_shuttle_departure(pg_temp.id('old_van'), pg_temp.id('line'), now() + interval '30 hours', 4);
  perform public.admin_save_ride_shuttle_departure(pg_temp.id('road_van'), pg_temp.id('line'), now() + interval '34 hours', 4);
  perform public.admin_designate_shuttle_driver(pg_temp.id(v), tests.uid('driver_x')) from unnest('{van,old_van,road_van}'::text[]) v;
end $$;
select tests.authenticate_as('client_b');
select public.ride_book_shuttle_seat(pg_temp.id('road_van'), 1, 1500, gen_random_uuid());
select tests.clear_authentication();
-- Only the clock: the second van already made its trip, and the third one left 10 minutes ago for a trip of 40. Nobody marked them yet
set local session_replication_role = replica;
update private.ride_shuttle_departures set departs_at = departs_at - interval '32 hours',
  driver_slot = tstzrange(lower(driver_slot) - interval '32 hours', upper(driver_slot) - interval '32 hours', '[)') where id = pg_temp.id('old_van');
update private.ride_shuttle_departures set departs_at = departs_at - interval '34 hours 10 minutes',
  driver_slot = tstzrange(lower(driver_slot) - interval '34 hours 10 minutes', upper(driver_slot) - interval '34 hours 10 minutes', '[)') where id = pg_temp.id('road_van');
set local session_replication_role = origin;
-- driver_y has a van of the same line, and the operation cancelled one of driver_x
insert into ids values ('other_van', gen_random_uuid()), ('off_van', gen_random_uuid());
select tests.authenticate_as('admin');
do $$ begin
  perform public.ride_validate_capacity(tests.uid('driver_y'), 4, false, false, now() + interval '20 days', 'ENSAIO-1');
  perform public.admin_save_ride_shuttle_departure(pg_temp.id('other_van'), pg_temp.id('line'), now() + interval '33 hours', 4);
  perform public.admin_save_ride_shuttle_departure(pg_temp.id('off_van'), pg_temp.id('line'), now() + interval '36 hours', 4);
  perform public.admin_designate_shuttle_driver(pg_temp.id('other_van'), tests.uid('driver_y'));
  perform public.admin_designate_shuttle_driver(pg_temp.id('off_van'), tests.uid('driver_x'));
  perform public.admin_cancel_shuttle_departure(pg_temp.id('off_van'), 'Ensaio cancelado', gen_random_uuid());
end $$;
select tests.clear_authentication();

select tests.authenticate_as('driver_x');
select is(pg_temp.move('paid', 'arriving'), 'arriving', 'without a decision of the desk, the driver starts the trip');
select tests.clear_authentication();
select pg_temp.report('told_by_driver', 'later', 'driver_x');
select pg_temp.report('incident', 'done', 'client_a');
select pg_temp.restrict('restriction', 'incident', 'driver');

select is(pg_temp.state('later'), 'requested -', 'the trip for later goes back to the search');
select is((select status from private.ride_amendments where id = pg_temp.id('change_later')), 'superseded', 'and the change proposed to that driver ends');
select is(pg_temp.state('paid'), 'accepted driver_x', 'a trip that already has a payment does not change hands by itself');
select is((select concat_ws(' ', actor_id = tests.uid('admin'), data ->> 'subject', data ->> 'reason', data ->> 'days', entity_id = pg_temp.id('restriction')::text)
  from log where action = 'ride.restricted'), 't driver safety 30 t', 'the audit trail says who restricted whom, why and for how long');
select is((select concat_ws(' ', entity_id = pg_temp.id('paid')::text, data ->> 'cause', data ->> 'restriction' = pg_temp.id('restriction')::text)
  from log where action = 'ride.restricted_trip_kept'), 't ride_operation_conflict t', 'and which trip stayed with the driver, for the operation to solve');
select is((select string_agg(coalesce(split_part(u.email, '@', 1), '-'), ' ' order by d.departs_at desc) from private.ride_shuttle_departures d
  left join auth.users u on u.id = d.driver_id where d.line_id = pg_temp.id('line')), 'driver_x driver_y - driver_x driver_x',
  'only the van still to leave waits for another driver: not a cancelled one, nor the one of another driver, the one on the road or the one that made its trip');
select is((select data ->> 'previous' = tests.uid('driver_x')::text from log where action = 'ride.shuttle_driver_designated' and data ->> 'driver' is null
  and entity_id = pg_temp.id('van')::text), true, 'and the audit trail has the change');
select tests.authenticate_as('driver_x');
select is(public.driver_shuttle_manifest(pg_temp.id('road_van')) ->> 'seats_confirmed', '1', 'who is on the road still opens the list of passengers');
select tests.authenticate_as('admin');
select is(public.admin_mark_shuttle_departed(pg_temp.id('road_van')) ->> 'state', 'departed', 'and the desk marks that van as departed');
select is(public.admin_ride_restrict(pg_temp.id('incident'), 'driver', 'safety', 'PROVA-1', 30), pg_temp.id('restriction'), 'the same decision sent again answers the same restriction');
select tests.clear_authentication();
select is((select count(*)::int from log where action like 'ride.restricted%'), 2, 'and is written once');
select is((select count(*)::int from private.ride_events where action = 'reservation_restricted'), 1, 'with one change of the trip');

select tests.authenticate_as('driver_x');
select is(pg_temp.seen('later'), null, 'the driver does not read the trip any more');
select is(pg_temp.take('later'), 'refused: offer_unavailable', 'and does not take it back');
select is(pg_temp.move('paid', 'arriving'), 'refused: ride_pair_unavailable', 'nor starts the one that stayed');
select is(pg_temp.trust('done', '{restrictions,0,id}'), pg_temp.id('restriction')::text, 'the driver reads the restriction in the trip');
select tests.authenticate_as('client_a');
select is(pg_temp.trust('done', '{restrictions}'), '[]', 'who told the desk does not');
select tests.authenticate_as('client_b');
select is(public.ride_reserve_state(pg_temp.id('later')) ->> 'state', 'awaiting_driver', 'the passenger reads that the trip waits for a driver');
select is(concat_ws(' ', pg_temp.trust('later', '{can_block}'), pg_temp.block('later', true)), 'false refused: not_allowed', 'and has nobody to block in it: the desk was told about this trip by the driver');
select tests.authenticate_as('driver_y');
select is(pg_temp.accept('later'), 'accepted', 'and another driver takes it');
select tests.clear_authentication();
select pg_temp.ask('next', 'client_a');
select pg_temp.drive('next', 'driver_y', 'accepted', 'arriving', 'boarded', 'completed');
select is(pg_temp.state('next'), 'completed driver_y', 'a driver without a restriction works as before');

-- The appeal is decided by the other person on duty, and what was decided holds at once
select tests.authenticate_as('driver_x');
select ok(public.ride_appeal(pg_temp.id('restriction'), 'decision_review'), 'the driver asks for a review');
select tests.authenticate_as('admin');
select is(pg_temp.appeal('restriction', true), 'refused: not_allowed', 'who restricted does not decide the appeal');
select tests.authenticate_as('admin_b');
select is(jsonb_path_query_array(public.admin_ride_appeals(), '$[*].id'), jsonb_build_array(pg_temp.id('restriction')), 'the other person on duty reads it');
select ok(public.admin_ride_decide_appeal(pg_temp.id('restriction'), true, 'REVISAO-1'), 'and lifts the restriction');
select ok(public.admin_ride_decide_appeal(pg_temp.id('restriction'), true, 'REVISAO-1'), 'the same answer sent again is accepted');
select tests.authenticate_as('driver_x');
select is(pg_temp.move('paid', 'arriving'), 'arriving', 'the driver starts trips again');
select tests.clear_authentication();
select is((select concat_ws(' ', count(*), bool_and(actor_id = tests.uid('admin_b')), min(data ->> 'reference')) from log where action = 'ride.restriction_lifted'
  and entity_id = pg_temp.id('restriction')::text), '1 t REVISAO-1', 'and the audit trail says who lifted it, once');

-- ================================================================ a party to an incident does not work on it
-- admin_b travels with driver_z and tells the desk while the car is on the way
select pg_temp.driver('driver_z');
select pg_temp.ask('moving', 'admin_b');
select pg_temp.drive('moving', 'driver_z', 'accepted', 'arriving');
select pg_temp.report('own_incident', 'moving', 'admin_b');
create function pg_temp.can_claim(p_case text) returns text language sql as $$
  select concat_ws(' ', (select j ->> 'can_claim' from jsonb_array_elements(public.admin_ride_safety_cases()) j where j ->> 'protocol' = pg_temp.id(p_case)::text),
    (select j ->> 'can_claim' from jsonb_array_elements(public.admin_ride_support_queue()) j where j ->> 'protocol' = pg_temp.id(p_case)::text),
    pg_temp.would(format('select public.admin_ride_support_action(%L, ''claim'', null) is not null', pg_temp.id(p_case))))$$;
select tests.authenticate_as('admin_b');
select is(pg_temp.can_claim('own_incident'), 'false false refused: not_allowed', 'who travelled does not take the case, and the lists do not offer it');
select tests.authenticate_as('admin');
select is(pg_temp.can_claim('own_incident'), 'true true true', 'the other person on duty does');
select tests.clear_authentication();
select is(pg_temp.would($$select string_agg(private.ride_case_party(pg_temp.id('own_incident'), tests.uid(u))::text, ' ' order by n)
  from unnest('{admin_b,driver_z,admin}'::text[]) with ordinality as x (u, n)$$), 'true true false', 'the two people of the trip are parties, and nobody else');

select pg_temp.restrict('restriction_z', 'own_incident', 'driver');
select is(pg_temp.state('moving'), 'arriving driver_z', 'a trip already on the way is not stopped by the restriction');
select pg_temp.drive('moving', 'driver_z', 'boarded', 'completed');
select is(pg_temp.state('moving'), 'completed driver_z', 'and ends as usual');
select tests.authenticate_as('driver_z');
select public.ride_appeal(pg_temp.id('restriction_z'), 'new_evidence');
select tests.authenticate_as('admin_b');
select is(public.admin_ride_appeals(), '[]', 'a party does not read the appeal of the incident');
select is(pg_temp.appeal('restriction_z', false), 'refused: not_allowed', 'nor decides it');
select tests.clear_authentication();
update private.ride_coverage set backup_id = tests.uid('admin_c');
select tests.authenticate_as('admin_c');
select is(jsonb_array_length(public.admin_ride_appeals()), 1, 'a third person put on duty does');
select ok(public.admin_ride_decide_appeal(pg_temp.id('restriction_z'), false, 'REVISAO-2'), 'and keeps the restriction');
select tests.clear_authentication();
select is((select actor_id = tests.uid('admin_c') from log where action = 'ride.restriction_maintained' and entity_id = pg_temp.id('restriction_z')::text), true, 'with a line in the audit trail');

-- ================================================================ a restricted passenger
select pg_temp.ask('first', 'provider_e');
select pg_temp.drive('first', 'driver_y', 'accepted', 'arriving', 'boarded', 'completed');
select pg_temp.ask('second', 'provider_e');
select pg_temp.drive('second', 'driver_y', 'accepted');
select pg_temp.report('incident_p', 'first', 'driver_y');
select is(pg_temp.would($$select string_agg(private.ride_case_party(pg_temp.id(c), tests.uid(u))::text, ' ' order by n)
  from (values (1, 'incident_p', 'provider_e'), (2, 'incident_p', 'driver_y'), (3, 'own_incident', 'client_a')) as x (n, c, u)$$), 'true true false',
  'the passenger whom the driver reported is a party too, and a party of one incident is not one of another');
select is((select string_agg(r, ' ') from unnest('{anon,authenticated,service_role}'::text[]) r where has_function_privilege(r, 'private.ride_case_party(uuid,uuid)', 'execute')), null, 'and nobody asks the database who is a party');
select pg_temp.restrict('restriction_p', 'incident_p', 'passenger');
select is(pg_temp.state('second'), 'accepted driver_y', 'the trip of a restricted passenger stays with the driver');
select tests.authenticate_as('driver_y');
select is(pg_temp.move('second', 'arriving'), 'refused: ride_pair_unavailable', 'it does not start');
select is(public.ride_transition(pg_temp.id('second'), 'cancelled', gen_random_uuid()) ->> 'status', 'cancelled', 'and the driver ends it');
select tests.clear_authentication();

-- A driver restricted before the only trip they had. The trip goes back to the search, and nobody has it yet
create function pg_temp.page() returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', r ->> 'reason', r ->> 'state', (r ->> 'until')::timestamptz > now(), (r ->> 'appeal_until')::timestamptz > now()), ', '), 'nothing')
    from jsonb_array_elements(public.ride_dashboard() #> '{driver,restrictions}') r$$;
select pg_temp.driver('driver_o');
select pg_temp.ask('only', 'provider_b');
select pg_temp.drive('only', 'driver_o', 'accepted');
select tests.authenticate_as('driver_o');
select is(pg_temp.page(), 'nothing', 'a driver without a restriction reads none on their page');
select tests.clear_authentication();
select pg_temp.report('incident_o', 'only', 'provider_b');
select pg_temp.restrict('restriction_o', 'incident_o', 'driver');
select tests.authenticate_as('driver_o');
select is(pg_temp.trust('only', '{role}'), 'refused: not_allowed', 'the driver has no trip left to read the restriction in');
select is(pg_temp.page(), 'safety available t t', 'their page says why, until when, and that an appeal is still possible');
select is(public.ride_appeal((public.ride_dashboard() #>> '{driver,restrictions,0,id}')::uuid, 'new_evidence'), true, 'the appeal is made from there');
select is(pg_temp.page(), 'safety pending t t', 'and followed there');
select tests.clear_authentication();
update private.ride_restrictions set until_at = until_at - interval '40 days' where id = pg_temp.id('restriction_o');
select tests.authenticate_as('driver_o');
select is(pg_temp.page(), 'nothing', 'a restriction that ended leaves the page');
select tests.clear_authentication();
update private.ride_restrictions set until_at = until_at + interval '40 days' where id = pg_temp.id('restriction_o');
select tests.authenticate_as('driver_y');
select is(pg_temp.page(), 'nothing', 'nobody else reads it');
select tests.authenticate_as('provider_b');
select is(pg_temp.trust('only', '{can_block}'), 'true', 'who told the desk can still block the driver who was coming');
select is(public.ride_block_pair(pg_temp.id('only'), true), true, 'and does it');
select tests.clear_authentication();
select is((select concat_ws(' ', count(*), bool_and(other = tests.uid('driver_o'))) from private.ride_pair_blocks where actor = tests.uid('provider_b')), '1 t', 'the block is about that driver');
select tests.authenticate_as('provider_b');
select is(concat_ws(' ', pg_temp.trust('only', '{blocked}'), public.ride_block_pair(pg_temp.id('only'), false), pg_temp.trust('only', '{blocked}')), 'true f false', 'who made it reads it, and undoes it the same way');
select tests.clear_authentication();
select pg_temp.drive('only', 'driver_y', 'accepted');
select tests.authenticate_as('provider_b');
select is(concat_ws(' ', pg_temp.trust('only', '{can_block}'), pg_temp.trust('only', '{blocks_reported}')), 'true true',
          'with another driver on the trip, the panel says that the block is about the one who was reported');
select public.ride_block_pair(pg_temp.id('only'), true);
select tests.clear_authentication();
select is((select string_agg(split_part(u.email, '@', 1), ' ') from private.ride_pair_blocks b join auth.users u on u.id = b.other where b.actor = tests.uid('provider_b')),
          'driver_o', 'and so it is, not about who took the trip');
select pg_temp.report('incident_y', 'only', 'provider_b');
update private.ride_case_details set opened = opened - interval '1 hour' where protocol = pg_temp.id('incident_o');
select tests.authenticate_as('provider_b');
select is(concat_ws(' ', pg_temp.trust('only', '{blocks_reported}'), pg_temp.trust('only', '{blocked}'), public.ride_block_pair(pg_temp.id('only'), true)), 'false false t',
          'after a second report the panel is about the driver of that one');
select tests.clear_authentication();
select is((select string_agg(split_part(u.email, '@', 1), ' ' order by u.email) from private.ride_pair_blocks b join auth.users u on u.id = b.other where b.actor = tests.uid('provider_b')),
          'driver_o driver_y', 'and so is the block');
delete from private.ride_pair_blocks where actor = tests.uid('provider_b');
select tests.authenticate_as('driver_y');
select is(pg_temp.trust('only', '{blocks_reported}'), 'false', 'for who drives, the pair is with the passenger');
select tests.authenticate_as('provider_b');
select public.ride_block_pair(pg_temp.id('only'), false);
select public.ride_transition(pg_temp.id('only'), 'cancelled', gen_random_uuid());
select tests.clear_authentication();

-- A driver travels too. The restriction is about the person, whatever they were in the incident
select pg_temp.ask('as_rider', 'driver_x');
select pg_temp.drive('as_rider', 'driver_y', 'accepted', 'arriving', 'boarded', 'completed');
select pg_temp.route('way_held', 'client_b', 'Trabalho, Rua Dois 20', -23.65);
select pg_temp.ask('held', 'client_b', now() + interval '13 hours', 'way_held');
select pg_temp.drive('held', 'driver_x', 'accepted');
insert into ids values ('held_van', gen_random_uuid());
select tests.authenticate_as('admin');
do $$ begin
  perform public.admin_save_ride_shuttle_departure(pg_temp.id('held_van'), pg_temp.id('line'), now() + interval '20 hours', 4);
  perform public.admin_designate_shuttle_driver(pg_temp.id('held_van'), tests.uid('driver_x'));
end $$;
select tests.clear_authentication();
select pg_temp.report('incident_r', 'as_rider', 'driver_y');
select pg_temp.restrict('restriction_r', 'incident_r', 'passenger');
select is(pg_temp.state('held'), 'requested -', 'who drives and is restricted as a passenger keeps no trip ahead');
select is((select concat_ws(' ', state, driver_id is null) from private.ride_shuttle_departures where id = pg_temp.id('held_van')), 'open t', 'and no van');
select tests.authenticate_as('driver_y');
select is(pg_temp.accept('held'), 'accepted', 'another driver takes the trip');
select tests.clear_authentication();

-- ================================================================ who interrupts a trip, and what each person reads of it
-- provider_a goes to work with driver_y. The client pays the trip of the first visit, and only hired the service of the second
select tests.make_booking('provider_a', 'client_a', 't-reparo', tstzrange(now() + interval '40 minutes', now() + interval '100 minutes'), 'accepted') as booking \gset
create function pg_temp.visit(p_trip text, p_booking uuid, p_payer text, p_client text) returns void language plpgsql as $$
declare v_quote uuid; v_leg uuid;
begin
  perform tests.authenticate_as('provider_a');
  v_quote := (public.ride_quote(gen_random_uuid(), p_booking, null, jsonb_build_array(jsonb_build_object('origin', 'Saúde', 'destination', 'Jabaquara', 'payer', p_payer))) ->> 'id')::uuid;
  perform public.ride_consent(v_quote, true);
  if p_payer = 'client' then perform tests.authenticate_as(p_client); perform public.ride_consent(v_quote, true); end if;
  perform tests.clear_authentication();
  select l.id into strict v_leg from public.ride_legs l join public.rides r on r.id = l.ride_id where r.quote_id = v_quote;
  insert into ids values (p_trip, v_leg);
end $$;
select pg_temp.visit('visit', :'booking', 'client', 'client_a');
select pg_temp.drive('visit', 'driver_y', 'accepted', 'arriving');
select tests.authenticate_as('client_a');
select is(pg_temp.seen('visit'), 'hidden hidden true', 'who pays follows the trip without the ids of the others, and can still cancel it');
select is(pg_temp.move('visit', 'cancelled'), 'cancelled', 'before the boarding, who pays cancels');
select tests.authenticate_as('provider_a');
select is(pg_temp.seen('visit'), 'me hidden true', 'who travels has the own id');
select tests.authenticate_as('driver_y');
select is(pg_temp.seen('visit'), 'hidden me true', 'and so does who drives');
select tests.authenticate_as('admin');
select is(pg_temp.seen('visit'), 'shown shown true', 'the operation reads both');
select tests.clear_authentication();

select pg_temp.drive('visit', 'driver_y', 'boarded');
select tests.authenticate_as('client_a');
select is(pg_temp.seen('visit'), 'hidden hidden false', 'with the passenger in the car, who pays is not offered to cancel');
select is(pg_temp.move('visit', 'cancelled'), 'refused: invalid_ride_transition', 'and does not interrupt the trip');
select tests.authenticate_as('driver_y');
select is(concat_ws(' ', pg_temp.seen('visit'), pg_temp.move('visit', 'cancelled'), pg_temp.move('visit', 'completed')), 'hidden me true unknown completed', 'the driver does, or finishes it');
select tests.authenticate_as('admin');
select is(concat_ws(' ', pg_temp.seen('visit'), pg_temp.move('visit', 'cancelled')), 'shown shown true unknown', 'and so does the operation');
select tests.authenticate_as('provider_a');
select is(pg_temp.seen('visit'), 'me hidden true', 'and the passenger is offered to');
select is(public.ride_transition(pg_temp.id('visit'), 'cancelled', gen_random_uuid()) ->> 'status', 'unknown', 'who asks to stop: the end waits for the operation');
select tests.clear_authentication();

-- The end of the trip is decided by an administrator who was not part of it. provider_b pays a part of the fare
insert into private.ride_order_plans (leg_id, original_payer, environment) values (pg_temp.id('visit'), tests.uid('client_a'), 'simulation');
with method as (insert into private.ride_method_releases (environment, origin, destination, method, evidence_ref, validity)
    values ('simulation', 'Saúde', 'Jabaquara', 'pix', 'ENSAIO-1', tstzrange(now() - interval '1 day', now() + interval '1 day')) returning id)
insert into private.ride_payment_orders (leg_id, payer, component, method, release_id, amount_cents, extras_cents, commission_cents)
  select pg_temp.id('visit'), tests.uid('provider_b'), 'fare', 'pix', id, 500, 0, 0 from method;
insert into public.admins (user_id) select tests.uid(u) from unnest('{provider_a,client_a,driver_y,provider_b}'::text[]) u;
create function pg_temp.settled_by(p_who text) returns text language plpgsql as $$
declare v text;
begin
  perform tests.authenticate_as(p_who); v := pg_temp.settle('visit', 'completed'); perform tests.clear_authentication();
  return v;
end $$;
select is(pg_temp.settled_by('provider_a'), 'refused: not_allowed', 'the passenger does not decide how the trip ended');
select is(pg_temp.settled_by('driver_y'), 'refused: not_allowed', 'nor the driver');
select is(pg_temp.settled_by('client_a'), 'refused: not_allowed', 'nor who pays');
select is(pg_temp.settled_by('provider_b'), 'refused: not_allowed', 'nor who pays a part');
select is(pg_temp.settled_by('admin'), 'completed', 'another administrator does');
delete from public.admins where user_id in (tests.uid('provider_a'), tests.uid('client_a'), tests.uid('driver_y'), tests.uid('provider_b'));
select tests.authenticate_as('admin');
select public.ride_resolve(pg_temp.id('visit'), 'completed', gen_random_uuid());
select tests.clear_authentication();

select tests.make_booking('provider_a', 'client_b', 't-reparo', tstzrange(now() + interval '4 hours', now() + interval '5 hours'), 'accepted') as booking \gset
select pg_temp.visit('second_visit', :'booking', 'provider', 'client_b');
select pg_temp.drive('second_visit', 'driver_y', 'accepted', 'arriving');
select tests.authenticate_as('client_b');
select is(concat_ws(' ', pg_temp.seen('second_visit'), pg_temp.move('second_visit', 'cancelled')), 'hidden hidden true cancelled', 'who only hired the service cancels before the boarding');
select tests.clear_authentication();
select pg_temp.drive('second_visit', 'driver_y', 'boarded');
select tests.authenticate_as('client_b');
select is(concat_ws(' ', pg_temp.seen('second_visit'), pg_temp.move('second_visit', 'cancelled')), 'hidden hidden false refused: invalid_ride_transition', 'and not after it');
select tests.clear_authentication();
select pg_temp.drive('second_visit', 'driver_y', 'completed');

-- ================================================================ an immediate trip where the nearest driver is called first
insert into private.ride_route_areas (environment, area, boundary, source_ref)
  values ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ENSAIO-1');
select pg_temp.driver('driver_w');
select pg_temp.ask('done_w', 'provider_c');
select pg_temp.drive('done_w', 'driver_w', 'accepted', 'arriving', 'boarded', 'completed');
select pg_temp.report('incident_w', 'done_w', 'provider_c');
select tests.authenticate_as('admin');
do $$ begin
  perform public.admin_set_market_dispatch('sao-paulo', 'proximity');
  perform public.admin_seed_ride_position(tests.uid('driver_w'), -23.611, -46.63);
  perform public.admin_seed_ride_position(tests.uid('driver_y'), -23.612, -46.63);
end $$;
select tests.clear_authentication();
select pg_temp.route('way_n', 'provider_d', 'Trabalho, Rua Dois 20', -23.65);
select pg_temp.ask('near', 'provider_d', null, 'way_n');
select pg_temp.drive('near', 'driver_w', 'accepted');
-- Only the clock: the time of the first search already went by
update private.ride_dispatch_rounds set started_at = statement_timestamp() - interval '10 minutes' where leg_id = pg_temp.id('near');
insert into private.ride_arrival_estimates (leg_id, arrives_at) values (pg_temp.id('near'), now() + interval '6 minutes') on conflict do nothing;
select pg_temp.restrict('restriction_w', 'incident_w', 'driver');
select is(pg_temp.state('near'), 'requested -', 'the trip goes back to the search, with a whole search ahead of it');
-- Two sessions at the same time do not fit in this file, so this keeps the definition itself, without its comments
select ok(regexp_replace(pg_get_functiondef('public.admin_ride_restrict(uuid,text,text,text,integer)'::regprocedure), '--[^\n]*', '', 'g')
  ~ 'from public\.ride_drivers where id=subj for no key update;\s*if found then\s*for v_leg in',
  'the driver is locked before the trips are read, so one accepted at that same moment goes back too');
select is((select concat_ws(' ', r.generation, exists (select from private.ride_arrival_estimates e where e.leg_id = r.leg_id),
    exists (select from public.ride_legs l where l.id = r.leg_id and l.driver_slot is not null),
    exists (select from private.ride_declines d where d.leg_id = r.leg_id and d.driver_id = tests.uid('driver_w')))
  from private.ride_dispatch_rounds r where r.leg_id = pg_temp.id('near')), '2 f f t',
  'it is a new search, without the time and the arrival of the former driver, who is not called for it again');
select tests.authenticate_as('driver_y');
select is(pg_temp.accept('near'), 'accepted', 'and the next nearest driver takes it');
select tests.clear_authentication();
select pg_temp.drive('near', 'driver_y', 'arriving', 'boarded', 'completed');
select tests.authenticate_as('admin');
select public.admin_set_market_dispatch('sao-paulo', 'areas');
select tests.clear_authentication();

-- ================================================================ the trust panel of a trip
create function pg_temp.panel(p_trip text) returns text language sql as $$
  select pg_temp.would(format('select concat_ws('' '', p ->> ''role'', coalesce(p ->> ''cue'', ''-''), coalesce(p ->> ''assistance'', ''-''), p ->> ''can_rate'',
    p ->> ''can_block'', p ->> ''blocked'', coalesce(p ->> ''my_stars'', ''-'')) from public.ride_trust_overview(%L) p', pg_temp.id(p_trip)))$$;
select pg_temp.ask('trust', 'client_a');
select tests.authenticate_as('client_a');
select public.ride_set_access(pg_temp.id('trust'), 'visual', 'none', true);
select is(pg_temp.panel('trust'), 'passenger visual none false false false -', 'the panel opens for the passenger before there is a driver');
select tests.clear_authentication();
select pg_temp.drive('trust', 'driver_y', 'accepted');
select tests.authenticate_as('driver_y');
select is(pg_temp.panel('trust'), 'driver visual none false true false -', 'the driver reads the cue and the help from the moment the trip is accepted');
select tests.authenticate_as('client_a');
select public.ride_set_access(pg_temp.id('trust'), 'visual', 'none', false);
select tests.authenticate_as('driver_y');
select is(pg_temp.panel('trust'), 'driver - none false true false -', 'and the cue only while the passenger shares it');
select tests.authenticate_as('client_a');
select public.ride_set_access(pg_temp.id('trust'), 'visual', 'none', true);
select tests.clear_authentication();
select pg_temp.drive('trust', 'driver_y', 'arriving', 'boarded');
select tests.authenticate_as('driver_y');
select is(pg_temp.panel('trust'), 'driver visual none false true false -', 'the driver reads the cue the passenger shares while the trip goes on');
select tests.clear_authentication();
select pg_temp.drive('trust', 'driver_y', 'completed');
select tests.authenticate_as('client_a');
select public.ride_rate_pair(pg_temp.id('trust'), 5);
select public.ride_block_pair(pg_temp.id('trust'), true);
select is(pg_temp.panel('trust'), 'passenger visual none true true true 5', 'the passenger reads the own stars and the own block');
select is(pg_temp.trust('trust', '{blocks_reported}'), 'false', 'without a report the pair is with who drove');
select public.ride_block_pair(pg_temp.id('trust'), false);
select tests.authenticate_as('driver_y');
select is(pg_temp.panel('trust'), 'driver - - true true false -', 'and the driver neither, nor the cue once the trip is over');
select tests.authenticate_as('client_b');
select is(pg_temp.panel('trust'), 'refused: not_allowed', 'nobody else opens it');
select tests.clear_authentication();

-- ================================================================ a trip for later paid by somebody else
-- client_a pays the trips of the family, and client_b goes to the airport
create function pg_temp.reserve(p_trip text) returns text language sql as $$
  select concat_ws(' | ', p ->> 'state', (p ->> 'pickup_at') is not null, coalesce(p ->> 'airport', '-'), coalesce(p ->> 'terminal', '-'),
    (p ->> 'original_pickup') is not null, coalesce(p ->> 'flight_ref', '-'), coalesce(p #>> '{shift,reason}', '-')) from public.ride_reserve_state(pg_temp.id(p_trip)) p$$;
select tests.authenticate_as('client_a');
insert into ids values ('family', public.ride_create_family('Família de ensaio', 1000000, 'pix', gen_random_uuid()));
select public.ride_invite_member(pg_temp.id('family'), 'client_b@test.local', 'member', 10080, gen_random_uuid()) ->> 'token' as token \gset
select tests.authenticate_as('client_b');
select public.ride_join_account(:'token', true);
insert into ids select 'mandate', (a ->> 'mandate_id')::uuid from jsonb_array_elements(public.ride_my_accounts()) a where (a ->> 'id')::uuid = pg_temp.id('family');
select public.ride_consent((public.ride_quote_sponsored(gen_random_uuid(), now() + interval '9 hours',
  '[{"origin": "Saúde", "destination": "Terminal de ensaio", "payer": "passenger"}]', pg_temp.id('mandate')) ->> 'id')::uuid, true) ->> 'ride_id' as ride \gset
select tests.clear_authentication();
insert into ids select 'airport', id from public.ride_legs where ride_id = :'ride';
select pg_temp.drive('airport', 'driver_y', 'accepted');
select tests.authenticate_as('client_b');
select public.ride_reserve_flight(pg_temp.id('airport'), 'LA3456');
select public.ride_shift_reservation(pg_temp.id('airport'), now() + interval '10 hours', 'flight_delay', gen_random_uuid());
select is(pg_temp.reserve('airport'), 'confirmed | t | Aeroporto de ensaio | Terminal de ensaio | t | LA3456 | flight_delay', 'who travels reads the whole reservation');
select tests.authenticate_as('driver_y');
select is(pg_temp.reserve('airport'), 'confirmed | t | Aeroporto de ensaio | Terminal de ensaio | t | - | flight_delay', 'who drives reads what the trip needs');
select tests.authenticate_as('client_a');
select is(pg_temp.reserve('airport'), 'confirmed | t | - | - | f | - | -', 'who only pays reads the state and the time');
select is(concat_ws(' ', pg_temp.seen('airport'), pg_temp.move('airport', 'cancelled')), 'hidden hidden true cancelled', 'and can still cancel it');
select tests.clear_authentication();

-- ================================================================ the companion follows the trips of who chose them
select tests.authenticate_as('client_a');
select public.ride_invite_companion('provider_b@test.local', '{requested,accepted,arriving,boarded,completed}', false, 60, gen_random_uuid()) ->> 'token' as token \gset
insert into ids values ('dependent', public.ride_register_dependent(pg_temp.id('family'), 'Lia', '13-15', 'parental_authority', gen_random_uuid()));
select tests.authenticate_as('provider_b');
select public.ride_answer_companion(:'token', true);
select tests.authenticate_as('admin');
select public.admin_review_dependent(pg_temp.id('dependent'), true, 'ENSAIO-1', current_date + 90);
select public.admin_set_minor_driver_clearance(tests.uid('driver_y'), 'ENSAIO-1', now() + interval '30 days');
select tests.clear_authentication();
create function pg_temp.told(p_trip text, p_who text) returns text language sql as $$
  select coalesce(string_agg(event, ' ' order by event), 'nothing') from private.ride_passenger_notices where leg_id = pg_temp.id(p_trip) and owner_id = tests.uid(p_who)$$;
select pg_temp.ask('own', 'client_a');
select pg_temp.drive('own', 'driver_y', 'accepted', 'arriving');
select is(pg_temp.told('own', 'provider_b'), 'accepted arriving requested', 'the companion is told of the trip of who chose them');
select tests.authenticate_as('provider_b');
select is(public.ride_companion_progress(tests.uid('client_a')) ->> 'status', 'arriving', 'and follows it');
select tests.clear_authentication();
select pg_temp.drive('own', 'driver_y', 'boarded', 'completed');
select tests.authenticate_as('client_a');
select public.ride_consent((public.ride_quote_for_dependent(gen_random_uuid(), null, '[{"origin": "Saúde", "destination": "Jabaquara", "payer": "passenger"}]',
  pg_temp.id('dependent'), true) ->> 'id')::uuid, true) ->> 'ride_id' as ride \gset
select tests.clear_authentication();
insert into ids select 'minor', id from public.ride_legs where ride_id = :'ride';
select pg_temp.drive('minor', 'driver_y', 'accepted', 'arriving');
select is(concat_ws(' / ', pg_temp.told('minor', 'client_a'), pg_temp.told('minor', 'provider_b')), 'accepted arriving requested / nothing', 'of the trip of a dependent, only the guardian is told');
select tests.authenticate_as('provider_b');
select is(public.ride_companion_progress(tests.uid('client_a')), null, 'and the companion does not follow it');
select tests.authenticate_as('client_a');
select ok(public.ride_guardian_watch(pg_temp.id('minor')) is not null, 'the guardian does');
select tests.clear_authentication();
select pg_temp.drive('minor', 'driver_y', 'cancelled');

-- ================================================================ a block made in Work Easy, and a ride
-- provider_d also drives. client_b blocks them on their page
select pg_temp.driver('provider_d');
select tests.authenticate_as('admin');
select public.ride_validate_capacity(tests.uid('provider_d'), 4, false, false, now() + interval '20 days', 'ENSAIO-1');
select public.admin_designate_shuttle_driver(pg_temp.id('van'), tests.uid('provider_d'));
select tests.authenticate_as('client_b');
select public.block_provider(tests.uid('provider_d'));
select tests.clear_authentication();
select pg_temp.ask('blocked', 'client_b');
select is((select string_agg(split_part(u.email, '@', 1), ' ' order by u.email) from private.ride_driver_offers o join auth.users u on u.id = o.driver_id
  where o.leg_id = pg_temp.id('blocked') and o.state = 'offered'), 'driver_y', 'the trip is offered to the other driver, and not to who is blocked');
select tests.authenticate_as('provider_d');
select is(pg_temp.take('blocked'), 'refused: offer_unavailable', 'who does not take it');
select tests.authenticate_as('driver_y');
select is(pg_temp.take('blocked'), 'accepted', 'the other driver does');
select tests.authenticate_as('client_b');
create function pg_temp.seat() returns text language sql as
  $$select pg_temp.would(format('select public.ride_book_shuttle_seat(%L, 1, 1500, gen_random_uuid()) ->> ''state''', pg_temp.id('van')))$$;
select is(pg_temp.seat(), 'refused: ride_pair_unavailable', 'the van they drive is not for who blocked them');
select tests.authenticate_as('client_a');
select is(pg_temp.seat(), 'confirmed', 'and is for the others');
select tests.authenticate_as('client_b');
select public.ride_transition(pg_temp.id('blocked'), 'cancelled', gen_random_uuid());
select public.unblock_user(tests.uid('provider_d'));
select tests.clear_authentication();
select pg_temp.ask('unblocked', 'client_b');
select pg_temp.drive('unblocked', 'provider_d', 'accepted');
select is(pg_temp.state('unblocked'), 'accepted provider_d', 'without the block the two travel together');
select tests.authenticate_as('client_b');
select public.block_provider(tests.uid('provider_d'));
select tests.clear_authentication();
select pg_temp.drive('unblocked', 'provider_d', 'arriving', 'boarded', 'completed');
select is(pg_temp.state('unblocked'), 'completed provider_d', 'and a trip already accepted goes on after a block');

-- provider_d, who drives, also travels. The decision is about the person, whichever side of the trip it came from
select pg_temp.ask('hers', 'client_a', now() + interval '25 minutes');
select pg_temp.drive('hers', 'provider_d', 'accepted');
select pg_temp.ask('as_passenger', 'provider_d');
select pg_temp.drive('as_passenger', 'driver_y', 'accepted', 'arriving', 'boarded', 'completed');
select pg_temp.report('incident_d', 'as_passenger', 'driver_y');
select pg_temp.restrict('restriction_d', 'incident_d', 'passenger');
select is(pg_temp.state('hers'), 'requested -', 'who also drives gives back the trips they had accepted to drive');
select tests.authenticate_as('driver_y');
select is(pg_temp.accept('hers'), 'accepted', 'and another driver takes them');
select tests.clear_authentication();

-- ================================================================ the real network: the files of a driver, and the same restriction
-- A project with rehearsed trips does not become real; here it does only to keep the two networks in one file
set local session_replication_role = replica;
update private.ride_deployment set environment = 'live';
set local session_replication_role = origin;
do $$ begin
  update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true, monetization_enabled = true where environment = 'live';
  insert into private.ride_area_authorizations (area, legal_ref, privacy_ref, ops_ref, until_at, quote_enabled, dispatch_enabled, monetization_enabled)
    select a, 'DOC-1', 'DOC-1', 'DOC-1', now() + interval '6 days', true, true, true from unnest('{Saúde,Jabaquara}'::text[]) a;
  insert into private.ride_approach_routes (environment, origin_area, destination_area, minutes, reference, valid_until)
    select 'live', a, b, 3, 'DOC-1', now() + interval '6 days' from unnest('{Saúde,Jabaquara}'::text[]) a, unnest('{Saúde,Jabaquara}'::text[]) b;
  insert into private.ride_tariffs (environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
    values ('live', now() - interval '1 day', 500, 200, 40, 1200, 1000);
  insert into private.ride_receipt_policy values ('live', 'DOC-1', 7, true, now() + interval '6 days');
  insert into private.ride_dossier_policy (approval_ref, privacy_version, until_at, retention_days) values ('DOC-1', 'v1', now() + interval '6 days', 7);
  update private.ride_signal_settings set location_enabled = true;
end $$;
-- A driver whose files were read and approved, on duty in the area
create function pg_temp.live_driver(p_who text, p_plate text) returns void language plpgsql as $$
declare v_dossier uuid;
begin
  perform tests.authenticate_as(p_who); perform public.ride_apply_driver('compact');
  v_dossier := public.ride_begin_dossier('Nome Fictício', p_plate, 'Sedã de Ensaio', 'ENSAIO-' || p_plate, 'v1');
  perform tests.clear_authentication();
  insert into storage.objects (bucket_id, name) select 'ride-driver-files', tests.uid(p_who) || '/' || v_dossier || '/' || kind || '-' || gen_random_uuid() || '.jpg'
    from unnest('{driver_photo,vehicle_photo,driver_license,municipal_permit,vehicle_license,vehicle_certificate,insurance}'::text[]) kind;
  insert into ids select p_who || '.' || k.kind, public.ride_dossier_attach(tests.uid(p_who), v_dossier, k.kind, o.name) from storage.objects o,
    lateral (select split_part(split_part(o.name, '/', 3), '-', 1) as kind) k where o.bucket_id = 'ride-driver-files' and split_part(o.name, '/', 2) = v_dossier::text;
  perform tests.authenticate_as(p_who); perform public.ride_submit_dossier(v_dossier);
  perform tests.authenticate_as('admin'); perform public.ride_decide_dossier(v_dossier, true, current_date + 20, current_date + 20, current_date + 20, '');
  perform tests.authenticate_as(p_who); perform public.ride_configure_shift('Saúde', now(), now() + interval '11 hours'); perform public.ride_set_online(true);
  perform tests.clear_authentication();
end $$;
select pg_temp.live_driver('driver_l', 'AAA0A01');
select pg_temp.live_driver('driver_m', 'BBB0B02');
create function pg_temp.opens(p_file text, p_trip text default null) returns boolean language sql as
  $$select public.ride_dossier_file_path(pg_temp.id(p_file), pg_temp.id(p_trip)) is not null$$;
create function pg_temp.opened() returns int language sql security definer as
  $$select count(*)::int from public.audit_log where at = now() and action = 'document.viewed' and entity = 'ride_dossier_file'$$;

select pg_temp.route('way_live', 'client_a', 'Trabalho, Rua Dois 20', -23.65);
select pg_temp.ask('live', 'client_a', null, 'way_live');
select pg_temp.drive('live', 'driver_l', 'accepted');
select tests.authenticate_as('driver_l');
select is(pg_temp.opens('driver_l.driver_license'), true, 'the driver opens the own file');
select tests.authenticate_as('client_a');
select is(pg_temp.opens('driver_l.driver_photo', 'live'), true, 'the passenger opens the photo of who drives the trip');
select is(pg_temp.opens('driver_l.driver_license'), false, 'and no other file');
select tests.authenticate_as('client_b');
select is(pg_temp.opens('driver_l.driver_photo', 'live'), false, 'nobody else opens the photo');
select tests.clear_authentication();
select is(pg_temp.opened(), 0, 'none of it is a review');
select tests.authenticate_as('admin');
select is(pg_temp.opens('driver_l.driver_license'), true, 'the administrator opens the licence');
select tests.clear_authentication();
select is((select concat_ws(' ', actor_id = tests.uid('admin'), entity_id = pg_temp.id('driver_l.driver_license')::text, data ->> 'driver_id' = tests.uid('driver_l')::text, data ->> 'kind')
  from log where action = 'document.viewed' and entity = 'ride_dossier_file'), 't t t driver_license', 'and one line says who opened which file of whom');

select pg_temp.drive('live', 'driver_l', 'arriving', 'boarded', 'completed');
select pg_temp.route('way_next', 'client_a', 'Clínica, Rua Cinco 50', -23.65);
select pg_temp.ask('live_next', 'client_a', now() + interval '29 minutes', 'way_next');
select pg_temp.drive('live_next', 'driver_l', 'accepted');
select pg_temp.report('live_incident', 'live', 'client_a');
select pg_temp.restrict('live_restriction', 'live_incident', 'driver');
select is(pg_temp.state('live_next'), 'requested -', 'the trip accepted by a restricted driver goes back to the search');
select tests.authenticate_as('driver_l');
select is(pg_temp.take('live_next'), 'refused: offer_unavailable', 'and not to that driver');
select tests.clear_authentication();
select pg_temp.drive('live_next', 'driver_m', 'accepted', 'arriving', 'boarded', 'completed');
select is(pg_temp.state('live_next'), 'completed driver_m', 'another driver makes the trip');

-- What only the server calls: the alert that reached a phone, and the charge of a trip
insert into private.ride_devices (driver_id, transport, token, expires_at) values (tests.uid('driver_m'), 'android', 'ficticio-ficticio-ficticio', now() + interval '1 hour');
insert into ids select 'phone_m', id from private.ride_devices where driver_id = tests.uid('driver_m');
insert into private.ride_push_attempts (leg_id, device_id, attempts, leased_until) values (pg_temp.id('live_next'), pg_temp.id('phone_m'), 2, now());
create function pg_temp.reached(p_attempt int) returns boolean language plpgsql as $$
begin
  perform tests.authenticate_service();
  perform public.ack_ride_alert(pg_temp.id('live_next'), pg_temp.id('phone_m'), p_attempt);
  perform tests.clear_authentication();
  return (select delivered from private.ride_push_attempts where device_id = pg_temp.id('phone_m'));
end $$;
select is(array[pg_temp.reached(1), pg_temp.reached(2)], '{f,t}', 'an alert counts as delivered by the attempt that is open, not by an older one');
insert into private.ride_live_charges (leg_id, payer_id, customer_ref, wallet, contract_ref, amount_cents, driver_cents, extras_cents, external_id)
  values (pg_temp.id('live_next'), tests.uid('client_a'), 'cus_ficticio', gen_random_uuid(), 'DOC-1', 3000, 2700, 0, 'pay_ficticio');
select tests.authenticate_service();
select is(public.ride_live_find_charge(pg_temp.id('live_next')) - 'wallet',
          jsonb_build_object('leg_id', pg_temp.id('live_next'), 'customer', 'cus_ficticio', 'amount_cents', 3000, 'driver_cents', 2700, 'extras_cents', 0, 'payment_id', 'pay_ficticio', 'create', false),
          'the server reads the charge that exists, and that it is not to be made again');
select tests.clear_authentication();

select * from finish();
rollback;
