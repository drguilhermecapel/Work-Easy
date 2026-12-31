-- Rides, the trip and the safety desk: what a decision of the desk stops, what each person reads of a trip, and who works
-- on an incident.
--
--   1 and 2   a restriction decided by the desk also holds for the trips and van departures the person had already taken as a
--             driver, whatever the part they had in the incident;
--   1 and 3   with the passenger in the car, only the passenger, the driver or the operation interrupts the trip;
--   3 to 7    who pays, who hired the service, the driver of a later trip and a companion read what their part needs;
--   8 and 9   a party to an incident does not work on its case and does not decide its appeal;
--   10        opening a file of a driver's dossier leaves a record;
--   11        a block made in Work Easy also holds when a ride is offered.
--
-- A trip already on the way is never stopped by these rules: the desk acts on it by the case. No table changes, nobody's
-- data is erased, and each function takes its locks in the same order as before.

-- 1 --------------------------------------------------------------------------
-- The trip itself (private.ride_base_command). Three rules:
--   * a trip does not start while the driver or the passenger is under a restriction of the safety desk, as already happens
--     with a driver whose approval ended. What was already on the way goes on;
--   * after the boarding, who only pays or hired the service no longer interrupts the trip: the passenger, the driver and
--     the operation do. Before the boarding nothing changes for them;
--   * a trip with an unknown end is closed by an administrator who was not part of it, nor pays a part of its fare.
create or replace function private.ride_base_command(p_leg uuid, p_action text, p_key uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid(); l public.ride_legs; r public.rides; e private.ride_events;
  v_target text; v_participant boolean; v_driver boolean; v_admin boolean := public.is_admin();
begin
  if v_uid is null or p_leg is null or p_action is null or p_key is null or
     not exists(select from public.profiles where id=v_uid and deleted_at is null) then raise exception 'not_allowed'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || p_key::text,0));
  select * into e from private.ride_events where actor_id=v_uid and operation_key=p_key;
  if found then
    if e.leg_id<>p_leg or e.action<>p_action then raise exception 'idempotency_conflict'; end if;
    return jsonb_build_object('id',e.leg_id,'status',e.to_status,'replayed',true);
  end if;
  -- Cross-domain operations lock a provider before its driver record and the leg.
  if p_action in ('accept_offer','decline_offer') then
    perform private.require_ride_feature('dispatch');
  end if;
  if p_action in ('accept_offer','decline_offer') then
    -- Serialize against cancellation or replacement of the associated service.
    perform pg_advisory_xact_lock(hashtextextended('ride-passenger:'||ride.passenger_id::text,0))
      from public.rides ride join public.ride_legs candidate on candidate.ride_id=ride.id where candidate.id=p_leg and ride.booking_id is not null;
    perform b.id from public.ride_legs candidate join public.rides ride on ride.id=candidate.ride_id
      join public.bookings b on b.id=ride.booking_id or b.id=candidate.next_booking_id
      where candidate.id=p_leg order by b.id for share of b;
  end if;
  if p_action in ('accept_offer','decline_offer','arriving','boarded') then
    perform 1 from public.providers where id=v_uid for no key update;
    perform 1 from public.ride_drivers where id=v_uid for update;
  end if;
  select * into l from public.ride_legs where id=p_leg and environment=private.ride_env() for update;
  if not found then raise exception 'not_allowed'; end if;
  select * into strict r from public.rides where id=l.ride_id;
  v_driver:=l.driver_id is not distinct from v_uid;
  v_participant:=v_uid=r.passenger_id or v_uid=l.payer_id or exists(select from public.bookings b where b.id=r.booking_id and b.client_id=v_uid);
  v_target:=p_action;
  case p_action
    when 'accept_offer','decline_offer' then
      if not private.ride_offer_eligible(v_uid,l) then raise exception 'offer_unavailable'; end if;
      if p_action='decline_offer' then
        insert into private.ride_declines values(l.id,v_uid) on conflict do nothing;
        v_target:=l.status;
      else
        v_target:='accepted';
        update public.ride_legs set driver_id=v_uid,driver_slot=(select p.driver_slot from private.ride_approach_plan(v_uid,l) p) where id=l.id;
      end if;
    when 'arriving','boarded' then
      if not v_driver or not ((l.status='accepted' and p_action='arriving') or (l.status='arriving' and p_action='boarded'))
         or l.pickup_at>now()+interval '30 minutes' or not private.ride_driver_valid(v_uid,private.market_date(now(),'sao-paulo')) then
        raise exception 'invalid_ride_transition';
      end if;
      -- A decision of the safety desk stops a trip that has not started, like a lost approval does.
      if p_action='arriving' and (private.ride_person_restricted(v_uid,l.environment) or private.ride_person_restricted(r.passenger_id,l.environment)) then
        raise exception 'ride_pair_unavailable'; end if;
      if exists(select from public.ride_legs where id<>l.id and driver_id=v_uid and status in ('arriving','boarded','unknown')) then
        raise exception 'driver_has_active_ride'; end if;
      if p_action='boarded' and exists(select from public.ride_legs where ride_id=r.id and seq<l.seq and status not in ('completed','cancelled')) then
        raise exception 'previous_leg_open'; end if;
    when 'completed' then
      if not v_driver or l.status<>'boarded' then raise exception 'invalid_ride_transition'; end if;
    when 'cancelled' then
      if not (v_driver or v_participant or v_admin) or l.status not in ('requested','accepted','arriving','boarded')
         -- With the passenger in the car, who pays or hired the service no longer interrupts the trip.
         or (l.status='boarded' and not (v_driver or v_admin or v_uid=r.passenger_id)) then
        raise exception 'invalid_ride_transition'; end if;
      if l.status='boarded' then v_target:='unknown'; end if;
    when 'unknown' then
      if not (v_driver or v_admin) or l.status not in ('accepted','arriving','boarded') then raise exception 'invalid_ride_transition'; end if;
    when 'resolve_completed','resolve_cancelled' then
      if not v_admin or v_driver or v_participant or l.status<>'unknown'
         -- The end of the trip decides the charge of who pays a part of the fare too.
         or exists(select from private.ride_payment_orders o where o.leg_id=l.id and o.payer=v_uid) then raise exception 'not_allowed'; end if;
      v_target:=substr(p_action,9);
    else raise exception 'invalid_ride_transition';
  end case;
  if l.status<>v_target then update public.ride_legs set status=v_target,updated_at=now() where id=l.id; end if;
  insert into private.ride_events(actor_id,operation_key,leg_id,action,from_status,to_status)
    values(v_uid,p_key,l.id,p_action,l.status,v_target);
  return jsonb_build_object('id',l.id,'status',v_target,'replayed',false);
end $$;

-- 2 --------------------------------------------------------------------------
-- The restriction (public.admin_ride_restrict). It is written in the audit trail, and it takes effect on what the person had
-- accepted to drive and not started, whether the incident was as a driver or as a passenger: those trips go back to the
-- search, and the van departures still ahead wait for another driver.
-- A trip that cannot change hands, as one that already has a payment, stays where it is and does not start (section 1); the
-- audit trail names it and the cause, for the operation to solve. The same decision sent again answers the same id and does
-- nothing else.
create or replace function public.admin_ride_restrict(p_protocol uuid, p_subject text, p_reason text, p_evidence text, p_days integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare op uuid:=private.safety_operator(); c private.ride_support_cases; subj uuid; result uuid; v_leg uuid; v_departure uuid;
begin
 select * into c from private.ride_support_cases where protocol=p_protocol and environment=private.ride_env();
 if c.claimed_by is distinct from op or c.resolved_at is not null or p_subject is null or p_subject not in ('driver','passenger')
   or p_days is null or p_days not between 1 and 30 or p_reason is null or p_reason not in ('identity','safety','conduct','qualification')
   or p_evidence is null or p_evidence !~ '^[A-Za-z0-9_-]{4,80}$' then raise exception 'not_allowed'; end if;
 select case when p_subject='driver' then d.incident_driver else d.incident_passenger end into subj from private.ride_case_details d where d.protocol=p_protocol;
 if subj is null or subj=op or not exists(select from private.ride_case_details d where d.protocol=p_protocol and d.category in ('accident','emergency','discrimination','harassment')) then raise exception 'not_allowed'; end if;
 insert into private.ride_restrictions(subject,environment,protocol,decided_by,reason,proof_ref,until_at,appeal_until)
   values(subj,c.environment,p_protocol,op,p_reason,p_evidence,now()+make_interval(days=>p_days),now()+interval '30 days')
   on conflict(subject,protocol) do nothing returning id into result;
 if result is null then select id into result from private.ride_restrictions where subject=subj and protocol=p_protocol and reason=p_reason and proof_ref=p_evidence;
   if result is null then raise exception 'idempotency_conflict'; end if;
   return result; end if;
 perform private.audit('ride.restricted','ride_restrictions',result::text,jsonb_build_object('subject',p_subject,'reason',p_reason,'days',p_days,'environment',c.environment));
 -- The trips the person has not started to drive go back to the search, as when a driver gives one back. One that cannot
 -- change hands stays, does not start, is written down for the operation, and never undoes the decision of the desk.
 -- "no key": whoever is giving a trip back at the same time writes a line that refers to the driver, and does not wait for this one.
 perform 1 from public.ride_drivers where id=subj for no key update;
 if found then
   for v_leg in select l.id from public.ride_legs l where l.driver_id=subj and l.environment=c.environment and l.status='accepted' order by l.id for update loop
     begin
       insert into private.ride_events(actor_id,operation_key,leg_id,action,from_status,to_status)
         values(op,gen_random_uuid(),v_leg,'reservation_restricted','accepted','requested');
       insert into private.ride_declines values(v_leg,subj) on conflict do nothing;
       update private.ride_amendments set status='superseded' where leg_id=v_leg and status='pending';
       -- started_at: an immediate trip gets a whole search window again.
       update private.ride_dispatch_rounds set generation=generation+1,status='waiting',next_scan=now(),started_at=now() where leg_id=v_leg;
       update public.ride_legs set driver_id=null,driver_slot=null,status='requested',updated_at=now() where id=v_leg;
       delete from private.ride_arrival_estimates where leg_id=v_leg;
     exception when raise_exception or integrity_constraint_violation then
       perform private.audit('ride.restricted_trip_kept','ride_legs',v_leg::text,jsonb_build_object('restriction',result,'cause',sqlerrm,'environment',c.environment));
     end;
   end loop;
   -- The operation designates another driver for the van departures still ahead. One that already left keeps who is driving it,
   -- with the list of passengers, and is marked as departed in that name: the desk acts on it by the case, as on any trip on the way.
   for v_departure in update private.ride_shuttle_departures d set driver_id=null from private.ride_shuttle_lines n
     where n.id=d.line_id and n.environment=c.environment and d.driver_id=subj and d.state='open' and d.departs_at>now() returning d.id loop
     perform private.audit('ride.shuttle_driver_designated','ride_shuttle_departures',v_departure::text,
       jsonb_build_object('driver',null,'previous',subj,'restriction',result,'environment',c.environment));
   end loop;
 end if;
 return result;
end $$;

-- 3 --------------------------------------------------------------------------
-- The dashboard (public.ride_dashboard_before_waves). It offers to cancel only when section 1 accepts it. The identifier of
-- the passenger goes to the passenger and to the operation, and the one of the driver to the driver and to the operation:
-- the screens only compare it with the person signed in. What each one may know of the other has its own functions.
-- A driver reads here the restrictions of the safety desk, with the reason and the term to appeal: section 2 takes them off
-- the trips that did not start, so the panel of a trip (section 5) may have none to show it.
create or replace function public.ride_dashboard_before_waves()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid:=auth.uid(); v_env text:=private.ride_env(); f private.ride_network;
  v_admin boolean:=public.is_admin(); v_driver jsonb; v_reviews jsonb; v_rides jsonb; v_quotes jsonb; v_offers jsonb; v_areas jsonb; v_extras jsonb;
begin
  if v_uid is null or not exists(select from public.profiles where id=v_uid and deleted_at is null) then raise exception 'not_allowed'; end if;
  select * into strict f from private.ride_network where environment=v_env;
  select jsonb_build_object('status',d.status,'online',d.online,'vehicle',d.vehicle,'valid_until',d.valid_until,
      'shifts',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'area',s.area,'starts_at',lower(s.period),'ends_at',upper(s.period)) order by lower(s.period))
        from private.ride_driver_shifts s where s.driver_id=d.id and upper(s.period)>now()),'[]'),
      'restrictions',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'reason',s.reason,'until',s.until_at,'appeal_until',s.appeal_until,'state',s.appeal_state) order by s.notified_at desc)
        from private.ride_restrictions s where s.subject=d.id and s.environment=v_env and (s.until_at>now() or s.reviewed_at>now()-interval '7 days')),'[]'))
    into v_driver from public.ride_drivers d where d.id=v_uid and d.environment=v_env;
  if v_admin then
    select jsonb_agg(jsonb_build_object('driver_id',d.id,'vehicle',d.vehicle,'status',d.status,'valid_until',d.valid_until) order by d.updated_at desc)
      into v_reviews from (select * from public.ride_drivers where environment=v_env and private.ride_active_user(id) order by updated_at desc limit 100) d;
  end if;
  if f.module_enabled then
    select jsonb_agg(jsonb_build_object('code',code,'label',label,'cents',cents) order by code) into v_extras
      from private.ride_extra_prices where tariff_id=(select id from private.ride_tariffs where environment=v_env
        and valid_from<=now() order by valid_from desc limit 1);
    select jsonb_agg(area order by area) into v_areas from
      (select origin as area from private.ride_routes where environment=v_env
       union select destination from private.ride_routes where environment=v_env
       union select area from private.ride_area_authorizations where v_env='live') a where private.ride_area_allowed(v_env,area,'quote');
  end if;
  select jsonb_agg(private.ride_quote_view(q::private.ride_quotes,v_uid) order by created_at desc) into v_quotes from
    (select q1.* from private.ride_quotes q1 where q1.environment=v_env and v_uid=any(q1.required_users)
      order by q1.created_at desc limit 50) q;
  select jsonb_agg(jsonb_build_object('leg_id',l.id,'origin',l.origin,'destination',l.destination,'pickup_at',l.pickup_at,
    'duration_minutes',l.duration_minutes,'approach_minutes',private.ride_approach_minutes(v_uid,l::public.ride_legs),'driver_cents',l.driver_cents) order by l.pickup_at,private.ride_approach_minutes(v_uid,l::public.ride_legs)) into v_offers
    from (select l1.* from public.ride_legs l1 where l1.status='requested' and private.ride_offer_eligible(v_uid,l1) order by l1.pickup_at limit 50) l;
  select jsonb_agg(jsonb_build_object('id',r.id,'booking_id',r.booking_id,'passenger_id',case when v_admin or r.passenger_id=v_uid then r.passenger_id end,
    'scheduled_at',r.scheduled_at,'kind',case when r.scheduled_at is null then 'instant' else 'scheduled' end,
    'environment',r.environment,'in_my_journeys',(r.passenger_id=v_uid or exists(select from public.bookings b where b.id=r.booking_id and b.client_id=v_uid)
     or exists(select from public.ride_legs pay where pay.ride_id=r.id and pay.payer_id=v_uid)),'status',summary.status,'legs',summary.legs) order by r.created_at desc) into v_rides
  from (select r1.* from public.rides r1 where r1.environment=v_env and
    (v_admin or v_uid=r1.passenger_id or exists(select from public.bookings b where b.id=r1.booking_id and b.client_id=v_uid)
     or exists(select from public.ride_legs l where l.ride_id=r1.id and (l.payer_id=v_uid or l.driver_id=v_uid)))
    order by r1.created_at desc limit 100) r
  cross join lateral (
    select case when count(*) filter(where l.status='unknown')>0 then 'unknown'
      when bool_and(l.status='cancelled') then 'cancelled' when bool_and(l.status in ('completed','cancelled')) then 'completed'
      else (array_agg(l.status order by l.seq) filter(where l.status not in ('completed','cancelled')))[1] end status,
      jsonb_agg(jsonb_build_object('id',l.id,'seq',l.seq,'revision',l.revision,'status',l.status,'driver_id',case when v_admin or l.driver_id=v_uid then l.driver_id end,
      'origin',case when rights.see_route then l.origin else 'Reservado ao passageiro' end,
      'destination',case when rights.see_route then l.destination else 'Reservado ao passageiro' end,
      'pickup_at',l.pickup_at,'duration_minutes',l.duration_minutes,
      'fare_cents',case when rights.see_price then l.fare_cents end,'limit_cents',case when rights.see_price then l.fare_cents end,
      'extras_cents',case when rights.see_price then l.extras_cents end,
      'fee_cents',case when v_admin or l.driver_id=v_uid then l.fee_cents end,'driver_cents',case when v_admin or l.driver_id=v_uid then l.driver_cents end,
      'payer',case when r.booking_id is null then 'passenger' when l.payer_id=r.passenger_id then 'provider' else 'client' end,
      'next_booking_id',case when r.passenger_id=v_uid then l.next_booking_id end,
      'can_requote',f.module_enabled and f.quote_enabled and l.status='cancelled' and (v_uid=r.passenger_id or rights.is_client)
       and not exists(select from public.ride_legs next_leg where next_leg.replaces_id=l.id)
       and (r.booking_id is null or exists(select from public.bookings b where b.id=r.booking_id and b.status in ('accepted','paid','in_progress'))
         or private.ride_rescuable_return(r.booking_id,l.id)),
      'can_view_driver_identity',r.environment='live' and v_uid=r.passenger_id and l.driver_id is not null and l.status in ('accepted','arriving','boarded'),
      'can_cancel',l.status in ('requested','accepted','arriving','boarded') and
          (v_admin or l.driver_id=v_uid or r.passenger_id=v_uid or (l.status<>'boarded' and (l.payer_id=v_uid or rights.is_client)))) order by l.seq,l.revision) legs
    from public.ride_legs l cross join lateral (select
      (v_admin or l.driver_id=v_uid or r.passenger_id=v_uid) as see_route,
      (v_admin or l.driver_id=v_uid or l.payer_id=v_uid) as see_price,
      exists(select from public.bookings b where b.id=r.booking_id and b.client_id=v_uid) as is_client) rights
    where l.ride_id=r.id and (v_admin or r.passenger_id=v_uid or rights.is_client or l.driver_id=v_uid or l.payer_id=v_uid)
  ) summary;
  return jsonb_build_object('enabled',f.module_enabled,'simulation',v_env='simulation','quote_enabled',f.module_enabled and f.quote_enabled,
    'dispatch_enabled',f.module_enabled and f.dispatch_enabled and f.quote_enabled,'areas',coalesce(v_areas,'[]'),'extra_options',coalesce(v_extras,'[]'),'driver',v_driver,
    'rides',coalesce(v_rides,'[]'),'offers',coalesce(v_offers,'[]'),'quotes',coalesce(v_quotes,'[]'),'reviews',coalesce(v_reviews,'[]'));
end $$;

-- 4 --------------------------------------------------------------------------
-- A change of route (public.ride_amendment_state). The driver of a trip for later reads the areas until 30 minutes before the
-- pickup, and the addresses and stops from then on: the same moment of the route itself (private.ride_driver_navigation_scheduled).
create or replace function public.ride_amendment_state(p_leg uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare actor uuid:=auth.uid();l public.ride_legs;r public.rides;ride_client boolean; anchor jsonb; revisions jsonb;
begin
 if not private.ride_active_user(actor) then raise exception 'not_allowed'; end if;
 select * into l from public.ride_legs where id=p_leg and environment=private.ride_env();
 if not found then raise exception 'not_allowed'; end if;
 select * into strict r from public.rides where id=l.ride_id;
 ride_client:=exists(select from public.bookings where id=r.booking_id and client_id=actor);
 if not (actor=r.passenger_id or actor=l.payer_id or l.driver_id is not distinct from actor or ride_client) then raise exception 'not_allowed'; end if;
 if actor=r.passenger_id and l.status in ('requested','accepted','arriving','boarded') then
   select m.anchor into anchor from private.ride_revision_meter(l) m;
 end if;
 select jsonb_agg(jsonb_build_object('id',a.id,'status',case when a.status='pending' and (a.expires_at<=now() or l.status<>a.old_state
       or a.assigned_driver is distinct from l.driver_id or a.old_quote<>coalesce(l.source_quote_id,r.quote_id)) then 'expired' else a.status end,
   'expires_at',a.expires_at,'pickup_at',a.pickup_at,'created_at',a.created_at,'old_cents',case when actor=l.payer_id then a.old_fare end,
   'fare_cents',case when actor=l.payer_id then a.fare end,'driver_cents',case when a.assigned_driver=actor then a.driver_net end,
   'accepted_by_me',exists(select from private.ride_amendment_decisions d where d.change_id=a.id and d.actor_id=actor and d.accepted),
   'may_decide',actor=any(a.required_users),'is_current',coalesce(l.source_quote_id=a.new_quote,false),
   'previous_destination',case when actor=r.passenger_id or (actor=a.assigned_driver and l.driver_id=actor and l.status in('accepted','arriving','boarded') and not private.ride_driver_navigation_scheduled(l.status,l.pickup_at))
       or (ride_client and l.service_endpoint='destination') then previous.destination->>'label'
       when actor=a.assigned_driver and l.driver_id=actor and l.status='accepted' then (select c.destination_area from private.ride_route_cases c where c.id=a.old_route_id) end,
   'consumed_variable_cents',case when actor=l.payer_id then round(a.consumed_meters::numeric*t.km_cents/1000)::int+a.consumed_minutes*t.minute_cents end,
   'remaining_minutes',case when actor=r.passenger_id or actor=a.assigned_driver then a.remaining_minutes end,
   'destination',case when actor=r.passenger_id or (actor=a.assigned_driver and l.driver_id=actor and l.status in('accepted','arriving','boarded') and not private.ride_driver_navigation_scheduled(l.status,l.pickup_at))
       or (ride_client and l.service_endpoint='destination') then pt.destination->>'label'
       when actor=a.assigned_driver and l.driver_id=actor and l.status='accepted' then (select c.destination_area from private.ride_route_cases c where c.id=a.route_id) end,
   'stops',case when actor=r.passenger_id or (actor=a.assigned_driver and l.driver_id=actor and l.status in('accepted','arriving','boarded') and not private.ride_driver_navigation_scheduled(l.status,l.pickup_at))
      then (select jsonb_agg(stop->>'label' order by ord) from jsonb_array_elements(pt.stops) with ordinality e(stop,ord)) end) order by a.created_at desc)
 into revisions from (select * from private.ride_amendments where leg_id=p_leg order by created_at desc limit 20) a
 left join private.ride_route_points pt on pt.route_id=a.route_id and pt.delete_by>now()
 left join private.ride_route_points previous on previous.route_id=a.old_route_id and previous.delete_by>now()
 join private.ride_tariffs t on t.id=l.tariff_id;
 return jsonb_build_object('can_propose',actor=r.passenger_id and l.status in ('requested','accepted','arriving','boarded'),
   'can_reschedule',actor=r.passenger_id and l.status in ('requested','accepted'),'anchor',anchor,
   'origin_area',case when actor=r.passenger_id then l.origin end,'destination_area',case when actor=r.passenger_id then l.destination end,
   'current_cents',case when actor=l.payer_id then l.fare_cents end,'status',l.status,'changes',coalesce(revisions,'[]'));
end $$;

-- 5 --------------------------------------------------------------------------
-- The trust panel of a trip (public.ride_trust_overview) and the block made there (public.ride_block_pair). The panel answers
-- again: a variable had the name of a column of the block it reads. The cue and the help the passenger asked for go to the
-- driver only while the trip is theirs to do. A restriction hands the trip to somebody else: the block stays about the driver
-- the passenger reported, and blocks_reported says so when that driver no longer has the trip.
create or replace function public.ride_trust_overview(p_leg uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare l public.ride_legs:=private.safety_leg(p_leg,array['passenger','driver']); passenger uuid; p private.ride_access_preferences; role text;v_other uuid;
begin
 select passenger_id into passenger from public.rides where id=l.ride_id;
 role:=case when auth.uid()=passenger then 'passenger' else 'driver' end;
 v_other:=case when role='driver' then passenger else coalesce((select d.incident_driver from private.ride_case_details d
   where d.leg=l.id and d.reporter=passenger and d.incident_driver is not null order by d.opened desc limit 1),l.driver_id) end;
 select * into p from private.ride_access_preferences where leg=l.id;
 return jsonb_build_object('role',role,'can_rate',l.status='completed' and v_other is not null,'my_stars',(select stars from private.ride_directional_ratings where leg=l.id and direction=role),
 'can_block',v_other is not null,'blocked',exists(select from private.ride_pair_blocks b where b.actor=auth.uid() and b.other=v_other),
 'blocks_reported',role='passenger' and v_other is distinct from l.driver_id,
 -- The driver reads what helps the passenger only while the trip is theirs to do
 'cue',case when role='passenger' or (p.share_cue and l.status in ('accepted','arriving','boarded')) then p.cue end,
 'assistance',case when role='passenger' or l.status in ('accepted','arriving','boarded') then p.assistance end,'sharing',p.share_cue,
 'restrictions',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'reason',s.reason,'until',s.until_at,'appeal_until',s.appeal_until,'state',s.appeal_state)) from private.ride_restrictions s
   where s.subject=auth.uid() and s.environment=l.environment and (s.until_at>now() or s.reviewed_at>now()-interval '7 days')),'[]'));
end $$;

create or replace function public.ride_block_pair(p_leg uuid, p_enable boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare l public.ride_legs:=private.safety_leg(p_leg,array['passenger','driver']); counterpart uuid; passenger uuid;
begin
 select passenger_id into passenger from public.rides where id=l.ride_id;
 -- The same person the panel above offers to block
 counterpart:=case when auth.uid()=passenger then coalesce((select d.incident_driver from private.ride_case_details d
   where d.leg=l.id and d.reporter=passenger and d.incident_driver is not null order by d.opened desc limit 1),l.driver_id) else passenger end;
 if counterpart is null or p_enable is null then raise exception 'not_allowed'; end if;
 perform pg_advisory_xact_lock(hashtextextended(least(counterpart,auth.uid())::text||greatest(counterpart,auth.uid())::text,0));
 if p_enable then insert into private.ride_pair_blocks(actor,other,leg) values(auth.uid(),counterpart,l.id) on conflict do nothing;
 else delete from private.ride_pair_blocks where actor=auth.uid() and private.ride_pair_blocks.other=counterpart; end if;
 return p_enable;
end $$;

-- 6 --------------------------------------------------------------------------
-- The state of a scheduled trip (private.ride_reserve_state_before_rebook_cap). Who only pays follows the state and the time.
-- The airport, the terminal and the changes tell the route, and the route belongs to who travels and to who drives.
create or replace function private.ride_reserve_state_before_rebook_cap(p_leg uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid:=auth.uid(); l public.ride_legs; r public.rides; t private.ride_reserve_terms; v_passenger boolean; v_travels boolean;
begin
 if not private.ride_active_user(v_uid) then raise exception 'not_allowed'; end if;
 select * into l from public.ride_legs where id=p_leg and environment=private.ride_env();
 if not found then raise exception 'not_allowed'; end if;
 select * into strict r from public.rides where id=l.ride_id;
 v_passenger:=v_uid=r.passenger_id;
 -- Who only pays reads the state and the time, never the airport or the changes, which tell the route.
 v_travels:=v_passenger or l.driver_id is not distinct from v_uid;
 if not (v_travels or v_uid=l.payer_id) then raise exception 'not_allowed'; end if;
 select * into t from private.ride_reserve_terms where leg_id=l.id;
 if not found then return null; end if;
 return jsonb_build_object('state',t.state,'confirm_by',t.confirm_by,'pickup_at',l.pickup_at,'original_pickup',case when v_travels then t.original_pickup end,
   'airport',case when v_travels then t.airport end,'terminal',case when v_travels then t.terminal end,'flight_ref',case when v_passenger then t.flight_ref end,
   'max_shift_minutes',t.max_shift_minutes,
   'can_shift',v_passenger and t.state in ('awaiting_driver','confirmed') and l.status in ('requested','accepted'),
   'can_decide',v_passenger and t.state='contingency' and l.status='requested',
   'shift',case when v_travels then (select jsonb_build_object('id',s.id,'reason',s.reason,'old_pickup',s.old_pickup,'new_pickup',s.new_pickup,'state',s.state,
       'expires_at',s.expires_at) from private.ride_reserve_shifts s where s.leg_id=l.id order by s.created_at desc,s.id limit 1) end);
end $$;

-- 7 --------------------------------------------------------------------------
-- The companion (public.ride_companion_progress, private.ride_companion_notice_fanout) follows the trips of the person who chose
-- them. The trip of a dependent is followed by the guardian only (DD116).
create or replace function public.ride_companion_progress(p_owner uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare me uuid:=auth.uid(); env text:=private.ride_env(); l public.ride_legs; eta timestamptz;
begin
 if not private.ride_active_user(me) or p_owner is null or not private.ride_active_user(p_owner)
   or not exists(select from private.ride_companions c where c.owner_id=p_owner and c.companion_id=me and c.status='active' and c.environment=env)
   or not private.ride_party_allowed(env,'companion',null,null,now()) then return null; end if;
 select x.* into l from public.ride_legs x join public.rides r on r.id=x.ride_id
  where r.passenger_id=p_owner and r.booking_id is null and x.environment=env and x.status in ('accepted','arriving','boarded')
   -- Only the guardian follows the trip of a dependent
   and not exists(select from private.ride_leg_dependents m where m.leg_id=x.id)
  order by x.pickup_at,x.id limit 1;
 if not found then return null; end if;
 select arrives_at into eta from private.ride_arrival_estimates where leg_id=l.id and updated_at>now()-interval '10 minutes';
 return jsonb_build_object('status',l.status,'eta',eta,'simulation',l.environment='simulation');
end $$;

create or replace function private.ride_companion_notice_fanout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare l public.ride_legs; c record;
begin
 select x.* into l from public.ride_legs x join public.rides r on r.id=x.ride_id
  where x.id=new.leg_id and r.passenger_id=new.owner_id and r.booking_id is null
   -- Only the guardian follows the trip of a dependent
   and not exists(select from private.ride_leg_dependents m where m.leg_id=x.id);
 if not found or not private.ride_party_allowed(l.environment,'companion',null,null,now()) then return null; end if;
 for c in select k.companion_id from private.ride_companions k where k.owner_id=new.owner_id and k.status='active' and k.environment=l.environment
     and new.event=any(k.notices) and private.ride_active_user(k.companion_id) loop
   insert into private.ride_passenger_notices(leg_id,owner_id,event,created_at) values(new.leg_id,c.companion_id,new.event,new.created_at)
    on conflict do nothing;
   if found and exists(select from private.ride_notice_preferences where owner_id=c.companion_id and forward_updates)
     and exists(select from private.ride_passenger_contact where environment=l.environment and external_enabled) then
     perform private.notify(c.companion_id,'atualizacao_corrida','{}');
   end if;
 end loop;
 return null;
end $$;

-- 8 --------------------------------------------------------------------------
-- Who works on an incident (PAR-308). Who reported it, drove or travelled in it is a party, and leaves the case to the other
-- person of the roster: taking the case is what opens its updates, its files, the restriction and the closing.
create function private.ride_case_party(p_protocol uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists(select from private.ride_case_details d where d.protocol=p_protocol and p_user in (d.reporter,d.incident_driver,d.incident_passenger))
$$;
revoke all on function private.ride_case_party(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function private.ride_support_action_legs(p_protocol uuid, p_action text, p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid:=auth.uid(); shift uuid; c private.ride_support_cases;
begin
  perform private.require_admin();
  if not private.ride_active_user(uid) then raise exception 'not_allowed'; end if;
  if p_action is null or p_action not in ('claim','resolve') or (p_action='claim' and p_code is not null) or
    (p_action='resolve' and (p_code is null or p_code not in ('assisted','rebooked','cost_reviewed','escalated','duplicate')))
    then raise exception 'invalid_input'; end if;
  -- Two operators cannot both win a claim. Read assignment again under the
  -- protocol lock so a response lost after commit can be replayed safely.
  perform 1 from public.support_tasks where id=p_protocol for update;
  select * into c from private.ride_support_cases where protocol=p_protocol and environment=private.ride_env();
  if not found then raise exception 'not_allowed'; end if;
  if c.resolved_at is not null then
    if p_action='resolve' and c.claimed_by=uid and c.code=p_code then return p_protocol; end if;
    raise exception 'ride_support_closed';
  end if;
  select private.ride_support_shift(uid) into shift;
  if shift is null then raise exception 'ride_support_off_duty'; end if;
  if p_action='claim' then
    -- PAR-308: a party to the incident leaves it to the other person of the roster.
    if private.ride_case_party(p_protocol,uid) then raise exception 'not_allowed'; end if;
    if c.claimed_by=uid then return p_protocol; end if;
    if private.ride_support_shift(c.claimed_by) is not null then raise exception 'ride_support_claimed'; end if;
    insert into private.ride_support_assignments(task_id,claimed_by) values(p_protocol,uid)
      on conflict(task_id) do update set claimed_by=excluded.claimed_by,claimed_at=clock_timestamp();
  else
    if c.claimed_by is distinct from uid then raise exception 'ride_support_not_owner'; end if;
    update private.ride_support_assignments set code=p_code where task_id=p_protocol;
    update public.support_tasks set resolved_by=uid,resolved_at=clock_timestamp() where id=p_protocol;
  end if;
  insert into private.ride_support_history(task_id,actor_id,shift_id,action) values(p_protocol,uid,shift,p_action);
  return p_protocol;
end $$;

create or replace function private.ride_support_queue_legs()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare uid uuid:=auth.uid(); shift uuid; result jsonb;
begin
  perform private.require_admin();
  if not private.ride_active_user(uid) then raise exception 'not_allowed'; end if;
  shift:=private.ride_support_shift(uid);
  with cases as (
    select c.* from private.ride_support_cases c where c.environment=private.ride_env() and c.resolved_at is null
    union all (select c.* from private.ride_support_cases c where c.environment=private.ride_env() and c.resolved_at is not null
               order by c.resolved_at desc,c.protocol limit 50)
  )
  select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('claimed_by_me',coalesce(c.claimed_by=uid,false),
    'can_claim',c.resolved_at is null and shift is not null and c.claimed_by is distinct from uid and private.ride_support_shift(c.claimed_by) is null and not private.ride_case_party(c.protocol,uid),
    'can_resolve',c.resolved_at is null and shift is not null and coalesce(c.claimed_by=uid,false))
    order by (c.resolved_at is not null),case when c.resolved_at is null then c.created_at end,c.resolved_at desc,c.protocol),'[]'::jsonb)
    into result from cases c;
  return result;
end $$;

create or replace function public.admin_ride_safety_cases()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare me uuid := private.safety_operator();
begin
  return (
    select coalesce(jsonb_agg(
      private.safety_case_view(d, me) || jsonb_build_object(
        'can_claim', t.resolved_at is null
          and a.claimed_by is distinct from me
          and private.ride_support_shift(a.claimed_by) is null
          and not private.ride_case_party(d.protocol, me)
      ) order by (d.severity = 'urgent') desc, d.due_at, d.opened
    ), '[]'::jsonb)
    from private.ride_case_details d
    join public.ride_legs l on l.id = d.leg
    join public.support_tasks t on t.id = d.protocol
    left join private.ride_support_assignments a on a.task_id = t.id
    where l.environment = private.ride_env()
      and (t.resolved_at is null or t.resolved_at > now() - interval '7 days')
  );
end;
$$;

-- 9 --------------------------------------------------------------------------
-- The appeal against a restriction is decided by a person who took no part: neither who decided the restriction, nor who is
-- restricted, nor another party to the incident. The decision is written in the audit trail.
create or replace function public.admin_ride_appeals()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare op uuid:=private.safety_operator();
begin return(select coalesce(jsonb_agg(jsonb_build_object('id',id,'protocol',protocol,'reason',reason,'appeal_reason',appeal_reason,'evidence_ref',proof_ref,'until',until_at) order by notified_at),'[]')
 from private.ride_restrictions where environment=private.ride_env() and appeal_state='pending' and decided_by<>op and subject<>op and not private.ride_case_party(protocol,op));end $$;

create or replace function public.admin_ride_decide_appeal(p_id uuid, p_lift boolean, p_evidence text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare op uuid:=private.safety_operator(); s private.ride_restrictions; state text:=case when p_lift then 'lifted' else 'maintained' end;
begin
 select * into s from private.ride_restrictions where id=p_id and environment=private.ride_env() for update;
 if s.id is null or s.subject=op or s.decided_by=op or private.ride_case_party(s.protocol,op) or p_lift is null or p_evidence is null or p_evidence !~ '^[A-Za-z0-9_-]{4,80}$' then raise exception 'not_allowed'; end if;
 if s.appeal_state=state and s.reviewed_by=op and s.review_ref=p_evidence then return true; end if;
 if s.appeal_state<>'pending' then raise exception 'not_allowed'; end if;
 update private.ride_restrictions set appeal_state=state,review_ref=p_evidence,reviewed_by=op,reviewed_at=now() where id=p_id;
 perform private.audit('ride.restriction_'||state,'ride_restrictions',p_id::text,jsonb_build_object('reference',p_evidence,'environment',s.environment));
 return true;
end $$;

-- 10 -------------------------------------------------------------------------
-- Opening a file of a driver's dossier (public.ride_dossier_file_path). The link is made from this path, and the path is asked
-- for with the session of the person who opens the file, so the opening is recorded here, with the name the other documents
-- already use ('document.viewed'). Who may receive the path does not change.
create or replace function public.ride_dossier_file_path(p_file uuid, p_leg uuid default null::uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare v_path text; v_driver uuid; v_kind text;
begin
 select f.path,d.driver_id,f.kind into v_path,v_driver,v_kind from private.ride_dossier_files f join private.ride_dossiers d on d.id=f.dossier_id where private.active_ride_dossier_actor() and f.id=p_file and not f.replaced
   and d.expires_at>now() and private.ride_env()='live' and ((p_leg is null and private.ride_dossier_open() and
   (d.driver_id=auth.uid() or public.is_admin())) or (p_leg is not null and f.kind in ('driver_photo','vehicle_photo') and
    public.ride_trip_driver_identity(p_leg)->'photos'->>f.kind=f.id::text));
 -- Recorded before the link exists: no record, no link. The passenger of the trip and the owner of the dossier are not reviewers.
 if v_path is not null and p_leg is null and v_driver is distinct from auth.uid() then
   perform private.audit('document.viewed','ride_dossier_file',p_file::text,jsonb_build_object('driver_id',v_driver,'kind',v_kind));
 end if;
 return v_path;
end $$;

-- 11 -------------------------------------------------------------------------
-- Two people with a block between them in Work Easy are not paired in a ride, whoever made it, as already happens with the
-- block made on a trip. It is read when a ride is offered, taken or assigned, and when a van seat or driver is chosen. A trip
-- already accepted goes on: a block does not undo what was agreed (DD63).
create or replace function private.ride_safety_can_pair(driver uuid, l public.ride_legs)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
 select exists (
   select from public.rides r where r.id=l.ride_id
   and not exists (select from private.ride_pair_blocks b where
     (b.actor=driver and b.other=r.passenger_id) or (b.actor=r.passenger_id and b.other=driver))
   and not private.blocked_between(driver,r.passenger_id)
   and not exists (select from private.ride_restrictions s where
     s.subject in (driver,r.passenger_id) and s.environment=l.environment and s.until_at>now() and s.appeal_state<>'lifted')
 ) and private.ride_assistance_covers(driver,l.id,greatest(now(),upper(l.slot),upper(l.driver_slot)))
$$;

create or replace function private.ride_pair_allowed(p_driver uuid, p_passenger uuid, p_env text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
 select p_driver is not null and p_passenger is not null
   and not exists(select from private.ride_pair_blocks b where (b.actor=p_driver and b.other=p_passenger) or (b.actor=p_passenger and b.other=p_driver))
   and not private.blocked_between(p_driver,p_passenger)
   and not private.ride_person_restricted(p_driver,p_env) and not private.ride_person_restricted(p_passenger,p_env)
$$;
