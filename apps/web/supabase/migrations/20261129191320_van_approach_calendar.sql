-- A non-overlapping calendar is not enough: the driver must also reach the next
-- commitment. Reuse directional, calibrated area-to-area approaches; never infer a
-- position, assume zero minutes within an area, or seed a live measurement here.

-- Service/care locations come only from their linked records. Conflicting sources or
-- a name outside the deployment's area registry give no usable location.
create function private.ride_calendar_work_area(p_booking uuid,p_household uuid,p_request uuid,p_env text,p_until timestamptz)
returns text language sql stable security definer set search_path='' as $$
 with sources as (
  select n.name as area from public.requests r join public.neighborhoods n on n.id=r.neighborhood_id where r.id=p_request
  union all
  select n.name from public.households h join public.neighborhoods n on n.id=h.neighborhood_id where h.id=p_household
  union all
  select case c.service_endpoint when 'origin' then c.origin_area when 'destination' then c.destination_area end
   from private.ride_route_cases c where c.booking_id=p_booking and c.environment=p_env and c.status='verified'
    and c.valid_until>=greatest(now(),p_until) and c.service_endpoint is not null
 )
 select case when count(distinct s.area)=1 and bool_and(exists(select from private.ride_market_areas a where a.environment=p_env and a.area=s.area))
   then min(s.area) end from sources s where s.area is not null
$$;

-- Keep only the registered area, never the address or points. A completed service's
-- location must not move when its household is edited later. Foreign keys preserve
-- the source's deletion behavior; the short dispatch history is purged below.
create table private.ride_work_calendar_locations (
 booking_id uuid unique references public.bookings(id) on delete cascade,
 shift_id uuid unique references public.shifts(id) on delete cascade,
 environment text not null references private.ride_network(environment),
 area text,
 check(num_nonnulls(booking_id,shift_id)=1)
);
alter table private.ride_work_calendar_locations enable row level security;
revoke all on private.ride_work_calendar_locations from public,anon,authenticated,service_role;

-- The calendar owns the provider lock already. Source locks are NOWAIT because a
-- household editor/erasure may hold the source before touching a commitment.
create function private.lock_ride_calendar_work_areas(p_driver uuid,p_household uuid default null,p_request uuid default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform h.id from public.households h where h.id=p_household
  or exists(select from public.bookings b where b.provider_id=p_driver and b.household_id=h.id and b.status in ('requested','accepted','paid','in_progress'))
  or exists(select from public.shifts s where s.provider_id=p_driver and s.household_id=h.id and s.status in ('assigned','checked_in'))
  order by h.id for share nowait;
 perform r.id from public.requests r where r.id=p_request
  or exists(select from public.bookings b where b.provider_id=p_driver and b.request_id=r.id and b.status in ('requested','accepted','paid','in_progress'))
  order by r.id for share nowait;
 perform n.id from public.neighborhoods n where exists(select from public.households h where h.neighborhood_id=n.id and
   (h.id=p_household or exists(select from public.bookings b where b.provider_id=p_driver and b.household_id=h.id and b.status in ('requested','accepted','paid','in_progress'))
    or exists(select from public.shifts s where s.provider_id=p_driver and s.household_id=h.id and s.status in ('assigned','checked_in'))))
  or exists(select from public.requests r where r.neighborhood_id=n.id and
   (r.id=p_request or exists(select from public.bookings b where b.provider_id=p_driver and b.request_id=r.id and b.status in ('requested','accepted','paid','in_progress'))))
  order by n.id for share nowait;
 -- Route endpoints are immutable through the public APIs. Lock the verified sources
 -- too, so their review/validity cannot change during the same calendar decision.
 perform c.id from private.ride_route_cases c join public.bookings b on b.id=c.booking_id
  where b.provider_id=p_driver and b.status in ('requested','accepted','paid','in_progress') and c.status='verified'
  order by c.id for share of c nowait;
 perform p.id from public.profiles p where p.id=p_driver
  or exists(select from public.bookings b left join public.households h on h.id=b.household_id
   where b.provider_id=p_driver and b.status in ('requested','accepted','paid','in_progress') and p.id in (b.client_id,h.owner_id))
  or exists(select from public.shifts s join public.households h on h.id=s.household_id
   where s.provider_id=p_driver and s.status in ('assigned','checked_in') and p.id=h.owner_id)
  order by p.id for share nowait;
end $$;

create function private.remember_ride_calendar_work(p_driver uuid) returns void
language sql security definer set search_path='' as $$
 insert into private.ride_work_calendar_locations(booking_id,environment,area)
  select b.id,d.environment,private.ride_calendar_work_area(b.id,b.household_id,b.request_id,d.environment,upper(b.period))
  from public.bookings b join public.ride_drivers d on d.id=b.provider_id
  join public.profiles p on p.id=b.provider_id and p.deleted_at is null
  left join public.households h on h.id=b.household_id
  where b.provider_id=p_driver and b.status in ('requested','accepted','paid','in_progress')
   and not exists(select from public.profiles x where x.id in (b.client_id,h.owner_id) and x.deleted_at is not null)
  on conflict(booking_id) do nothing;
 insert into private.ride_work_calendar_locations(shift_id,environment,area)
  select s.id,d.environment,private.ride_calendar_work_area(null,s.household_id,null,d.environment,upper(s.period))
  from public.shifts s join public.ride_drivers d on d.id=s.provider_id
  join public.profiles p on p.id=s.provider_id and p.deleted_at is null
  join public.households h on h.id=s.household_id join public.profiles owner on owner.id=h.owner_id and owner.deleted_at is null
  where s.provider_id=p_driver and s.status in ('assigned','checked_in')
  on conflict(shift_id) do nothing;
$$;

create function private.freeze_ride_work_calendar_location() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_env text; v_area text; v_client uuid; v_household_owner uuid;
begin
 -- Progress preserves the assumed location; removing/changing a provider or a
 -- terminal cancellation releases it. FK cascades handle physical deletion.
 if tg_op='UPDATE' and new.provider_id is not distinct from old.provider_id
  and new.period is not distinct from old.period and new.household_id is not distinct from old.household_id then
  if tg_table_name='shifts' then
   if new.status::text in ('checked_in','completed')
    and exists(select from private.ride_work_calendar_locations where shift_id=new.id) then return null; end if;
  elsif new.request_id is not distinct from old.request_id
    and new.status::text in ('accepted','paid','in_progress','completed','released')
    and exists(select from private.ride_work_calendar_locations where booking_id=new.id) then return null; end if;
 end if;
 if tg_table_name='bookings' then delete from private.ride_work_calendar_locations where booking_id=new.id;
 else delete from private.ride_work_calendar_locations where shift_id=new.id; end if;
 if new.provider_id is null or new.status::text not in ('requested','accepted','paid','in_progress','assigned','checked_in') then return null; end if;
 select environment into v_env from public.ride_drivers where id=new.provider_id;
 if not found then return null; end if;
 select h.owner_id into v_household_owner from public.households h where h.id=new.household_id;
 if tg_table_name='bookings' then v_client:=new.client_id; end if;
 -- Never recreate the area behind erasure. NOWAIT avoids booking->profile versus
 -- profile->booking cancellation locks, while keeping the check and insert atomic.
 begin
  perform p.id from public.profiles p where p.id in (new.provider_id,v_client,v_household_owner) order by p.id for share nowait;
 exception when lock_not_available then raise exception 'slot_unavailable'; end;
 if exists(select from public.profiles p where p.id in (new.provider_id,v_client,v_household_owner) and p.deleted_at is not null) then return null; end if;
 if tg_table_name='bookings' then
  v_area:=private.ride_calendar_work_area(new.id,new.household_id,new.request_id,v_env,upper(new.period));
  insert into private.ride_work_calendar_locations(booking_id,environment,area) values(new.id,v_env,v_area);
 else
  v_area:=private.ride_calendar_work_area(null,new.household_id,null,v_env,upper(new.period));
  insert into private.ride_work_calendar_locations(shift_id,environment,area) values(new.id,v_env,v_area);
 end if;
 return null;
end $$;
create trigger z_freeze_ride_work_location after insert or update of status,provider_id,period,household_id,request_id on public.bookings
 for each row execute function private.freeze_ride_work_calendar_location();
create trigger z_freeze_ride_work_location after insert or update of status,provider_id,period,household_id on public.shifts
 for each row execute function private.freeze_ride_work_calendar_location();

-- A driver may be assigned a van after the service was assumed. Freeze the linked
-- area for all active work assigned to a registered driver, not only after that van
-- appears. Editing names/notes and erasure do not enter this geographic guard.
create function private.guard_ride_work_area_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='neighborhoods' then
  if new.name is not distinct from old.name then return new; end if;
 else
  if new.neighborhood_id is not distinct from old.neighborhood_id then return new; end if;
 end if;
 if exists(select from public.bookings b join public.ride_drivers d on d.id=b.provider_id
  left join public.households h on h.id=b.household_id left join public.requests r on r.id=b.request_id
  where b.status in ('requested','accepted','paid','in_progress') and
   ((tg_table_name='households' and b.household_id=old.id) or (tg_table_name='requests' and b.request_id=old.id)
    or (tg_table_name='neighborhoods' and old.id in (h.neighborhood_id,r.neighborhood_id))))
  or exists(select from public.shifts s join public.ride_drivers d on d.id=s.provider_id join public.households h on h.id=s.household_id
   where s.status in ('assigned','checked_in') and ((tg_table_name='households' and s.household_id=old.id)
    or (tg_table_name='neighborhoods' and h.neighborhood_id=old.id))) then raise exception 'ride_work_area_frozen'; end if;
 return new;
end $$;
create trigger guard_ride_work_area before update of neighborhood_id on public.households for each row execute function private.guard_ride_work_area_change();
create trigger guard_ride_work_area before update of neighborhood_id on public.requests for each row execute function private.guard_ride_work_area_change();
create trigger guard_ride_work_area before update of name on public.neighborhoods for each row execute function private.guard_ride_work_area_change();

-- Backfill only active commitments. An old completed job has no defensible frozen
-- location; a new declared driver shift supplies the next explicit location anchor.
do $$declare d record; begin
 for d in select id from public.ride_drivers order by id loop
  perform private.lock_ride_calendar_work_areas(d.id);
  perform private.remember_ride_calendar_work(d.id);
 end loop;
end $$;

-- The occupied interval includes a ride's already reserved approach/empty return.
-- pickup_at is when its origin must be reached, so that approach is not counted twice.
-- An intercity commitment finishes back at its origin after the frozen empty return.
create function private.ride_driver_calendar(p_driver uuid,p_env text)
returns table(kind text,id uuid,slot tstzrange,pickup_at timestamptz,origin text,destination text,active boolean)
language sql stable security definer set search_path='' as $$
 select 'shuttle',d.id,d.driver_slot,d.departs_at,l.origin_area,l.destination_area,d.state='open' or upper(d.driver_slot)>now()
  from private.ride_shuttle_departures d join private.ride_shuttle_lines l on l.id=d.line_id
  where d.driver_id=p_driver and l.environment=p_env and d.state in ('open','departed') and d.driver_slot is not null
 union all
 select 'leg',l.id,coalesce(l.driver_slot,l.slot),l.pickup_at,l.origin,
  case when exists(select from private.ride_leg_blocks b where b.leg_id=l.id and b.return_minutes>0) then l.origin else l.destination end,
  l.status<>'completed'
  from public.ride_legs l where l.driver_id=p_driver and l.environment=p_env
   and (l.status in ('accepted','arriving','boarded','unknown') or (l.status='completed' and upper(coalesce(l.driver_slot,l.slot))<=now()))
 union all
 select 'booking',b.id,b.period,lower(b.period),a.area,a.area,b.status in ('requested','accepted','paid','in_progress')
  from public.bookings b left join private.ride_work_calendar_locations frozen on frozen.booking_id=b.id and frozen.environment=p_env
  cross join lateral (
   select case when frozen.booking_id is not null then frozen.area
    when b.status in ('requested','accepted','paid','in_progress')
     then private.ride_calendar_work_area(b.id,b.household_id,b.request_id,p_env,upper(b.period)) end as area
  ) a where b.provider_id=p_driver and (b.status in ('requested','accepted','paid','in_progress')
   or (b.status in ('completed','released') and upper(b.period)<=now()))
 union all
 select 'shift',s.id,s.period,lower(s.period),a.area,a.area,s.status in ('assigned','checked_in')
  from public.shifts s left join private.ride_work_calendar_locations frozen on frozen.shift_id=s.id and frozen.environment=p_env
  cross join lateral (
   select case when frozen.shift_id is not null then frozen.area when s.status in ('assigned','checked_in')
    then private.ride_calendar_work_area(null,s.household_id,null,p_env,upper(s.period)) end as area
  ) a where s.provider_id=p_driver and (s.status in ('assigned','checked_in') or (s.status='completed' and upper(s.period)<=now()))
$$;

create function private.ride_calendar_transfer_minutes(p_env text,p_origin text,p_destination text,p_at timestamptz)
returns int language sql stable security definer set search_path='' as $$
 select a.minutes from private.ride_approach_routes a where a.environment=p_env and a.origin_area=p_origin and a.destination_area=p_destination
  and a.valid_until>=greatest(now(),p_at)
  and (p_env<>'live' or (isfinite(a.valid_until) and not private.is_rehearsal_ref(a.reference) and a.reference !~* '^synthetic'))
$$;

-- Only adjacent commitments create a transfer. An intervening job must not be skipped
-- merely because a farther van has a known area. Missing/expired/ambiguous evidence
-- refuses the new calendar change. Existing progress and cancellation bypass re-planning.
create function private.ride_shuttle_calendar_fits(p_driver uuid,p_env text,p_kind text,p_id uuid,p_slot tstzrange,
 p_origin text,p_destination text,p_pickup_at timestamptz default null) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare previous record; upcoming record; declared record; v_minutes int; v_pickup timestamptz:=coalesce(p_pickup_at,lower(p_slot)); v_unified boolean;
begin
 if p_slot is null or isempty(p_slot) or lower_inf(p_slot) or upper_inf(p_slot)
   or not isfinite(lower(p_slot)) or not isfinite(upper(p_slot)) then return false; end if;
 if p_kind='shuttle' and exists(select from public.ride_legs l where l.driver_id=p_driver
   and (l.status='unknown' or (l.status in ('arriving','boarded') and upper(coalesce(l.driver_slot,l.slot))<=now()))) then return false; end if;
 v_unified:=p_kind='shuttle' or exists(select from private.ride_shuttle_departures d join private.ride_shuttle_lines l on l.id=d.line_id
  where d.driver_id=p_driver and l.environment=p_env and (d.state='open' or (d.state='departed' and upper(d.driver_slot)>=now()-interval '12 hours')));
 if not v_unified then return true; end if;
 if exists(select from private.ride_driver_calendar(p_driver,p_env) c where c.active
   and (c.kind,c.id) is distinct from (p_kind,p_id)
   and c.slot && p_slot) then return false; end if;
 select s.area,lower(s.period) as starts_at into declared from private.ride_driver_shifts s
  where s.driver_id=p_driver and s.period @> p_slot order by lower(s.period) desc limit 1;
 select c.* into previous from private.ride_driver_calendar(p_driver,p_env) c
  where (c.kind,c.id) is distinct from (p_kind,p_id) and upper(c.slot)<=lower(p_slot)
   and (c.active or declared.starts_at is null or upper(c.slot)>=declared.starts_at)
  order by upper(c.slot) desc,c.kind,c.id limit 1;
 if found then
  v_minutes:=private.ride_calendar_transfer_minutes(p_env,previous.destination,p_origin,v_pickup);
  if v_minutes is null or upper(previous.slot)+make_interval(mins=>v_minutes)>v_pickup then return false; end if;
 elsif not found and p_kind='shuttle' and declared.starts_at is not null then
  v_minutes:=private.ride_calendar_transfer_minutes(p_env,declared.area,p_origin,v_pickup);
  if v_minutes is null or greatest(now(),declared.starts_at)+make_interval(mins=>v_minutes)>v_pickup then return false; end if;
 end if;
 select c.* into upcoming from private.ride_driver_calendar(p_driver,p_env) c
  where c.active and (c.kind,c.id) is distinct from (p_kind,p_id) and lower(c.slot)>=upper(p_slot)
  order by lower(c.slot),c.kind,c.id limit 1;
 if found then
  v_minutes:=private.ride_calendar_transfer_minutes(p_env,p_destination,upcoming.origin,upcoming.pickup_at);
  if v_minutes is null or upper(p_slot)+make_interval(mins=>v_minutes)>upcoming.pickup_at then return false; end if;
 end if;
 return true;
end $$;

create or replace function private.guard_ride_shuttle_schedule() returns trigger
language plpgsql security definer set search_path='' as $$
declare l private.ride_shuttle_lines;
begin
 if new.driver_id is null or new.state='cancelled' then new.driver_slot:=null; return new; end if;
 select * into l from private.ride_shuttle_lines where id=new.line_id for share;
 if tg_op='UPDATE' and old.driver_slot is not null and (new.line_id,new.departs_at)=(old.line_id,old.departs_at) then
  new.driver_slot:=old.driver_slot;
 else new.driver_slot:=tstzrange(new.departs_at,new.departs_at+make_interval(mins=>l.minutes),'[)'); end if;
 if tg_op='UPDATE' and old.state in ('open','departed') and new.driver_id is not distinct from old.driver_id
  and new.driver_slot is not distinct from old.driver_slot then return new; end if;
 begin
  perform 1 from public.providers where id=new.driver_id for no key update nowait;
  perform 1 from public.ride_drivers where id=new.driver_id for update nowait;
  perform private.lock_ride_calendar_work_areas(new.driver_id);
  perform private.remember_ride_calendar_work(new.driver_id);
 exception when lock_not_available then raise exception 'driver_unavailable'; end;
 if not private.ride_shuttle_calendar_fits(new.driver_id,l.environment,'shuttle',new.id,new.driver_slot,l.origin_area,l.destination_area,new.departs_at)
  then raise exception 'driver_unavailable'; end if;
 return new;
end $$;

create or replace function private.guard_ride_leg_shuttle_conflict() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_destination text:=new.destination;
begin
 if new.driver_id is null or new.status not in ('accepted','arriving','boarded','unknown') then return new; end if;
 if tg_op='UPDATE' and old.status in ('accepted','arriving','boarded','unknown')
  and (new.driver_id,new.origin,new.destination,new.pickup_at) is not distinct from (old.driver_id,old.origin,old.destination,old.pickup_at)
  and coalesce(new.driver_slot,new.slot) is not distinct from coalesce(old.driver_slot,old.slot) then return new; end if;
 begin
  perform 1 from public.providers where id=new.driver_id for no key update nowait;
  perform 1 from public.ride_drivers where id=new.driver_id for update nowait;
  perform private.lock_ride_calendar_work_areas(new.driver_id);
  perform private.remember_ride_calendar_work(new.driver_id);
 exception when lock_not_available then raise exception 'driver_unavailable'; end;
 if exists(select from private.ride_leg_blocks b where b.leg_id=new.id and b.return_minutes>0) then v_destination:=new.origin; end if;
 if not private.ride_shuttle_calendar_fits(new.driver_id,new.environment,'leg',new.id,coalesce(new.driver_slot,new.slot),new.origin,v_destination,new.pickup_at)
  then raise exception 'driver_unavailable'; end if;
 return new;
end $$;
drop trigger z_ride_leg_shuttle_conflict on public.ride_legs;
create trigger z_ride_leg_shuttle_conflict before insert or update of status,driver_id,slot,driver_slot,origin,destination,pickup_at on public.ride_legs
 for each row execute function private.guard_ride_leg_shuttle_conflict();

create or replace function private.guard_ride_conflict() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_env text; v_area text; v_kind text;
begin
 if new.provider_id is null or new.status::text not in ('requested','accepted','paid','in_progress','assigned','checked_in') then return new; end if;
 select environment into v_env from public.ride_drivers where id=new.provider_id;
 if not found then return new; end if;
 if tg_op='UPDATE' and old.status::text in ('requested','accepted','paid','in_progress','assigned','checked_in')
  and (new.provider_id,new.period,new.household_id) is not distinct from (old.provider_id,old.period,old.household_id) then
  if tg_table_name='shifts' then
   if exists(select from private.ride_work_calendar_locations where shift_id=new.id) then return new; end if;
  elsif new.request_id is not distinct from old.request_id
   and exists(select from private.ride_work_calendar_locations where booking_id=new.id) then return new; end if;
 end if;
 begin
  perform 1 from public.providers where id=new.provider_id for no key update nowait;
  perform 1 from public.ride_drivers where id=new.provider_id for update nowait;
  if tg_table_name='bookings' then perform private.lock_ride_calendar_work_areas(new.provider_id,new.household_id,new.request_id);
  else perform private.lock_ride_calendar_work_areas(new.provider_id,new.household_id); end if;
  perform private.remember_ride_calendar_work(new.provider_id);
 exception when lock_not_available then raise exception 'slot_unavailable'; end;
 if tg_table_name='bookings' then
  v_kind:='booking'; v_area:=private.ride_calendar_work_area(new.id,new.household_id,new.request_id,v_env,upper(new.period));
 else
  v_kind:='shift'; v_area:=private.ride_calendar_work_area(null,new.household_id,null,v_env,upper(new.period));
 end if;
 if exists(select from public.ride_legs l where l.driver_id=new.provider_id and l.status in ('accepted','arriving','boarded','unknown')
   and coalesce(l.driver_slot,l.slot) && new.period)
  or not private.ride_shuttle_calendar_fits(new.provider_id,v_env,v_kind,new.id,new.period,v_area,v_area)
  then raise exception 'slot_unavailable'; end if;
 return new;
end $$;
drop trigger bookings_ride_conflict on public.bookings;
create trigger bookings_ride_conflict before insert or update of status,provider_id,period,household_id,request_id on public.bookings
 for each row execute function private.guard_ride_conflict();
drop trigger shifts_ride_conflict on public.shifts;
create trigger shifts_ride_conflict before insert or update of status,provider_id,period,household_id on public.shifts
 for each row execute function private.guard_ride_conflict();

revoke all on function private.ride_calendar_work_area(uuid,uuid,uuid,text,timestamptz),private.ride_driver_calendar(uuid,text),
 private.ride_calendar_transfer_minutes(text,text,text,timestamptz),
 private.ride_shuttle_calendar_fits(uuid,text,text,uuid,tstzrange,text,text,timestamptz),
 private.guard_ride_shuttle_schedule(),private.guard_ride_leg_shuttle_conflict(),private.guard_ride_conflict()
 from public,anon,authenticated,service_role;

-- A driver participating in the van calendar uses the whole sequence of commitments
-- when offers and capacity are estimated. Other drivers keep the existing ride-only
-- dispatch sequence. Never jump over an intervening service with an unknown location.
create function private.ride_dispatch_calendar(p_driver uuid,p_env text)
returns table(kind text,id uuid,slot tstzrange,pickup_at timestamptz,origin text,destination text,active boolean)
language sql stable security definer set search_path='' as $$
 select c.* from private.ride_driver_calendar(p_driver,p_env) c where c.kind in ('leg','shuttle')
  or exists(select from private.ride_shuttle_departures d join private.ride_shuttle_lines l on l.id=d.line_id
    where d.driver_id=p_driver and l.environment=p_env and (d.state='open' or (d.state='departed' and upper(d.driver_slot)>=now()-interval '12 hours')))
$$;

create or replace function private.ride_approach_plan(p_driver uuid,l public.ride_legs) returns table(minutes int,driver_slot tstzrange)
language sql stable security definer set search_path='' as $$
 with calendar as materialized (
  select * from private.ride_dispatch_calendar(p_driver,l.environment) c where (c.kind,c.id) is distinct from ('leg',l.id)
 ), shifts as (
  select area,period from private.ride_driver_shifts where driver_id=p_driver and upper(period)>=upper(l.slot)
  union all
  select l.origin,tstzrange(now()-interval '1 hour',greatest(now(),l.pickup_at)+interval '24 hours','[)')
   where l.environment='simulation' and not exists(select from private.ride_driver_shifts where driver_id=p_driver)
 ), terms as (
  select coalesce((select b.return_minutes from private.ride_leg_blocks b where b.leg_id=l.id),0) as return_minutes
 ), candidates as (
  select s.period,m.minutes,terms.return_minutes,
   greatest(now(),lower(s.period),coalesce(past.ends_at,lower(s.period)))+make_interval(mins=>m.minutes) as earliest,
   nx.pickup_at as next_pickup,
   private.ride_calendar_transfer_minutes(l.environment,case when terms.return_minutes>0 then l.origin else l.destination end,nx.origin,nx.pickup_at) as onward_minutes
  from shifts s cross join terms
  left join lateral (select p.id,p.destination,upper(p.slot) as ends_at from calendar p
   where upper(p.slot) between lower(s.period) and l.pickup_at order by upper(p.slot) desc,p.kind,p.id limit 1) past on true
  cross join lateral(select private.ride_calendar_transfer_minutes(l.environment,
   case when past.id is not null then past.destination else s.area end,l.origin,l.pickup_at) as minutes) m
  left join lateral (select n.origin,n.pickup_at from calendar n where n.active and lower(n.slot)>=upper(l.slot)
   and lower(n.slot)<upper(s.period) order by lower(n.slot),n.kind,n.id limit 1) nx on true
 )
 select c.minutes,occupied.period from candidates c
 cross join lateral(select tstzrange(greatest(l.pickup_at,c.earliest)-make_interval(mins=>c.minutes),
  greatest(l.pickup_at,c.earliest)+make_interval(mins=>l.duration_minutes),'[)') period) occupied
 cross join lateral(select tstzrange(lower(occupied.period),upper(occupied.period)+make_interval(mins=>c.return_minutes),'[)') period) full_slot
 join private.ride_network f on f.environment=l.environment join public.rides r on r.id=l.ride_id
 left join private.ride_quotes q on q.id=l.source_quote_id
 where c.minutes<=f.max_approach_minutes and c.earliest<=l.pickup_at+
  case when (case when q.id is not null then q.scheduled_at is null else r.scheduled_at is null end) and l.seq=1
   then make_interval(mins=>f.immediate_wait_minutes) else interval '0' end
  and upper(full_slot.period)<=upper(c.period)
  and (c.next_pickup is null or (c.onward_minutes is not null and upper(full_slot.period)+make_interval(mins=>c.onward_minutes)<=c.next_pickup))
  and not exists(select from public.bookings b where b.provider_id=p_driver and b.status in ('requested','accepted','paid','in_progress') and b.period && full_slot.period)
  and not exists(select from public.shifts s where s.provider_id=p_driver and s.status in ('assigned','checked_in') and s.period && full_slot.period)
  and not exists(select from public.ride_legs other where other.driver_id=p_driver and other.id<>l.id and other.status in ('accepted','arriving','boarded','unknown')
   and coalesce(other.driver_slot,other.slot) && full_slot.period)
  and private.ride_shuttle_calendar_fits(p_driver,l.environment,'leg',l.id,full_slot.period,l.origin,
   case when c.return_minutes>0 then l.origin else l.destination end,greatest(l.pickup_at,c.earliest))
 order by lower(occupied.period)+make_interval(mins=>c.minutes),c.minutes limit 1
$$;

-- The offer's distance/cost and the schedule now use the same preceding drop-off,
-- including a van's destination (or an intercity driver's empty return to origin).
create or replace function private.driver_offer_metrics(p_driver uuid,l public.ride_legs)
returns table(minutes integer,meters integer,cost_cents integer)
language sql stable security definer set search_path='' as $$
 select plan.minutes,m.meters,
  case when pref.cost_per_km_cents is not null then
   ((((q.legs->(l.quote_seq-1))->>'meters')::bigint+m.meters)*pref.cost_per_km_cents+500)::bigint/1000 end::integer
 from private.ride_approach_plan(p_driver,l) plan
 join private.ride_quotes q on q.id=l.source_quote_id
 left join lateral(select s.area,s.period from private.ride_driver_shifts s where s.driver_id=p_driver and s.period @> plan.driver_slot limit 1) sh on true
 left join lateral(select prev.id,prev.destination from private.ride_dispatch_calendar(p_driver,l.environment) prev
  where (prev.kind,prev.id) is distinct from ('leg',l.id)
   and upper(prev.slot) between coalesce(lower(sh.period),now()-interval '1 hour') and l.pickup_at
  order by upper(prev.slot) desc,prev.kind,prev.id limit 1) prior on true
 join private.ride_approach_routes m on m.environment=l.environment
  and m.origin_area=case when prior.id is not null then prior.destination else coalesce(sh.area,l.origin) end
  and m.destination_area=l.origin and m.valid_until>=greatest(now(),l.pickup_at) and m.meters is not null
 left join private.ride_driver_preferences pref on pref.driver_id=p_driver
$$;

create or replace function private.ride_capacity_candidates(c private.ride_route_cases,depart timestamptz)
returns table(driver_id uuid,minutes integer,occupied tstzrange) language sql stable set search_path='' as $$
 with drivers as (
  select d.id,s.period,m.minutes,n.max_approach_minutes,n.immediate_wait_minutes,
   greatest(now(),lower(s.period),coalesce(previous.ends_at,lower(s.period)))+make_interval(mins=>m.minutes) as earliest
  from private.ride_driver_shifts s join public.ride_drivers d on d.id=s.driver_id
  join private.ride_network n on n.environment=c.environment
  left join lateral (select prev.id,prev.destination,upper(prev.slot) as ends_at from private.ride_dispatch_calendar(d.id,c.environment) prev
   where upper(prev.slot) between lower(s.period) and depart order by upper(prev.slot) desc,prev.kind,prev.id limit 1) previous on true
  cross join lateral(select private.ride_calendar_transfer_minutes(c.environment,
   case when previous.id is not null then previous.destination else s.area end,c.origin_area,depart) as minutes) m
  where d.environment=c.environment and d.id<>c.passenger_id and d.online and upper(s.period)>=depart
 ), candidates as (
  select d.*,tstzrange(greatest(depart,earliest)-make_interval(mins=>minutes),greatest(depart,earliest)+make_interval(mins=>c.minutes),'[)') as occupied
  from drivers d where minutes<=max_approach_minutes and earliest<=depart+
   case when depart<=now()+interval '1 minute' then make_interval(mins=>immediate_wait_minutes) else interval '0' end
 )
 select d.id,d.minutes,d.occupied from candidates d where d.period @> d.occupied
  and private.ride_shuttle_calendar_fits(d.id,c.environment,'leg',null,d.occupied,c.origin_area,c.destination_area,greatest(depart,d.earliest))
  and not exists(select from public.ride_legs l where l.driver_id=d.id and (l.status='unknown'
   or (l.status in ('accepted','arriving','boarded') and coalesce(l.driver_slot,l.slot) && d.occupied)))
  and not exists(select from public.bookings b where b.provider_id=d.id and b.status in ('requested','accepted','paid','in_progress') and b.period && d.occupied)
  and not exists(select from public.shifts s where s.provider_id=d.id and s.status in ('assigned','checked_in') and s.period && d.occupied)
  and not exists(select from lateral (
   select upcoming.origin,upcoming.pickup_at from private.ride_dispatch_calendar(d.id,c.environment) upcoming
    where upcoming.active and lower(upcoming.slot)>=upper(d.occupied) and lower(upcoming.slot)<upper(d.period)
    order by lower(upcoming.slot),upcoming.kind,upcoming.id limit 1
  ) upcoming where private.ride_calendar_transfer_minutes(c.environment,c.destination_area,upcoming.origin,upcoming.pickup_at) is null
   or upper(d.occupied)+make_interval(mins=>private.ride_calendar_transfer_minutes(c.environment,c.destination_area,upcoming.origin,upcoming.pickup_at))>upcoming.pickup_at)
$$;
revoke all on function private.ride_dispatch_calendar(uuid,text),private.ride_approach_plan(uuid,public.ride_legs),
 private.driver_offer_metrics(uuid,public.ride_legs),private.ride_capacity_candidates(private.ride_route_cases,timestamptz)
 from public,anon,authenticated,service_role;

-- A declared driver shift is at most twelve hours. Retain a completed work location
-- only for that dispatch history, then fail closed if somebody still tries to rely
-- on it without declaring a new shift/location. No financial retention is extended.
create function private.purge_ride_work_calendar_locations(p_subject uuid default null) returns void
language sql security definer set search_path='' as $$
 delete from private.ride_work_calendar_locations f using public.bookings b
  where f.booking_id=b.id and (
   (b.status not in ('requested','accepted','paid','in_progress') and upper(b.period)<now()-interval '12 hours')
   or exists(select from public.profiles p where (p.deleted_at is not null or p.id=p_subject)
    and (p.id in (b.provider_id,b.client_id) or exists(select from public.households h where h.id=b.household_id and h.owner_id=p.id))));
 delete from private.ride_work_calendar_locations f using public.shifts s
  where f.shift_id=s.id and (
   (s.status not in ('assigned','checked_in') and upper(s.period)<now()-interval '12 hours')
   or exists(select from public.profiles p where (p.deleted_at is not null or p.id=p_subject)
    and (p.id=s.provider_id or exists(select from public.households h where h.id=s.household_id and h.owner_id=p.id))));
$$;
create function private.erase_ride_work_calendar_locations() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform private.purge_ride_work_calendar_locations(new.id); return null; end $$;
create trigger erase_ride_work_calendar_locations after update of deleted_at on public.profiles for each row
 when(new.deleted_at is not null and old.deleted_at is null) execute function private.erase_ride_work_calendar_locations();
alter function private.purge_ride_safety() rename to purge_ride_safety_before_calendar_areas;
create function private.purge_ride_safety() returns void language sql security definer set search_path='' as $$
 select private.purge_ride_safety_before_calendar_areas();
 select private.purge_ride_work_calendar_locations();
$$;
revoke all on function private.lock_ride_calendar_work_areas(uuid,uuid,uuid),private.remember_ride_calendar_work(uuid),
 private.freeze_ride_work_calendar_location(),private.guard_ride_work_area_change(),
 private.purge_ride_work_calendar_locations(uuid),private.erase_ride_work_calendar_locations(),
 private.purge_ride_safety_before_calendar_areas(),private.purge_ride_safety()
 from public,anon,authenticated,service_role;

-- The historical area can differ from today's household. Export the subject's own
-- retained commitment/location, without the driver, client or household identifier.
alter function public.ride_export_my_data() rename to ride_export_before_calendar_areas;
alter function public.ride_export_before_calendar_areas() set schema private;
create function public.ride_export_my_data() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare data jsonb:=private.ride_export_before_calendar_areas(); me uuid:=auth.uid();
begin
 return data||jsonb_build_object('work_calendar_locations',coalesce((select jsonb_agg(jsonb_build_object(
  'kind',x.kind,'id',x.id,'environment',x.environment,'area',x.area,'starts_at',lower(x.period),'ends_at',upper(x.period))
  order by lower(x.period),x.kind,x.id) from (
   select 'booking'::text as kind,b.id,f.environment,f.area,b.period from private.ride_work_calendar_locations f
    join public.bookings b on b.id=f.booking_id left join public.households h on h.id=b.household_id
    where me in (b.provider_id,b.client_id,h.owner_id)
   union all
   select 'shift',s.id,f.environment,f.area,s.period from private.ride_work_calendar_locations f
    join public.shifts s on s.id=f.shift_id join public.households h on h.id=s.household_id
    where me in (s.provider_id,h.owner_id)
  ) x),'[]'::jsonb));
end $$;
create or replace view public.my_ride_data_export with(security_invoker=true) as
 select auth.uid() as id,public.ride_export_my_data() as mobility where auth.uid() is not null;
revoke all on function private.ride_export_before_calendar_areas() from public,anon,authenticated,service_role;
revoke all on function public.ride_export_my_data() from public,anon,service_role;
grant execute on function public.ride_export_my_data() to authenticated;
