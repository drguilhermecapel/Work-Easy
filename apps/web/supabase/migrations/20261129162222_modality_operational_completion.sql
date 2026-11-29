-- PAR-604: a designated van driver keeps the departure interval in the same calendar
-- as accepted rides, service bookings and care shifts. Locks follow provider -> driver,
-- as the existing ride/service writers do. No operating or financial gate is enabled.

alter table private.ride_shuttle_departures add column driver_slot tstzrange;
update private.ride_shuttle_departures d
 set driver_slot=tstzrange(d.departs_at,d.departs_at+make_interval(mins=>l.minutes),'[)')
 from private.ride_shuttle_lines l
 where l.id=d.line_id and d.driver_id is not null and d.state in ('open','departed');
alter table private.ride_shuttle_departures
 add constraint ride_shuttle_driver_slot_present check((driver_slot is null)=(driver_id is null or state='cancelled')),
 add constraint ride_shuttle_driver_no_overlap exclude using gist(driver_id with =,driver_slot with &&)
   where(driver_id is not null and state in ('open','departed'));

create function private.ride_shuttle_overlaps(p_driver uuid,p_slot tstzrange,p_except uuid default null) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from private.ride_shuttle_departures d where d.driver_id=p_driver
   and d.state in ('open','departed') and (p_except is null or d.id<>p_except) and d.driver_slot && p_slot)
$$;

-- The interval is derived by the server, never supplied by a caller. Keep the old interval
-- for an unchanged departure: later duration edits cannot rewrite historical commitments.
create function private.guard_ride_shuttle_schedule() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_minutes int;
begin
 if new.driver_id is null or new.state='cancelled' then new.driver_slot:=null; return new; end if;
 select l.minutes into v_minutes from private.ride_shuttle_lines l where l.id=new.line_id for share;
 if tg_op='UPDATE' and old.driver_slot is not null and (new.line_id,new.departs_at)=(old.line_id,old.departs_at) then
   new.driver_slot:=old.driver_slot;
 else
   new.driver_slot:=tstzrange(new.departs_at,new.departs_at+make_interval(mins=>v_minutes),'[)');
 end if;
 perform 1 from public.providers where id=new.driver_id for no key update;
 perform 1 from public.ride_drivers where id=new.driver_id for update;
 if private.ride_shuttle_overlaps(new.driver_id,new.driver_slot,new.id)
   or exists(select from public.ride_legs l where l.driver_id=new.driver_id
     and l.status in ('accepted','arriving','boarded','unknown') and coalesce(l.driver_slot,l.slot) && new.driver_slot)
   or exists(select from public.bookings b where b.provider_id=new.driver_id
     and b.status in ('requested','accepted','paid','in_progress') and b.period && new.driver_slot)
   or exists(select from public.shifts s where s.provider_id=new.driver_id
     and s.status in ('assigned','checked_in') and s.period && new.driver_slot)
 then raise exception 'driver_unavailable'; end if;
 return new;
end $$;
create trigger b_ride_shuttle_schedule before insert or update on private.ride_shuttle_departures
 for each row execute function private.guard_ride_shuttle_schedule();

-- A line duration can be edited only after its active driver designations are withdrawn.
-- The row lock on the line serializes this rule against a new designation.
create function private.guard_ride_shuttle_line_duration() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.minutes<>old.minutes and exists(select from private.ride_shuttle_departures d where d.line_id=old.id
   and d.driver_id is not null and (d.state='open' or (d.state='departed' and upper(d.driver_slot)>now())))
 then raise exception 'ride_registry_frozen'; end if;
 return new;
end $$;
create trigger ride_shuttle_line_duration before update of minutes on private.ride_shuttle_lines
 for each row execute function private.guard_ride_shuttle_line_duration();

-- Reverse direction: a new/extended ride cannot take time already assigned to a van.
-- This runs after the block-return trigger, so the empty return is protected as well.
create function private.guard_ride_leg_shuttle_conflict() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.driver_id is null or new.status not in ('accepted','arriving','boarded','unknown') then return new; end if;
 perform 1 from public.providers where id=new.driver_id for no key update;
 perform 1 from public.ride_drivers where id=new.driver_id for update;
 if private.ride_shuttle_overlaps(new.driver_id,coalesce(new.driver_slot,new.slot)) then raise exception 'driver_unavailable'; end if;
 return new;
end $$;
create trigger z_ride_leg_shuttle_conflict before insert or update of status,driver_id,slot,driver_slot on public.ride_legs
 for each row execute function private.guard_ride_leg_shuttle_conflict();

-- Services/care shifts use the same locks and protect both forms of transport.
create or replace function private.guard_ride_conflict() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.provider_id is null or new.status::text not in ('requested','accepted','paid','in_progress','assigned','checked_in') then return new; end if;
 if exists(select from public.ride_drivers where id=new.provider_id) then
   perform 1 from public.providers where id=new.provider_id for no key update;
   perform 1 from public.ride_drivers where id=new.provider_id for update;
   if private.ride_shuttle_overlaps(new.provider_id,new.period)
     or exists(select from public.ride_legs where driver_id=new.provider_id
       and status in ('accepted','arriving','boarded','unknown') and coalesce(driver_slot,slot) && new.period)
   then raise exception 'slot_unavailable'; end if;
 end if;
 return new;
end $$;

revoke all on function private.ride_shuttle_overlaps(uuid,tstzrange,uuid),private.guard_ride_shuttle_schedule(),
 private.guard_ride_shuttle_line_duration(),private.guard_ride_leg_shuttle_conflict(),private.guard_ride_conflict()
 from public,anon,authenticated,service_role;

-- Filter conflicts before presenting an offer or an available vehicle class. Assignment
-- triggers above remain the final guard if the calendar changes between reading and accepting.
create or replace function private.ride_approach_plan(p_driver uuid,l public.ride_legs) returns table(minutes int,driver_slot tstzrange)
language sql stable security definer set search_path='' as $$
 with shifts as (
   select area,period from private.ride_driver_shifts where driver_id=p_driver and upper(period)>=upper(l.slot)
   union all
   select l.origin,tstzrange(now()-interval '1 hour',greatest(now(),l.pickup_at)+interval '24 hours','[)')
     where l.environment='simulation' and not exists(select from private.ride_driver_shifts where driver_id=p_driver)
 ), candidates as (
   select s.period,m.minutes,
    greatest(now(),lower(s.period),coalesce(past.ends_at,lower(s.period)))+make_interval(mins=>m.minutes) as earliest,
    nx.pickup_at as next_pickup, onward.minutes as onward_minutes
   from shifts s
   left join lateral (select p.destination,upper(coalesce(p.driver_slot,p.slot)) as ends_at from public.ride_legs p where p.driver_id=p_driver
     and p.id<>l.id and p.status in ('accepted','arriving','boarded','completed') and upper(coalesce(p.driver_slot,p.slot))<=l.pickup_at
     and upper(coalesce(p.driver_slot,p.slot))>=lower(s.period) order by upper(coalesce(p.driver_slot,p.slot)) desc limit 1) past on true
   join private.ride_approach_routes m on m.environment=l.environment and m.origin_area=coalesce(past.destination,s.area)
     and m.destination_area=l.origin and m.valid_until>=greatest(now(),l.pickup_at)
   left join lateral (select n.origin,n.pickup_at from public.ride_legs n where n.driver_id=p_driver and n.id<>l.id
     and n.status in ('accepted','arriving','boarded') and n.pickup_at>=upper(l.slot) and n.pickup_at<upper(s.period)
     order by n.pickup_at limit 1) nx on true
   left join private.ride_approach_routes onward on onward.environment=l.environment and onward.origin_area=l.destination
     and onward.destination_area=nx.origin and onward.valid_until>=nx.pickup_at
 )
 select c.minutes,occupied.period from candidates c
 cross join lateral(select tstzrange(greatest(l.pickup_at,c.earliest)-make_interval(mins=>c.minutes),
   greatest(l.pickup_at,c.earliest)+make_interval(mins=>l.duration_minutes),'[)') period) occupied
 join private.ride_network f on f.environment=l.environment join public.rides r on r.id=l.ride_id
 left join private.ride_quotes q on q.id=l.source_quote_id
 where c.minutes<=f.max_approach_minutes and c.earliest<=l.pickup_at+
   case when (case when q.id is not null then q.scheduled_at is null else r.scheduled_at is null end) and l.seq=1 then make_interval(mins=>f.immediate_wait_minutes) else interval '0' end
   and greatest(l.pickup_at,c.earliest)+make_interval(mins=>l.duration_minutes)<=upper(c.period)
   and (c.next_pickup is null or (c.onward_minutes is not null and
     greatest(l.pickup_at,c.earliest)+make_interval(mins=>l.duration_minutes+c.onward_minutes)<=c.next_pickup))
   and not exists(select from public.bookings b where b.provider_id=p_driver and b.status in ('requested','accepted','paid','in_progress') and b.period && occupied.period)
   and not exists(select from public.shifts sh where sh.provider_id=p_driver and sh.status in ('assigned','checked_in') and sh.period && occupied.period)
   and not exists(select from public.ride_legs other where other.driver_id=p_driver and other.id<>l.id and other.status in ('accepted','arriving','boarded','unknown')
     and coalesce(other.driver_slot,other.slot) && occupied.period)
   and not private.ride_shuttle_overlaps(p_driver,occupied.period)
 order by lower(occupied.period)+make_interval(mins=>c.minutes),c.minutes limit 1
$$;

create or replace function private.ride_capacity_candidates(c private.ride_route_cases,depart timestamptz)
returns table(driver_id uuid,minutes integer,occupied tstzrange) language sql stable set search_path='' as $$
 with drivers as (
   select d.id,s.period,m.minutes,n.max_approach_minutes,n.immediate_wait_minutes,
     greatest(now(),lower(s.period),coalesce(previous.ends_at,lower(s.period)))+make_interval(mins=>m.minutes) as earliest
   from private.ride_driver_shifts s join public.ride_drivers d on d.id=s.driver_id
   join private.ride_network n on n.environment=c.environment
   left join lateral (
     select l.destination,upper(coalesce(l.driver_slot,l.slot)) as ends_at from public.ride_legs l
     where l.driver_id=d.id and l.status in ('accepted','arriving','boarded','completed')
       and upper(coalesce(l.driver_slot,l.slot)) between lower(s.period) and depart
     order by upper(coalesce(l.driver_slot,l.slot)) desc limit 1
   ) previous on true
   join private.ride_approach_routes m on m.environment=c.environment and m.origin_area=coalesce(previous.destination,s.area)
     and m.destination_area=c.origin_area and m.valid_until>=depart
   where d.environment=c.environment and d.id<>c.passenger_id and d.online and upper(s.period)>=depart
 ), candidates as (
   select d.*,tstzrange(greatest(depart,earliest)-make_interval(mins=>minutes),
      greatest(depart,earliest)+make_interval(mins=>c.minutes),'[)') as occupied from drivers d
   where minutes<=max_approach_minutes and earliest<=depart+
     case when depart<=now()+interval '1 minute' then make_interval(mins=>immediate_wait_minutes) else interval '0' end
 )
 select d.id,d.minutes,d.occupied from candidates d
 where d.period @> d.occupied
 and not private.ride_shuttle_overlaps(d.id,d.occupied)
 and not exists(select from public.ride_legs l where l.driver_id=d.id and (l.status='unknown' or
   (l.status in ('accepted','arriving','boarded') and coalesce(l.driver_slot,l.slot) && d.occupied)))
 and not exists(select from public.bookings b where b.provider_id=d.id and b.status in ('requested','accepted','paid','in_progress') and b.period && d.occupied)
 and not exists(select from public.shifts sh where sh.provider_id=d.id and sh.status in ('assigned','checked_in') and sh.period && d.occupied)
 and not exists(select from lateral (
   select l.origin,l.pickup_at from public.ride_legs l where l.driver_id=d.id and l.status in ('accepted','arriving','boarded')
      and l.pickup_at>=upper(d.occupied) and l.pickup_at<upper(d.period) order by l.pickup_at limit 1
 ) upcoming where not exists(select from private.ride_approach_routes onward where onward.environment=c.environment
    and onward.origin_area=c.destination_area and onward.destination_area=upcoming.origin and onward.valid_until>=upcoming.pickup_at
    and upper(d.occupied)+make_interval(mins=>onward.minutes)<=upcoming.pickup_at))
$$;
