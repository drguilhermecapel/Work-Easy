-- Plan CP-12: change the destination or add a stop with the car moving, and keep the stops ahead.
--
-- Until now a change on the trip was refused when the car was more than 75 m from the point where the price was
-- calculated: with the car moving, that is a few seconds. Now the price counts what was travelled up to that point,
-- and only from there on by the new route, so no metre is charged twice and the car may go on while people decide.

-- The meter of a change, up to the point the new route starts from: a position of this trip of the last 2 minutes.
-- Any other point follows the rule of before.
create function private.ride_revision_meter_from(l public.ride_legs, p_from jsonb)
returns table (anchor jsonb, consumed_meters integer, consumed_minutes integer)
language plpgsql stable set search_path = '' as $$
declare
  v_boarding timestamptz;
  v_at timestamptz;
begin
  select m.anchor, m.consumed_meters, m.consumed_minutes into anchor, consumed_meters, consumed_minutes from private.ride_revision_meter(l) m;
  if l.status = 'boarded' and anchor is not null then
    select min(e.at) into v_boarding from private.ride_events e where e.leg_id = l.id and e.to_status = 'boarded';
    select max(o.observed_at) into v_at from private.ride_observations o
      where o.leg_id = l.id and o.onboard and o.accuracy_m <= 50 and o.observed_at between greatest(v_boarding, now() - interval '2 minutes') and now()
        and private.ride_point_distance(jsonb_build_object('lat', o.latitude, 'lng', o.longitude), p_from) <= 2;
    if v_at is not null then
      anchor := p_from;
      consumed_minutes := greatest(0, ceil(extract(epoch from v_at - v_boarding) / 60))::int;
      select coalesce(round(sum(private.ride_point_distance(s.pt, s.prev))), 0)::int into consumed_meters
        from (select t.pt, lag(t.pt) over (order by t.observed_at) as prev
          from (select o.observed_at, jsonb_build_object('lat', o.latitude, 'lng', o.longitude) as pt from private.ride_observations o
            where o.leg_id = l.id and o.onboard and o.accuracy_m <= 50 and o.observed_at between v_boarding and v_at) t) s;
    end if;
  end if;
  return next;
end $$;
revoke all on function private.ride_revision_meter_from(public.ride_legs, jsonb) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ride_propose_amendment(p_leg uuid, p_route uuid, p_key uuid, p_pickup_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=private.require_ride_feature('quote'); l public.ride_legs; r public.rides;
 c private.ride_route_cases; pts private.ride_route_points; a private.ride_amendments; m record;
 t private.ride_tariffs; base int; fee int; users uuid[]; ride_client uuid;
begin
 if p_key is null then raise exception 'invalid_ride_request'; end if;
 select * into l from public.ride_legs where id=p_leg and environment=private.ride_env() for update;
 select * into r from public.rides where id=l.ride_id;
 if r.passenger_id is distinct from actor then raise exception 'not_allowed'; end if;
 select * into a from private.ride_amendments where proposer=actor and intent=p_key;
 if found then
   if a.leg_id<>p_leg or a.route_id is distinct from p_route or a.requested_pickup is distinct from p_pickup_at then raise exception 'idempotency_conflict'; end if;
   return jsonb_build_object('id',a.id,'status',a.status);
 end if;
 if l.status not in ('requested','accepted','arriving','boarded') then raise exception 'invalid_ride_transition'; end if;
 if p_pickup_at is not null and (l.status not in ('requested','accepted') or p_pickup_at<=now() or p_pickup_at>now()+interval '30 days') then
   raise exception 'invalid_schedule'; end if;
 select * into c from private.ride_route_cases where id=p_route and passenger_id=actor and booking_id is null
   and environment=l.environment and status='verified' and valid_until>now() for update;
 if not found or exists(select from public.ride_legs where route_case_id=p_route) or exists(
    select from private.ride_amendments where (status='applied' and p_route in(route_id,old_route_id))
      or (route_id=p_route and leg_id<>p_leg and status='pending' and expires_at>now()))
 then raise exception 'route_unavailable'; end if;
 select * into pts from private.ride_route_points where route_id=p_route and delete_by>now();
 select * into m from private.ride_revision_meter_from(l,pts.origin);
 if pts.origin is null or pts.destination is null or m.anchor is null
   or private.ride_point_distance(pts.origin,m.anchor)>(case when l.status='boarded' then 75 else 2 end)
 then raise exception 'ride_revision_anchor_changed'; end if;
 if l.status<>'boarded' and l.origin<>c.origin_area then raise exception 'route_unavailable'; end if;
 if not private.ride_area_allowed(l.environment,c.origin_area,'quote') or not private.ride_area_allowed(l.environment,c.destination_area,'quote') then raise exception 'route_unavailable'; end if;
 select * into strict t from private.ride_tariffs where id=l.tariff_id;
 base:=greatest(t.minimum_cents,t.base_cents+round((c.meters+m.consumed_meters)::numeric*t.km_cents/1000)::int+(c.minutes+m.consumed_minutes)*t.minute_cents);
 base:=base+coalesce((select surcharge_cents from private.ride_route_preferences where route_id=l.route_case_id),0);
 fee:=case when l.fee_cents>0 then (base::bigint*t.commission_bps/10000)::int else 0 end;
 -- Only the destination client's agreed service point may be altered. Include
 -- them in the decision even if the professional pays. Other legs and bookings
 -- are never modified on their behalf.
 if r.booking_id is not null and l.service_endpoint='destination' then
   select client_id into ride_client from public.bookings where id=r.booking_id;
 end if;
 select array_agg(distinct v) into users from unnest(array[actor,l.driver_id,l.payer_id,ride_client]) v where v is not null;
 if exists(select from unnest(users) u where not private.ride_active_user(u)) then raise exception 'not_allowed'; end if;
 update private.ride_amendments set status='superseded' where leg_id=p_leg and status='pending';
 insert into private.ride_amendments(leg_id,proposer,intent,route_id,old_route_id,old_quote,old_state,assigned_driver,old_fare,fare,fee,driver_net,
   consumed_meters,consumed_minutes,remaining_minutes,pickup_at,requested_pickup,required_users,expires_at)
 values(l.id,actor,p_key,c.id,l.route_case_id,coalesce(l.source_quote_id,r.quote_id),l.status,l.driver_id,l.fare_cents,base+l.extras_cents,fee,
   base+l.extras_cents-fee,m.consumed_meters,m.consumed_minutes,c.minutes,coalesce(p_pickup_at,l.pickup_at),p_pickup_at,users,
   least(c.valid_until,now()+interval '5 minutes',coalesce(p_pickup_at,'infinity'::timestamptz))) returning * into a;
 return jsonb_build_object('id',a.id,'status',a.status);
end $function$;

CREATE OR REPLACE FUNCTION private.apply_ride_amendment(a private.ride_amendments, l ride_legs)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c private.ride_route_cases;pt private.ride_route_points;q private.ride_quotes;old_leg jsonb;
 v_quote uuid;expected_end timestamptz;next_driver_slot tstzrange;new_slot tstzrange; candidate public.ride_legs; approach interval:=interval '0';
 f private.ride_route_preferences;origin_point jsonb;m record;v_issue text; full_minutes int:=a.remaining_minutes+a.consumed_minutes;
begin
 perform private.require_ride_feature('dispatch');
 select * into c from private.ride_route_cases where id=a.route_id and status='verified' and valid_until>now() for update;
 if not found or exists(select from public.ride_legs where route_case_id=a.route_id) then raise exception 'route_unavailable'; end if;
 select * into pt from private.ride_route_points where route_id=c.id and delete_by>now() for update;
 if not found then raise exception 'route_unavailable'; end if;
 select * into m from private.ride_revision_meter(l);
 -- On the trip the price was agreed from a point the car had just passed: a car that went on does not undo it.
 -- The 5 minutes of the proposal are the limit, checked before this function is called.
 if l.status<>'boarded' and (m.anchor is null or private.ride_point_distance(pt.origin,m.anchor)>2) then raise exception 'ride_revision_anchor_changed'; end if;
 if l.status in ('accepted','arriving') and l.driver_slot is not null then
   approach:=greatest(interval '0',upper(l.driver_slot)-lower(l.driver_slot)-make_interval(mins=>l.duration_minutes));
 end if;
 expected_end:=case when l.status='boarded' then now() else greatest(now()+approach,a.pickup_at) end+make_interval(mins=>c.minutes);
 new_slot:=tstzrange(a.pickup_at,expected_end,'[)');
 candidate:=l;candidate.slot:=new_slot;candidate.pickup_at:=a.pickup_at;candidate.destination:=c.destination_area;candidate.duration_minutes:=c.minutes;
 if l.driver_id is not null then
   if l.status='accepted' and (a.requested_pickup is not null or l.pickup_at>=now()) then
     select p.driver_slot into next_driver_slot from private.ride_approach_plan(l.driver_id,candidate) p;
     if next_driver_slot is null or (a.requested_pickup is not null and upper(next_driver_slot)>a.pickup_at+make_interval(mins=>c.minutes)) then
       raise exception 'driver_unavailable'; end if;
     expected_end:=upper(next_driver_slot);
     new_slot:=tstzrange(a.pickup_at,expected_end,'[)');
   else
     next_driver_slot:=tstzrange(lower(coalesce(l.driver_slot,l.slot)),expected_end,'[)');
     if l.environment='live' and not exists(select from private.ride_driver_shifts where driver_id=l.driver_id and period @> next_driver_slot) then
       raise exception 'driver_shift_required'; end if;
     if exists(select from public.bookings b where b.provider_id=l.driver_id and b.status in ('requested','accepted','paid','in_progress') and b.period && next_driver_slot)
       or exists(select from public.shifts s where s.provider_id=l.driver_id and s.status in ('assigned','checked_in') and s.period && next_driver_slot)
       then raise exception 'slot_unavailable'; end if;
     -- A following pickup also needs travel from the newly agreed destination.
     if exists(select from (
       select n.pickup_at,n.origin from public.ride_legs n where n.driver_id=l.driver_id and n.id<>l.id
         and n.status in ('accepted','arriving','boarded','unknown') and lower(coalesce(n.driver_slot,n.slot))>=lower(next_driver_slot)
         order by n.pickup_at limit 1
     ) other where not exists(select from private.ride_approach_routes ap where ap.environment=l.environment and ap.origin_area=c.destination_area and ap.destination_area=other.origin
         and ap.valid_until>=other.pickup_at and expected_end+make_interval(mins=>ap.minutes)<=other.pickup_at)) then raise exception 'slot_unavailable'; end if;
   end if;
 end if;
 candidate.slot:=new_slot;
 if l.environment='live' and not exists(select from private.ride_commitments h join private.ride_coverage v on v.pilot=h.pilot
   join private.ride_staffed_channels staffed on staffed.id=v.id where h.leg_id=l.id and not staffed.frozen
     and staffed.hours @> coalesce(next_driver_slot,new_slot)) then raise exception 'ride_support_unstaffed'; end if;
 if exists(select from public.ride_legs other join public.rides other_ride on other_ride.id=other.ride_id
    join public.rides this_ride on this_ride.id=l.ride_id where this_ride.booking_id is not null and other_ride.passenger_id=this_ride.passenger_id
      and other.environment=l.environment and other.ride_id<>l.ride_id and other.status not in ('completed','cancelled') and other.slot && new_slot)
   then raise exception 'passenger_slot_unavailable'; end if;
 if exists(select from private.ride_financial_accounts where leg_id=l.id) then raise exception 'ride_already_settled'; end if;
 select * into f from private.ride_route_preferences where route_id=l.route_case_id;
 if found then
   if not exists(select from private.ride_class_policies policy where policy.environment=l.environment and policy.area=l.origin and policy.code=f.class_code
      and least(policy.valid_until,f.class_until)>=expected_end and (policy.seats,policy.tools,policy.accessible)=(f.seats,f.tools,f.accessible))
     or (l.driver_id is not null and not private.ride_qualified_capacity(l.driver_id,lower(new_slot),expected_end,f.seats,f.tools,f.accessible))
     then raise exception 'requote_required'; end if;
 end if;
 if exists(select from private.ride_route_preferences p where p.route_id=c.id) then raise exception 'requote_required'; end if;
 if f.route_id is not null then
   insert into private.ride_route_preferences values(c.id,f.class_code,f.label,f.surcharge_cents,f.seats,f.tools,f.accessible,f.class_until);
 end if;
 if exists(select from public.ride_legs lx where lx.ride_id=l.ride_id and lx.id<>l.id and lx.status not in ('completed','cancelled') and
   ((lx.seq>l.seq and lower(lx.slot)<upper(new_slot)) or (lx.seq<l.seq and upper(lx.slot)>lower(new_slot)))) then raise exception 'invalid_itinerary'; end if;
 candidate.fare_cents:=a.fare;candidate.fee_cents:=a.fee;candidate.driver_cents:=a.driver_net;
 v_issue:=private.ride_eligibility_issue(candidate,greatest(upper(new_slot),upper(next_driver_slot)),l.driver_id);
 if v_issue is not null then raise exception '%',v_issue; end if;
 if l.environment='live' and not private.ride_scope_covers(c.origin_area,c.destination_area,upper(new_slot),true,a.fee>0) then raise exception 'ride_scope_expired'; end if;
 select * into strict q from private.ride_quotes where id=a.old_quote;
 select value into old_leg from jsonb_array_elements(q.legs) where (value->>'seq')::int=coalesce(l.quote_seq,l.seq);
 if old_leg is null then raise exception 'requote_required'; end if;
 -- A new financial snapshot serves the existing receipt and ledger readers.
 -- The original quote, accepted limit, history and driver share remain auditable.
 old_leg:=old_leg||jsonb_build_object('seq',1,'origin',l.origin,'destination',c.destination_area,'pickup_at',a.pickup_at,
   'duration_minutes',full_minutes,'meters',c.meters+a.consumed_meters,'route_id',c.id,'stop_wait_policy','accepted_extras_only_v1','fare_cents',a.fare,'limit_cents',a.fare,'fee_cents',a.fee,'driver_cents',a.driver_net);
 insert into private.ride_quotes(environment,actor_id,request_key,booking_id,passenger_id,client_id,scheduled_at,request_legs,legs,
   required_users,tariff_id,expires_at,status,total_cents,existing_ride_id)
 values(l.environment,a.proposer,gen_random_uuid(),q.booking_id,q.passenger_id,q.client_id,coalesce(a.requested_pickup,q.scheduled_at),'[]',jsonb_build_array(old_leg),
   array(select distinct u from unnest(array[q.passenger_id,l.payer_id,q.client_id]) u where u is not null),l.tariff_id,a.expires_at,'requested',a.fare,l.ride_id) returning id into v_quote;
 insert into private.ride_consents(quote_id,actor_id,accepted,at)
 select v_quote,d.actor_id,d.accepted,d.decided_at from private.ride_amendment_decisions d
   where d.change_id=a.id and d.accepted;
 insert into private.ride_service_windows select v_quote,booking_id,period,binding from private.ride_service_windows where quote_id=q.id;
 select private.ride_receipt_endpoints(l.id)->'origin' into origin_point;
 -- The previous route no longer needs the retention horizon of a future booking.
 update private.ride_route_points set delete_by=least(delete_by,now()+interval '24 hours') where route_id=l.route_case_id;
 update private.ride_route_points set actual_pickup=nullif(origin_point,'null'::jsonb),delete_by=upper(new_slot)+interval '24 hours' where route_id=c.id;
 -- Updating the existing leg keeps the unique assignment, coverage, budget and
 -- settlement triggers authoritative. It cannot start a second charge.
 update public.ride_legs set destination=c.destination_area,pickup_at=a.pickup_at,duration_minutes=full_minutes,slot=new_slot,driver_slot=next_driver_slot,
   route_case_id=c.id,source_quote_id=v_quote,quote_seq=1,fare_cents=a.fare,fee_cents=a.fee,driver_cents=a.driver_net,updated_at=now() where id=l.id;
 -- The stops of the new route are counted from the first one
 update private.ride_navigation_progress set stop_index=0 where leg_id=l.id;
 update private.ride_amendments set status='applied',new_quote=v_quote where id=a.id;
end $function$;

CREATE OR REPLACE FUNCTION public.ride_search_view(p_leg uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  u uuid := auth.uid();
  l public.ride_legs;
begin
  if not private.ride_active_user(u) then raise exception 'not_allowed'; end if;
  l := private.ride_search_leg(u, p_leg);
  if l.id is null then raise exception 'not_allowed'; end if;
  return jsonb_build_object(
    'status', l.status,
    'seconds', (select greatest(0, floor(extract(epoch from now() - r.created_at)))::int from public.rides r where r.id = l.ride_id),
    'fare_cents', l.fare_cents,
    'option', (select f.class_code from private.ride_route_preferences f where f.route_id = l.route_case_id),
    -- The ones ahead, in order: a change of destination or a new stop keeps them (plan CP-12)
    'stops', coalesce((select jsonb_agg(e.stop order by e.n) from private.ride_route_points p, jsonb_array_elements(p.stops) with ordinality e(stop, n)
      where p.route_id = l.route_case_id and p.delete_by > now()
        and e.n > coalesce((select g.stop_index from private.ride_navigation_progress g where g.leg_id = l.id), 0)), '[]')
  ) || public.ride_leg_points(l.id);
end $function$;
