-- O17 catalog completion · PAR-605 (shared ride and shared corridor), REHEARSAL ONLY. Each
-- passenger asks with the seats wanted, the detour or the walk accepted and a price cap; the
-- server groups compatible itineraries into a trip and offers each passenger their own
-- proposal, accepted or declined individually. Seats are held per vehicle capacity under the
-- trip row lock, so the occupancy never exceeds the seats, whatever the writer. A passenger
-- reads only their own pickup, detour, price, alternative (the solo fare) and receipt, never
-- another passenger. Nothing is charged. Simulation alone gets fictitious policies, a corridor
-- and a pilot row ('ficticio-o17-e6c'); live keeps both codes in inventory.

-- ── Catalog ──
update private.ride_modalities set operational=true,flow='pool' where code='shared';
update private.ride_modalities set operational=true,flow='route_pool' where code='route_share';
update private.ride_market_modalities set status='pilot',authorization_ref='ficticio-o17-e6c',valid_until='infinity',
 note='Ensaio com dados fictícios, sem operação real. '||regexp_replace(note,'^Somente catálogo, sem fluxo operacional\. ','')
 where environment='simulation' and modality in ('shared','route_share');
update private.ride_market_modalities set note='Sem autorização registrada nesta praça. '||regexp_replace(note,'^Somente catálogo, sem fluxo operacional\. ','')
 where environment='live' and modality in ('shared','route_share');

-- ── Ledger ──
-- Grouping policy of a destination area: vehicle capacity, the share of the solo fare paid by
-- one seat (and by each extra seat) and the time window in which two pickups are compatible.
create table private.ride_pool_policies(
 environment text not null references private.ride_network(environment),
 destination_area text not null check(length(trim(destination_area)) between 1 and 120),
 seats_total smallint not null check(seats_total between 2 and 6),share_bps int not null check(share_bps between 1000 and 10000),
 extra_seat_bps int not null check(extra_seat_bps between 0 and 10000),window_minutes smallint not null check(window_minutes between 5 and 60),
 evidence_ref text not null check(length(trim(evidence_ref)) between 1 and 160),valid_until timestamptz not null,
 enabled boolean not null default false,primary key(environment,destination_area),
 constraint ride_pool_policies_live_evidence check(environment<>'live' or not enabled or (isfinite(valid_until) and evidence_ref !~* '^\s*(fict[ií]cio|ensaio)'))
);
-- A fixed corridor: ordered stops (walking minutes from the area, minutes after the departure)
-- towards one destination, at one price per seat.
create table private.ride_pool_corridors(
 id uuid primary key default gen_random_uuid(),environment text not null references private.ride_network(environment),
 label text not null check(length(trim(label)) between 1 and 80),destination_area text not null check(length(trim(destination_area)) between 1 and 120),
 seat_cents int not null check(seat_cents between 1 and 1000000),seats_total smallint not null check(seats_total between 1 and 20),
 minutes smallint not null check(minutes between 1 and 240),window_minutes smallint not null check(window_minutes between 5 and 90),
 evidence_ref text not null check(length(trim(evidence_ref)) between 1 and 160),valid_until timestamptz not null,
 enabled boolean not null default false,unique(environment,label),
 constraint ride_pool_corridors_live_evidence check(environment<>'live' or not enabled or (isfinite(valid_until) and evidence_ref !~* '^\s*(fict[ií]cio|ensaio)'))
);
create table private.ride_pool_stops(
 corridor_id uuid not null references private.ride_pool_corridors(id) on delete cascade,seq smallint not null check(seq between 1 and 8),
 area text not null check(length(trim(area)) between 1 and 120),label text not null check(length(trim(label)) between 1 and 80),
 walk_minutes smallint not null check(walk_minutes between 0 and 30),offset_minutes smallint not null check(offset_minutes between 0 and 239),
 primary key(corridor_id,seq),unique(corridor_id,area)
);
-- The daily departure times of a corridor, in São Paulo time. Departures are materialized from
-- it on demand for the request horizon, so a corridor never runs out of departures.
create table private.ride_pool_schedules(
 corridor_id uuid not null references private.ride_pool_corridors(id) on delete cascade,departs_local time not null,
 primary key(corridor_id,departs_local)
);
-- A grouped trip (kind shared: its pickup areas in order with their offsets) or a departure of a
-- corridor (kind route_share). minutes runs from the departure to the destination.
create table private.ride_pool_trips(
 id uuid primary key default gen_random_uuid(),environment text not null references private.ride_network(environment),
 kind text not null check(kind in ('shared','route_share')),corridor_id uuid references private.ride_pool_corridors(id),
 destination_area text not null check(length(trim(destination_area)) between 1 and 120),
 stops text[] not null default '{}' check(cardinality(stops)<=2),offsets int[] not null default '{}',
 departs_at timestamptz not null,minutes smallint not null check(minutes between 1 and 240),seats_total smallint not null check(seats_total between 1 and 20),
 state text not null default 'forming' check(state in ('forming','departed','cancelled')),created_at timestamptz not null default now(),closed_at timestamptz,
 unique(corridor_id,departs_at),check((kind='route_share')=(corridor_id is not null)),check(cardinality(stops)=cardinality(offsets)),
 check(kind='route_share' or cardinality(stops) between 1 and 2),check((state='forming')=(closed_at is null))
);
create index ride_pool_trips_open on private.ride_pool_trips(environment,kind,destination_area,departs_at) where state='forming';
-- One request per passenger and operation key, with its own proposal once grouped. The detour,
-- the walk and the price are checked against the passenger's own limits for any writer.
create table private.ride_pool_requests(
 id uuid primary key default gen_random_uuid(),environment text not null references private.ride_network(environment),
 kind text not null check(kind in ('shared','route_share')),passenger_id uuid not null references private.ride_subjects(id),operation_key uuid not null,
 origin_area text not null check(length(trim(origin_area)) between 1 and 120),destination_area text not null check(length(trim(destination_area)) between 1 and 120),
 pickup_at timestamptz not null,seats smallint not null check(seats between 1 and 3),
 max_detour_minutes smallint not null default 0 check(max_detour_minutes between 0 and 30),max_walk_minutes smallint not null default 0 check(max_walk_minutes between 0 and 30),
 price_cap_cents int not null check(price_cap_cents between 1 and 1000000),price_cents int not null check(price_cents between 1 and 1000000),
 solo_cents int check(solo_cents is null or solo_cents between 1 and 1000000),corridor_id uuid references private.ride_pool_corridors(id),
 state text not null default 'waiting' check(state in ('waiting','offered','accepted','declined','withdrawn','expired')),
 reason text check(reason is null or reason in ('no_match','seats_full','detour_above_limit','walk_above_limit','outside_window')),
 trip_id uuid references private.ride_pool_trips(id),stop_label text check(stop_label is null or length(trim(stop_label)) between 1 and 120),
 stop_at timestamptz,detour_minutes smallint,walk_minutes smallint,offered_at timestamptz,offer_expires_at timestamptz,accepted_at timestamptz,
 created_at timestamptz not null default now(),closed_at timestamptz,
 unique(passenger_id,operation_key),check(origin_area<>destination_area),check(price_cents<=price_cap_cents),
 check((kind='route_share')=(corridor_id is not null)),
 check(state<>'waiting' or trip_id is null),
 check(trip_id is null or (stop_label is not null and stop_at is not null and detour_minutes is not null and walk_minutes is not null
   and offered_at is not null and offer_expires_at is not null)),
 check(detour_minutes is null or detour_minutes between 0 and max_detour_minutes),
 check(walk_minutes is null or walk_minutes between 0 and max_walk_minutes),
 check((state in ('waiting','offered','accepted'))=(closed_at is null)),check(state<>'accepted' or accepted_at is not null)
);
create index ride_pool_requests_trip on private.ride_pool_requests(trip_id) where trip_id is not null;
create index ride_pool_requests_waiting on private.ride_pool_requests(environment,kind,destination_area,created_at) where state='waiting';
create index ride_pool_requests_passenger on private.ride_pool_requests(passenger_id,created_at desc);
-- One row per outcome. The row that answers the caller keeps the input and the answer, so a
-- replay returns exactly what was stored. Nothing is collected, so nothing can be due.
create table private.ride_pool_events(
 id bigint generated always as identity primary key,operation_key uuid not null,
 action text not null check(action in ('requested','offered','accepted','declined','withdrawn','released')),
 request_id uuid references private.ride_pool_requests(id) on delete set null,trip_id uuid references private.ride_pool_trips(id),
 actor_id uuid,actor_role text not null check(actor_role in ('passenger','system')),at timestamptz not null default clock_timestamp(),
 refund_due_cents int not null default 0 check(refund_due_cents=0),
 data jsonb not null default '{}' check(jsonb_typeof(data)='object' and pg_column_size(data)<=4096),
 unique(operation_key,action,request_id),check(actor_role<>'system' or actor_id is null)
);
create index ride_pool_events_actor on private.ride_pool_events(actor_id,operation_key);
do $$ declare t text; begin
 foreach t in array array['ride_pool_policies','ride_pool_corridors','ride_pool_stops','ride_pool_schedules','ride_pool_trips','ride_pool_requests','ride_pool_events'] loop
   execute format('alter table private.%I enable row level security',t);
   execute format('revoke all on private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- A held seat: an accepted proposal, or an offer still inside its answer window.
create function private.ride_pool_holds(r private.ride_pool_requests) returns boolean language sql stable set search_path='' as $$
 select r.state='accepted' or (r.state='offered' and r.offer_expires_at>now())
$$;
create function private.ride_pool_taken(p_trip uuid) returns int language sql stable security definer set search_path='' as $$
 select coalesce(sum(r.seats),0)::int from private.ride_pool_requests r where r.trip_id=p_trip and private.ride_pool_holds(r)
$$;
-- Any writer: identity and limits are frozen, states only move forward, a proposal keeps its
-- terms, and a seat becomes held only under the lock of its trip and within its capacity.
create function private.guard_ride_pool_request() returns trigger language plpgsql security definer set search_path='' as $$
declare t private.ride_pool_trips; v_held boolean:=false;
begin
 if tg_op='UPDATE' then
   if (new.id,new.environment,new.kind,new.passenger_id,new.operation_key,new.origin_area,new.destination_area,new.pickup_at,new.seats,
       new.max_detour_minutes,new.max_walk_minutes,new.price_cap_cents,new.price_cents,new.solo_cents,new.corridor_id,new.created_at)
      is distinct from (old.id,old.environment,old.kind,old.passenger_id,old.operation_key,old.origin_area,old.destination_area,old.pickup_at,old.seats,
       old.max_detour_minutes,old.max_walk_minutes,old.price_cap_cents,old.price_cents,old.solo_cents,old.corridor_id,old.created_at)
      or (old.state<>'waiting' and (new.trip_id,new.stop_label,new.stop_at,new.detour_minutes,new.walk_minutes,new.offered_at,new.offer_expires_at)
        is distinct from (old.trip_id,old.stop_label,old.stop_at,old.detour_minutes,old.walk_minutes,old.offered_at,old.offer_expires_at))
      or not (new.state=old.state or (old.state='waiting' and new.state in ('offered','withdrawn','expired'))
        or (old.state='offered' and new.state in ('accepted','declined','withdrawn','expired')) or (old.state='accepted' and new.state='withdrawn'))
      or (old.state='accepted' and new.accepted_at is distinct from old.accepted_at) then raise exception 'ride_pool_frozen'; end if;
   if old.state='offered' and new.state='accepted' and old.offer_expires_at<=now() then raise exception 'ride_pool_closed'; end if;
   v_held:=private.ride_pool_holds(old);
   new.closed_at:=case when new.state in ('waiting','offered','accepted') then null else coalesce(old.closed_at,now()) end;
 else
   if new.state not in ('waiting','offered') or new.accepted_at is not null then raise exception 'ride_pool_frozen'; end if;
   new.closed_at:=null;
 end if;
 if private.ride_pool_holds(new) and not v_held then
   select * into t from private.ride_pool_trips where id=new.trip_id for update;
   if not found or t.state<>'forming' or t.departs_at<=now() or t.environment<>new.environment or t.kind<>new.kind
      or t.destination_area<>new.destination_area or t.corridor_id is distinct from new.corridor_id then raise exception 'ride_pool_closed'; end if;
   if (select coalesce(sum(r.seats),0) from private.ride_pool_requests r where r.trip_id=t.id and r.id<>new.id and private.ride_pool_holds(r))
      +new.seats>t.seats_total then raise exception 'ride_pool_seats_full'; end if;
 end if;
 return new;
end $$;
create trigger ride_pool_request_guard before insert or update on private.ride_pool_requests
 for each row execute function private.guard_ride_pool_request();
-- A trip keeps its kind; once a passenger was offered it, also its shape. While it holds seats
-- it keeps its time and cannot shrink below them.
create function private.guard_ride_pool_trip() returns trigger language plpgsql security definer set search_path='' as $$
declare v_taken int:=private.ride_pool_taken(old.id);
begin
 if (new.id,new.environment,new.kind,new.corridor_id) is distinct from (old.id,old.environment,old.kind,old.corridor_id)
    or ((new.destination_area,new.stops,new.offsets,new.minutes) is distinct from (old.destination_area,old.stops,old.offsets,old.minutes)
      and exists(select from private.ride_pool_requests r where r.trip_id=old.id))
    or (old.state<>'forming' and new.state<>old.state)
    or (v_taken>0 and (new.departs_at<>old.departs_at or new.state='cancelled' or new.seats_total<v_taken)) then raise exception 'ride_pool_frozen'; end if;
 new.closed_at:=case when new.state='forming' then null else coalesce(old.closed_at,now()) end;
 return new;
end $$;
create trigger ride_pool_trip_guard before update on private.ride_pool_trips for each row execute function private.guard_ride_pool_trip();

-- ── Rehearsal seeds (simulation only) ──
insert into private.ride_pool_policies(environment,destination_area,seats_total,share_bps,extra_seat_bps,window_minutes,evidence_ref,valid_until,enabled)
 select 'simulation',a.area,3,7000,3000,20,'ficticio-o17-e6c','infinity',true from private.ride_market_areas a
 where a.environment='simulation' and a.area in ('Saúde','Jabaquara','Vila Mariana');
insert into private.ride_pool_corridors(environment,label,destination_area,seat_cents,seats_total,minutes,window_minutes,evidence_ref,valid_until,enabled)
 select 'simulation','Corredor de ensaio Vila Mariana–Jabaquara','Jabaquara',900,10,37,30,'ficticio-o17-e6c','infinity',true
 where exists(select from private.ride_market_areas where environment='simulation' and area='Jabaquara');
insert into private.ride_pool_stops(corridor_id,seq,area,label,walk_minutes,offset_minutes)
 select c.id,s.seq,s.area,s.label,s.walk,s.off from private.ride_pool_corridors c
 cross join (values(1,'Vila Mariana','Ponto de ensaio Vila Mariana',4,0),(2,'Saúde','Ponto de ensaio Saúde',6,19)) s(seq,area,label,walk,off)
 where c.environment='simulation';
insert into private.ride_pool_schedules(corridor_id,departs_local)
 select c.id,h.at from private.ride_pool_corridors c cross join (values(time '07:30'),(time '18:30')) h(at) where c.environment='simulation';

-- ── Helpers ──
-- The scheduled departures of a corridor after now and through p_until (at most nine São Paulo
-- days ahead) while the corridor is enabled and valid; materialized or not.
create function private.ride_pool_slots(p_corridor uuid,p_until timestamptz) returns setof timestamptz
language sql stable security definer set search_path='' as $$
 select s.at from private.ride_pool_corridors c join private.ride_pool_schedules h on h.corridor_id=c.id
 cross join generate_series(0,8) n cross join lateral (select (private.sp_date(now())+n+h.departs_local) at time zone 'America/Sao_Paulo' as at) s
 where c.id=p_corridor and c.enabled and s.at>now() and s.at<=p_until and s.at<c.valid_until
$$;
-- Materializes the scheduled departures of the corridors towards p_destination through p_until.
-- A departure that already exists (even cancelled) is kept. Callers hold ride_pool_lock.
create function private.ride_pool_roll(p_env text,p_destination text,p_until timestamptz) returns void
language sql security definer set search_path='' as $$
 insert into private.ride_pool_trips(environment,kind,corridor_id,destination_area,departs_at,minutes,seats_total)
 select c.environment,'route_share',c.id,c.destination_area,s.at,c.minutes,c.seats_total
 from private.ride_pool_corridors c cross join lateral private.ride_pool_slots(c.id,p_until) s(at)
 where c.environment=p_env and c.destination_area=p_destination
 on conflict(corridor_id,departs_at) do nothing
$$;
create function private.ride_pool_minutes(p_env text,p_from text,p_to text) returns int language sql stable security definer set search_path='' as $$
 select case when p_from=p_to then 0 else (select r.minutes from private.ride_routes r where r.environment=p_env and r.origin=p_from and r.destination=p_to) end
$$;
-- The solo alternative: the plain fare of the same route under the current tariff, extras aside.
create function private.ride_pool_solo(p_env text,p_origin text,p_destination text) returns int language sql stable security definer set search_path='' as $$
 select greatest(t.minimum_cents,t.base_cents+round(r.meters::numeric*t.km_cents/1000)::integer+r.minutes*t.minute_cents)
 from private.ride_routes r cross join lateral (select x.* from private.ride_tariffs x where x.environment=p_env and x.valid_from<=now()
   order by x.valid_from desc limit 1) t
 where r.environment=p_env and r.origin=p_origin and r.destination=p_destination
$$;
create function private.ride_pool_reason(p_a text,p_b text) returns text language sql immutable set search_path='' as $$
 select x from unnest(array['seats_full','detour_above_limit','walk_above_limit','outside_window','no_match']) with ordinality u(x,n)
 where x in (p_a,p_b) order by n limit 1
$$;
-- The terms of a request before any grouping: the price (fixed by the passenger's own route
-- and seats), the solo alternative and, for a corridor, the stop of the origin. Raises when the
-- modality, the area, the policy or the corridor does not cover the trip.
create function private.ride_pool_terms(p_env text,p_kind text,p_origin text,p_destination text,p_seats int,p_pickup timestamptz,p_slack int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p private.ride_pool_policies; c private.ride_pool_corridors; s private.ride_pool_stops; v_solo int; v_minutes int; v_price int;
begin
 v_solo:=private.ride_pool_solo(p_env,p_origin,p_destination);
 if p_kind='shared' then
   v_minutes:=private.ride_pool_minutes(p_env,p_origin,p_destination);
   select * into p from private.ride_pool_policies where environment=p_env and destination_area=p_destination and enabled
     and valid_until>=p_pickup+make_interval(mins=>coalesce(v_minutes,0)+p_slack);
   if p.environment is null or v_solo is null or v_minutes is null then raise exception 'ride_pool_unavailable'; end if;
   if p_seats>p.seats_total then raise exception 'ride_pool_seats_full'; end if;
   v_price:=greatest(1,(v_solo::bigint*(p.share_bps+(p_seats-1)*p.extra_seat_bps)/10000)::int);
 else
   select c0.* into c from private.ride_pool_corridors c0 join private.ride_pool_stops s0 on s0.corridor_id=c0.id and s0.area=p_origin
    where c0.environment=p_env and c0.destination_area=p_destination and c0.enabled
      and c0.valid_until>=p_pickup+make_interval(mins=>c0.minutes-s0.offset_minutes+c0.window_minutes)
    order by c0.seat_cents,c0.id limit 1;
   if c.id is null then raise exception 'ride_pool_unavailable'; end if;
   select * into strict s from private.ride_pool_stops where corridor_id=c.id and area=p_origin;
   v_minutes:=c.minutes-s.offset_minutes;
   v_price:=c.seat_cents*p_seats;
 end if;
 perform private.require_ride_modality(p_kind,p_origin,p_destination,p_pickup+make_interval(mins=>v_minutes+p_slack),p_pickup);
 if not private.ride_area_allowed(p_env,p_origin,'dispatch') or not private.ride_area_allowed(p_env,p_destination,'dispatch') then
   raise exception 'ride_modality_unavailable'; end if;
 return jsonb_build_object('kind',p_kind,'origin_area',p_origin,'destination_area',p_destination,'seats',p_seats,'price_cents',v_price,
   'solo_cents',v_solo,'minutes',v_minutes,'seats_total',coalesce(p.seats_total,c.seats_total),'window_minutes',coalesce(p.window_minutes,c.window_minutes),
   'corridor',case when c.id is not null then jsonb_build_object('id',c.id,'label',c.label,'seat_cents',c.seat_cents,'stop_label',s.label,
     'walk_minutes',s.walk_minutes) end,'charged_cents',0);
end $$;
-- What the passenger reads of their own request: never another passenger, only how many
-- other seats share the trip.
create function private.ride_pool_view(r private.ride_pool_requests) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',r.id,'kind',r.kind,'origin_area',r.origin_area,'destination_area',r.destination_area,'pickup_at',r.pickup_at,
  'seats',r.seats,'max_detour_minutes',r.max_detour_minutes,'max_walk_minutes',r.max_walk_minutes,'price_cap_cents',r.price_cap_cents,
  'price_cents',r.price_cents,'solo_cents',r.solo_cents,'charged_cents',0,'reason',case when r.state='waiting' then r.reason end,
  'state',case when (r.state='waiting' and r.pickup_at<=now()) or (r.state='offered' and r.offer_expires_at<=now()) then 'expired' else r.state end,
  'proposal',case when r.trip_id is not null then jsonb_build_object('stop_label',r.stop_label,'stop_at',r.stop_at,'detour_minutes',r.detour_minutes,
    'walk_minutes',r.walk_minutes,'departs_at',t.departs_at,'arrives_at',t.departs_at+make_interval(mins=>t.minutes::int),
    'answer_by',r.offer_expires_at,'other_seats',greatest(private.ride_pool_taken(t.id)-case when private.ride_pool_holds(r) then r.seats else 0 end,0),
    'corridor',(select c.label from private.ride_pool_corridors c where c.id=t.corridor_id)) end,
  'receipt',r.accepted_at is not null,'created_at',r.created_at,'closed_at',r.closed_at)
 from (select) z left join private.ride_pool_trips t on t.id=r.trip_id
$$;
create function private.ride_pool_replay(p_actor uuid,p_key uuid,p_action text,p_input jsonb) returns private.ride_pool_events
language plpgsql stable security definer set search_path='' as $$
declare e private.ride_pool_events;
begin
 select * into e from private.ride_pool_events where actor_id=p_actor and operation_key=p_key and actor_role='passenger'
   order by (action=p_action) desc,id limit 1;
 if found and (e.action<>p_action or e.data->'input' is distinct from p_input) then raise exception 'idempotency_conflict'; end if;
 return e;
end $$;
create function private.ride_pool_event(p_key uuid,p_action text,p_request uuid,p_trip uuid,p_actor uuid,p_data jsonb default '{}') returns void
language sql security definer set search_path='' as $$
 insert into private.ride_pool_events(operation_key,action,request_id,trip_id,actor_id,actor_role,data)
 values(p_key,p_action,p_request,p_trip,p_actor,case when p_actor is null then 'system' else 'passenger' end,coalesce(p_data,'{}'))
$$;
-- Grouping is serialized per environment, kind and destination; every writer takes it after
-- the passenger's own lock and before any trip or request row.
create function private.ride_pool_lock(p_env text,p_kind text,p_destination text) returns void language sql security definer set search_path='' as $$
 select pg_advisory_xact_lock(hashtextextended('ride_pool:'||p_env||':'||p_kind||':'||p_destination,0))
$$;
create function private.ride_pool_offer(p_request uuid,p_trip uuid,p_label text,p_at timestamptz,p_detour int,p_walk int,p_key uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 update private.ride_pool_requests set state='offered',reason=null,trip_id=p_trip,stop_label=p_label,stop_at=p_at,detour_minutes=p_detour,
   walk_minutes=p_walk,offered_at=now(),offer_expires_at=least(p_at,now()+interval '15 minutes') where id=p_request and state='waiting';
 perform private.ride_pool_event(p_key,'offered',p_request,p_trip,null,jsonb_build_object('stop_at',p_at,'detour_minutes',p_detour,'walk_minutes',p_walk));
end $$;
-- Whether a waiting request fits a trip that is already formed: null when it fits.
create function private.ride_pool_fit(r private.ride_pool_requests,t private.ride_pool_trips,
 out reason text,out stop_label text,out stop_at timestamptz,out detour int,out walk int)
language plpgsql stable security definer set search_path='' as $$
declare i int; v_window int; s private.ride_pool_stops; c private.ride_pool_corridors;
begin
 if t.kind='shared' then
   i:=array_position(t.stops,r.origin_area);
   select p.window_minutes into v_window from private.ride_pool_policies p where p.environment=t.environment and p.destination_area=t.destination_area and p.enabled;
   if i is null or v_window is null then reason:='no_match'; return; end if;
   stop_label:=r.origin_area; stop_at:=t.departs_at+make_interval(mins=>t.offsets[i]); walk:=0;
   detour:=t.minutes-t.offsets[i]-private.ride_pool_minutes(t.environment,r.origin_area,t.destination_area);
 else
   select * into c from private.ride_pool_corridors where id=t.corridor_id;
   select * into s from private.ride_pool_stops where corridor_id=t.corridor_id and area=r.origin_area;
   if s.corridor_id is null or not c.enabled or c.valid_until<t.departs_at+make_interval(mins=>t.minutes::int) then reason:='no_match'; return; end if;
   v_window:=c.window_minutes; stop_label:=s.label; stop_at:=t.departs_at+make_interval(mins=>s.offset_minutes::int); walk:=s.walk_minutes; detour:=0;
 end if;
 reason:=case when stop_at<=now() then 'no_match'
   when abs(extract(epoch from stop_at-r.pickup_at))>v_window*60 then 'outside_window'
   when detour is null or detour>r.max_detour_minutes then 'detour_above_limit'
   when walk>r.max_walk_minutes then 'walk_above_limit'
   when private.ride_pool_taken(t.id)+r.seats>t.seats_total then 'seats_full' end;
end $$;
-- Places one waiting request: first in a formed trip, else (shared only) with another waiting
-- request into a new trip, each passenger getting their own proposal. Null when offered,
-- otherwise the reason it stays waiting. Callers hold ride_pool_lock of its destination.
create function private.ride_pool_place(p_request uuid,p_key uuid,p_only_trip uuid default null) returns text
language plpgsql security definer set search_path='' as $$
declare r private.ride_pool_requests; w private.ride_pool_requests; t private.ride_pool_trips; p private.ride_pool_policies; f record;
 v_reason text; a private.ride_pool_requests; b private.ride_pool_requests; v_best int; v_trip uuid;
 v_first private.ride_pool_requests; v_second private.ride_pool_requests; m_ab int; m_bd int; m_ad int; v_detour int; v_try text;
begin
 select * into r from private.ride_pool_requests where id=p_request for update;
 if r.state<>'waiting' or r.pickup_at<=now() then return 'no_match'; end if;
 for t in select x.* from private.ride_pool_trips x where x.environment=r.environment and x.kind=r.kind and x.destination_area=r.destination_area
    and x.state='forming' and x.departs_at>now() and x.corridor_id is not distinct from r.corridor_id and (p_only_trip is null or x.id=p_only_trip)
    order by x.departs_at,x.id limit 50 loop
   f:=private.ride_pool_fit(r,t);
   if f.reason is null then
     perform private.ride_pool_offer(r.id,t.id,f.stop_label,f.stop_at,f.detour,f.walk,p_key);
     return null;
   end if;
   v_reason:=private.ride_pool_reason(v_reason,f.reason);
 end loop;
 if r.kind='shared' and p_only_trip is null then
   select * into p from private.ride_pool_policies where environment=r.environment and destination_area=r.destination_area and enabled and valid_until>now();
   for w in select x.* from private.ride_pool_requests x where x.environment=r.environment and x.kind='shared' and x.destination_area=r.destination_area
      and x.state='waiting' and x.pickup_at>now() and x.id<>r.id and x.passenger_id<>r.passenger_id order by x.created_at,x.id limit 50 for update loop
     exit when p.environment is null;
     if r.seats+w.seats>p.seats_total then v_reason:=private.ride_pool_reason(v_reason,'seats_full'); continue; end if;
     v_best:=null; v_try:=null;
     if w.origin_area=r.origin_area then
       if abs(extract(epoch from w.pickup_at-r.pickup_at))>p.window_minutes*60 then v_try:='outside_window';
       else v_best:=0; v_first:=case when w.pickup_at<=r.pickup_at then w else r end; v_second:=v_first; end if;
     else
       foreach a in array array[r,w] loop
         b:=case when a.id=r.id then w else r end;
         m_ab:=private.ride_pool_minutes(r.environment,a.origin_area,b.origin_area); m_bd:=private.ride_pool_minutes(r.environment,b.origin_area,r.destination_area);
         m_ad:=private.ride_pool_minutes(r.environment,a.origin_area,r.destination_area);
         if m_ab is null or m_bd is null or m_ad is null or m_ab+m_bd>240 then v_try:=private.ride_pool_reason(v_try,'no_match'); continue; end if;
         v_detour:=m_ab+m_bd-m_ad;
         if abs(extract(epoch from a.pickup_at+make_interval(mins=>m_ab)-b.pickup_at))>p.window_minutes*60 then v_try:=private.ride_pool_reason(v_try,'outside_window');
         elsif v_detour>a.max_detour_minutes then v_try:=private.ride_pool_reason(v_try,'detour_above_limit');
         elsif v_best is null or v_detour<v_best then v_best:=v_detour; v_first:=a; v_second:=b; end if;
       end loop;
     end if;
     if v_best is null then v_reason:=private.ride_pool_reason(v_reason,coalesce(v_try,'no_match')); continue; end if;
     if v_first.origin_area=v_second.origin_area then
       insert into private.ride_pool_trips(environment,kind,destination_area,stops,offsets,departs_at,minutes,seats_total)
       values(r.environment,'shared',r.destination_area,array[v_first.origin_area],array[0],v_first.pickup_at,
         private.ride_pool_minutes(r.environment,v_first.origin_area,r.destination_area),p.seats_total) returning id into v_trip;
     else
       m_ab:=private.ride_pool_minutes(r.environment,v_first.origin_area,v_second.origin_area);
       insert into private.ride_pool_trips(environment,kind,destination_area,stops,offsets,departs_at,minutes,seats_total)
       values(r.environment,'shared',r.destination_area,array[v_first.origin_area,v_second.origin_area],array[0,m_ab],v_first.pickup_at,
         m_ab+private.ride_pool_minutes(r.environment,v_second.origin_area,r.destination_area),p.seats_total) returning id into v_trip;
     end if;
     select * into strict t from private.ride_pool_trips where id=v_trip;
     foreach a in array array[w,r] loop
       f:=private.ride_pool_fit(a,t);
       if f.reason is not null then raise exception 'ride_pool_closed'; end if;
       perform private.ride_pool_offer(a.id,t.id,f.stop_label,f.stop_at,f.detour,f.walk,p_key);
     end loop;
     return null;
   end loop;
 end if;
 v_reason:=coalesce(v_reason,'no_match');
 update private.ride_pool_requests set reason=v_reason where id=r.id and reason is distinct from v_reason;
 return v_reason;
end $$;
-- After a seat is freed: lapsed offers leave the trip, waiting requests of the same trip shape
-- are offered the seats in arrival order, and a shared trip with nobody left is cancelled.
create function private.ride_pool_fill(p_trip uuid,p_key uuid) returns void language plpgsql security definer set search_path='' as $$
declare t private.ride_pool_trips; w uuid;
begin
 select * into t from private.ride_pool_trips where id=p_trip for update;
 if not found or t.state<>'forming' then return; end if;
 update private.ride_pool_requests set state='expired' where trip_id=t.id and state='offered' and offer_expires_at<=now();
 if t.departs_at>now() then
   for w in select x.id from private.ride_pool_requests x where x.environment=t.environment and x.kind=t.kind and x.destination_area=t.destination_area
      and x.corridor_id is not distinct from t.corridor_id and x.state='waiting' and x.pickup_at>now()
      and not exists(select from private.ride_pool_requests y where y.trip_id=t.id and y.passenger_id=x.passenger_id and private.ride_pool_holds(y))
      order by x.created_at,x.id limit 20 loop
     exit when private.ride_pool_taken(t.id)>=t.seats_total;
     perform private.ride_pool_place(w,p_key,t.id);
   end loop;
 end if;
 if t.kind='shared' and private.ride_pool_taken(t.id)=0 then update private.ride_pool_trips set state='cancelled' where id=t.id; end if;
end $$;
-- The caller's request, locked under the fixed order: passenger, destination, trip, request.
create function private.ride_pool_mine(p_uid uuid,p_request uuid) returns private.ride_pool_requests
language plpgsql security definer set search_path='' as $$
declare r private.ride_pool_requests;
begin
 perform pg_advisory_xact_lock(hashtextextended('ride_pool_passenger:'||p_uid::text,0));
 select * into r from private.ride_pool_requests where id=p_request and passenger_id=p_uid and environment=private.ride_env();
 if not found then raise exception 'not_allowed'; end if;
 perform private.ride_pool_lock(r.environment,r.kind,r.destination_area);
 if r.trip_id is not null then perform 1 from private.ride_pool_trips where id=r.trip_id for update; end if;
 select * into r from private.ride_pool_requests where id=p_request for update;
 return r;
end $$;

-- ── Passenger RPCs ──
-- Policies and corridors open now, the next departures of each corridor and the caller's own requests.
create function public.ride_pool_board() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env();
begin
 return jsonb_build_object('simulation',v_env='simulation','charged',false,
  'shared_destinations',coalesce((select jsonb_agg(jsonb_build_object('destination_area',p.destination_area,'seats_total',p.seats_total,
      'window_minutes',p.window_minutes) order by p.destination_area)
    from private.ride_pool_policies p where p.environment=v_env and p.enabled and p.valid_until>now()
      and private.ride_modality_issue(v_env,'shared',null,p.destination_area,now(),now()) is null),'[]'),
  'origins',coalesce((select jsonb_agg(distinct r.origin) from private.ride_routes r where r.environment=v_env
      and exists(select from private.ride_market_areas a where a.environment=v_env and a.area=r.origin)),'[]'),
  'corridors',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'label',c.label,'destination_area',c.destination_area,'seat_cents',c.seat_cents,
      'minutes',c.minutes,'stops',(select jsonb_agg(jsonb_build_object('area',s.area,'label',s.label,'walk_minutes',s.walk_minutes,
         'offset_minutes',s.offset_minutes) order by s.seq) from private.ride_pool_stops s where s.corridor_id=c.id),
      'departures',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'departs_at',d.departs_at,'seats_left',d.seats_left) order by d.departs_at)
         from (select u.* from (select x.id,x.departs_at,x.seats_total-private.ride_pool_taken(x.id) as seats_left from private.ride_pool_trips x
             where x.corridor_id=c.id and x.state='forming' and x.departs_at>now()
           union all select null,s.at,c.seats_total from private.ride_pool_slots(c.id,now()+interval '7 days') s(at)
             where not exists(select from private.ride_pool_trips x where x.corridor_id=c.id and x.departs_at=s.at)) u
           order by u.departs_at limit 10) d),'[]')) order by c.label)
    from private.ride_pool_corridors c where c.environment=v_env and c.enabled and c.valid_until>now()
      and private.ride_modality_issue(v_env,'route_share',(select s.area from private.ride_pool_stops s where s.corridor_id=c.id order by s.seq limit 1),
        c.destination_area,now(),now()) is null),'[]'),
  'my_requests',coalesce((select jsonb_agg(private.ride_pool_view(r) order by r.created_at desc,r.id)
    from (select x.* from private.ride_pool_requests x where x.passenger_id=v_uid and x.environment=v_env order by x.created_at desc,x.id limit 20) r),'[]'));
end $$;
-- The price, the solo alternative and (for a corridor) the stop and the walk, before any request.
create function public.ride_pool_estimate(p_kind text,p_origin text,p_destination text,p_seats int,p_pickup_at timestamptz) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module');
begin
 if p_kind is null or p_kind not in ('shared','route_share') or p_origin is null or p_destination is null or length(p_origin)>120 or length(p_destination)>120
   or p_origin=p_destination or p_seats is null or p_seats not between 1 and 3 or p_pickup_at is null or p_pickup_at<=now() or p_pickup_at>now()+interval '7 days' then
   raise exception 'invalid_input'; end if;
 return private.ride_pool_terms(private.ride_env(),p_kind,p_origin,p_destination,p_seats,p_pickup_at,0)
   ||jsonb_build_object('simulation',private.ride_env()='simulation');
end $$;
create function public.ride_pool_request(p_kind text,p_origin text,p_destination text,p_pickup_at timestamptz,p_seats int,
 p_max_detour_minutes int,p_max_walk_minutes int,p_price_cap_cents int,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('dispatch'); v_env text:=private.ride_env(); e private.ride_pool_events; v_input jsonb; v_terms jsonb;
 v_id uuid; v_reason text; r private.ride_pool_requests; v_result jsonb;
begin
 if p_key is null or p_kind is null or p_kind not in ('shared','route_share') or p_origin is null or p_destination is null
   or length(p_origin)>120 or length(p_destination)>120 or p_origin=p_destination or p_pickup_at is null or p_seats is null or p_seats not between 1 and 3
   or coalesce(p_max_detour_minutes,0) not between 0 and 30 or coalesce(p_max_walk_minutes,0) not between 0 and 30
   or p_price_cap_cents is null or p_price_cap_cents not between 1 and 1000000 then raise exception 'invalid_input'; end if;
 v_input:=jsonb_build_object('kind',p_kind,'origin',p_origin,'destination',p_destination,'pickup_at',p_pickup_at,'seats',p_seats,
   'max_detour',coalesce(p_max_detour_minutes,0),'max_walk',coalesce(p_max_walk_minutes,0),'cap',p_price_cap_cents);
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 e:=private.ride_pool_replay(v_uid,p_key,'requested',v_input);
 if e.id is not null then return e.data->'result'; end if;
 if p_pickup_at<=now()+interval '5 minutes' or p_pickup_at>now()+interval '7 days' then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ride_pool_passenger:'||v_uid::text,0));
 if (select count(*) from private.ride_pool_requests where passenger_id=v_uid and created_at>now()-interval '1 hour')>=20 then raise exception 'ride_quote_limit'; end if;
 v_terms:=private.ride_pool_terms(v_env,p_kind,p_origin,p_destination,p_seats,p_pickup_at,
   case when p_kind='shared' then coalesce(p_max_detour_minutes,0) else 0 end);
 if p_kind='route_share' and (v_terms#>>'{corridor,walk_minutes}')::int>coalesce(p_max_walk_minutes,0) then raise exception 'ride_pool_walk_above_limit'; end if;
 if (v_terms->>'price_cents')::int>p_price_cap_cents then raise exception 'ride_pool_price_above_cap'; end if;
 perform private.ride_pool_lock(v_env,p_kind,p_destination);
 update private.ride_pool_requests x set state='expired' where x.passenger_id=v_uid and x.environment=v_env and x.kind=p_kind
   and ((x.state='waiting' and x.pickup_at<=now()) or (x.state='offered' and x.offer_expires_at<=now()));
 -- The corridor departures around this pickup exist before it is placed.
 if p_kind='route_share' then perform private.ride_pool_roll(v_env,p_destination,p_pickup_at+interval '2 hours'); end if;
 if exists(select from private.ride_pool_requests x where x.passenger_id=v_uid and x.environment=v_env and x.kind=p_kind
    and x.state in ('waiting','offered','accepted') and coalesce(x.stop_at,x.pickup_at)>now()) then raise exception 'ride_already_requested'; end if;
 insert into private.ride_pool_requests(environment,kind,passenger_id,operation_key,origin_area,destination_area,pickup_at,seats,
   max_detour_minutes,max_walk_minutes,price_cap_cents,price_cents,solo_cents,corridor_id)
 values(v_env,p_kind,v_uid,p_key,p_origin,p_destination,p_pickup_at,p_seats,case when p_kind='shared' then coalesce(p_max_detour_minutes,0) else 0 end,
   case when p_kind='route_share' then coalesce(p_max_walk_minutes,0) else 0 end,p_price_cap_cents,(v_terms->>'price_cents')::int,
   (v_terms->>'solo_cents')::int,(v_terms#>>'{corridor,id}')::uuid) returning id into v_id;
 v_reason:=private.ride_pool_place(v_id,p_key);
 select * into strict r from private.ride_pool_requests where id=v_id;
 v_result:=private.ride_pool_view(r)||jsonb_build_object('grouped',v_reason is null,'reason',v_reason);
 perform private.ride_pool_event(p_key,'requested',v_id,r.trip_id,v_uid,jsonb_build_object('input',v_input,'result',v_result));
 return v_result;
end $$;
-- Each passenger answers their own proposal. Accepting needs the gates; declining never does.
create function public.ride_pool_answer(p_request uuid,p_accept boolean,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); e private.ride_pool_events; r private.ride_pool_requests; t private.ride_pool_trips; v_input jsonb; v_action text; v_result jsonb;
begin
 if p_accept then v_uid:=private.require_ride_feature('dispatch');
 elsif not private.ride_active_user(v_uid) then raise exception 'not_allowed'; end if;
 if p_request is null or p_accept is null or p_key is null then raise exception 'invalid_input'; end if;
 v_input:=jsonb_build_object('request',p_request,'accept',p_accept);
 v_action:=case when p_accept then 'accepted' else 'declined' end;
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 e:=private.ride_pool_replay(v_uid,p_key,v_action,v_input);
 if e.id is not null then return e.data->'result'; end if;
 r:=private.ride_pool_mine(v_uid,p_request);
 select * into t from private.ride_pool_trips where id=r.trip_id;
 if r.state<>'offered' or r.offer_expires_at<=now() or t.state is distinct from 'forming' or t.departs_at<=now() then raise exception 'ride_pool_closed'; end if;
 if p_accept then
   perform private.require_ride_modality(r.kind,r.origin_area,r.destination_area,t.departs_at+make_interval(mins=>t.minutes::int),r.stop_at);
   update private.ride_pool_requests set state='accepted',accepted_at=now() where id=r.id returning * into r;
 else
   update private.ride_pool_requests set state='declined' where id=r.id returning * into r;
   perform private.ride_pool_fill(t.id,p_key);
 end if;
 v_result:=private.ride_pool_view(r);
 perform private.ride_pool_event(p_key,v_action,r.id,t.id,v_uid,jsonb_build_object('input',v_input,'result',v_result));
 return v_result;
end $$;
-- Withdrawing stays possible whatever the gates say, until the passenger's own pickup.
create function public.ride_pool_withdraw(p_request uuid,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); e private.ride_pool_events; r private.ride_pool_requests; v_input jsonb; v_result jsonb;
begin
 if not private.ride_active_user(v_uid) then raise exception 'not_allowed'; end if;
 if p_request is null or p_key is null then raise exception 'invalid_input'; end if;
 v_input:=jsonb_build_object('request',p_request);
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 e:=private.ride_pool_replay(v_uid,p_key,'withdrawn',v_input);
 if e.id is not null then return e.data->'result'; end if;
 r:=private.ride_pool_mine(v_uid,p_request);
 if r.state not in ('waiting','offered','accepted') or (r.state='offered' and r.offer_expires_at<=now())
    or coalesce(r.stop_at,r.pickup_at)<=now() then raise exception 'ride_pool_closed'; end if;
 update private.ride_pool_requests set state='withdrawn' where id=r.id returning * into r;
 if r.trip_id is not null then perform private.ride_pool_fill(r.trip_id,p_key); end if;
 v_result:=private.ride_pool_view(r)||jsonb_build_object('refund_due_cents',0);
 perform private.ride_pool_event(p_key,'withdrawn',r.id,r.trip_id,v_uid,jsonb_build_object('input',v_input,'result',v_result));
 return v_result;
end $$;
-- The receipt of one passenger: their own route, seats and price. Nothing is charged.
create function public.ride_pool_receipt(p_request uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); r private.ride_pool_requests; t private.ride_pool_trips;
begin
 if not private.ride_active_user(v_uid) or p_request is null then raise exception 'not_allowed'; end if;
 select * into r from private.ride_pool_requests where id=p_request and passenger_id=v_uid and environment=private.ride_env() and accepted_at is not null;
 if not found then raise exception 'not_allowed'; end if;
 select * into strict t from private.ride_pool_trips where id=r.trip_id;
 return jsonb_build_object('request_id',r.id,'kind',r.kind,'simulation',r.environment='simulation','origin_area',r.origin_area,
   'destination_area',r.destination_area,'stop_label',r.stop_label,'stop_at',r.stop_at,'arrives_at',t.departs_at+make_interval(mins=>t.minutes::int),
   'seats',r.seats,'detour_minutes',r.detour_minutes,'walk_minutes',r.walk_minutes,'price_cents',r.price_cents,'solo_cents',r.solo_cents,
   'charged_cents',0,'refund_due_cents',0,'state',r.state,'accepted_at',r.accepted_at,'closed_at',r.closed_at);
end $$;

-- ── Registry (finance administrators, deployment environment, audited) ──
create function private.ride_pool_policy_view(p private.ride_pool_policies) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('destination_area',p.destination_area,'seats_total',p.seats_total,'share_bps',p.share_bps,'extra_seat_bps',p.extra_seat_bps,
   'window_minutes',p.window_minutes,'evidence_ref',p.evidence_ref,'valid_until',private.ride_registry_until(p.valid_until),'enabled',p.enabled)
$$;
create function private.ride_pool_corridor_view(c private.ride_pool_corridors) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'label',c.label,'destination_area',c.destination_area,'seat_cents',c.seat_cents,'seats_total',c.seats_total,
   'minutes',c.minutes,'window_minutes',c.window_minutes,'evidence_ref',c.evidence_ref,'valid_until',private.ride_registry_until(c.valid_until),'enabled',c.enabled,
   'stops',coalesce((select jsonb_agg(jsonb_build_object('area',s.area,'label',s.label,'walk_minutes',s.walk_minutes,'offset_minutes',s.offset_minutes) order by s.seq)
     from private.ride_pool_stops s where s.corridor_id=c.id),'[]'),
   'schedule',coalesce((select jsonb_agg(to_char(h.departs_local,'HH24:MI') order by h.departs_local) from private.ride_pool_schedules h where h.corridor_id=c.id),'[]'),
   'departures',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'departs_at',d.departs_at,'seats_total',d.seats_total,
       'seats_taken',private.ride_pool_taken(d.id),'state',d.state) order by d.departs_at,d.id)
     from (select x.* from private.ride_pool_trips x where x.corridor_id=c.id and x.departs_at>now()-interval '2 days' order by x.departs_at,x.id limit 60) d),'[]'))
$$;
-- Counts only: the registry never lists passengers.
create function public.admin_ride_pool_registry() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin();
begin
 return jsonb_build_object('simulation',v_env='simulation','areas',private.ride_registry_areas(v_env),
  'policies',coalesce((select jsonb_agg(private.ride_pool_policy_view(p) order by p.destination_area) from private.ride_pool_policies p where p.environment=v_env),'[]'),
  'corridors',coalesce((select jsonb_agg(private.ride_pool_corridor_view(c) order by c.label,c.id)
    from (select x.* from private.ride_pool_corridors x where x.environment=v_env order by x.label,x.id limit 100) c),'[]'),
  'open_trips',(select count(*) from private.ride_pool_trips t where t.environment=v_env and t.kind='shared' and t.state='forming' and t.departs_at>now()),
  'waiting_requests',(select count(*) from private.ride_pool_requests r where r.environment=v_env and r.state='waiting' and r.pickup_at>now()));
end $$;
create function public.admin_save_ride_pool_policy(p_destination text,p_seats_total int,p_share_bps int,p_extra_seat_bps int,p_window_minutes int,
 p_evidence_ref text,p_valid_until timestamptz,p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_pool_policies; n private.ride_pool_policies; v_dest text:=trim(p_destination); v_ev text:=trim(p_evidence_ref);
begin
 if not private.ride_registry_text(v_dest,120) or not private.ride_registry_text(v_ev,160) or p_seats_total is null or p_seats_total not between 2 and 6
   or p_share_bps is null or p_share_bps not between 1000 and 10000 or p_extra_seat_bps is null or p_extra_seat_bps not between 0 and 10000
   or p_window_minutes is null or p_window_minutes not between 5 and 60 or p_valid_until is null or p_enabled is null
   or not private.ride_registry_area(v_env,v_dest) then raise exception 'invalid_input'; end if;
 perform private.ride_registry_evidence(v_env,p_enabled,array[v_ev],p_valid_until);
 perform private.ride_pool_lock(v_env,'shared',v_dest);
 select * into o from private.ride_pool_policies where environment=v_env and destination_area=v_dest for update;
 insert into private.ride_pool_policies(environment,destination_area,seats_total,share_bps,extra_seat_bps,window_minutes,evidence_ref,valid_until,enabled)
 values(v_env,v_dest,p_seats_total,p_share_bps,p_extra_seat_bps,p_window_minutes,v_ev,p_valid_until,p_enabled)
 on conflict(environment,destination_area) do update set seats_total=excluded.seats_total,share_bps=excluded.share_bps,extra_seat_bps=excluded.extra_seat_bps,
   window_minutes=excluded.window_minutes,evidence_ref=excluded.evidence_ref,valid_until=excluded.valid_until,enabled=excluded.enabled returning * into n;
 if o is distinct from n then
   perform private.audit('ride.pool_policy_saved','ride_pool_policies',v_env||':'||v_dest,jsonb_build_object('created',o.environment is null,
     'seats_total',p_seats_total,'share_bps',p_share_bps,'extra_seat_bps',p_extra_seat_bps,'window_minutes',p_window_minutes,'evidence',v_ev,
     'until',p_valid_until,'enabled',p_enabled,'environment',v_env));
 end if;
 return private.ride_pool_policy_view(n);
end $$;
-- p_stops: [{area,label,walk_minutes,offset_minutes}] in boarding order, the first at offset 0.
-- Once a passenger asked for a corridor, its destination and stops are frozen.
create function public.admin_save_ride_pool_corridor(p_id uuid,p_label text,p_destination text,p_seat_cents int,p_seats_total int,p_minutes int,
 p_window_minutes int,p_stops jsonb,p_evidence_ref text,p_valid_until timestamptz,p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_pool_corridors; n private.ride_pool_corridors; v_label text:=trim(p_label);
 v_dest text:=trim(p_destination); v_ev text:=trim(p_evidence_ref); v_old jsonb; v_new jsonb;
begin
 if p_id is null or not private.ride_registry_text(v_label,80) or not private.ride_registry_text(v_dest,120) or not private.ride_registry_text(v_ev,160)
   or p_seat_cents is null or p_seat_cents not between 1 and 1000000 or p_seats_total is null or p_seats_total not between 1 and 20
   or p_minutes is null or p_minutes not between 1 and 240 or p_window_minutes is null or p_window_minutes not between 5 and 90
   or p_valid_until is null or p_enabled is null or not private.ride_registry_area(v_env,v_dest)
   or jsonb_typeof(p_stops) is distinct from 'array' or jsonb_array_length(p_stops) not between 1 and 8 or pg_column_size(p_stops)>2048 then
   raise exception 'invalid_input'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('area',trim(s->>'area'),'label',trim(s->>'label'),'walk_minutes',(s->>'walk_minutes')::int,
   'offset_minutes',(s->>'offset_minutes')::int) order by i),'[]') into v_new from jsonb_array_elements(p_stops) with ordinality x(s,i);
 if exists(select from jsonb_array_elements(v_new) with ordinality x(s,i) where not private.ride_registry_area(v_env,s->>'area') or s->>'area'=v_dest
      or not private.ride_registry_text(s->>'label',80) or (s->>'walk_minutes')::int not between 0 and 30
      or (s->>'offset_minutes')::int not between 0 and p_minutes-1 or (i=1 and (s->>'offset_minutes')::int<>0))
    or (select count(distinct s->>'area') from jsonb_array_elements(v_new) s)<>jsonb_array_length(v_new)
    or exists(select from jsonb_array_elements(v_new) with ordinality a(s,i) join jsonb_array_elements(v_new) with ordinality b(s,i) on b.i=a.i+1
      where (b.s->>'offset_minutes')::int<=(a.s->>'offset_minutes')::int) then raise exception 'invalid_input'; end if;
 perform private.ride_registry_evidence(v_env,p_enabled,array[v_ev],p_valid_until);
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 select * into o from private.ride_pool_corridors where id=p_id for update;
 if found and o.environment<>v_env then raise exception 'idempotency_conflict'; end if;
 if o.id is not null then perform private.ride_pool_lock(v_env,'route_share',o.destination_area); end if;
 perform private.ride_pool_lock(v_env,'route_share',v_dest);
 if exists(select from private.ride_pool_corridors x where x.environment=v_env and x.label=v_label and x.id<>p_id) then raise exception 'ride_registry_duplicate'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('area',s.area,'label',s.label,'walk_minutes',s.walk_minutes,'offset_minutes',s.offset_minutes) order by s.seq),'[]')
   into v_old from private.ride_pool_stops s where s.corridor_id=p_id;
 if o.id is not null and (v_old<>v_new or o.destination_area<>v_dest or o.minutes<>p_minutes)
    and exists(select from private.ride_pool_requests r where r.corridor_id=o.id) then raise exception 'ride_registry_frozen'; end if;
 if o.id is null then
   insert into private.ride_pool_corridors(id,environment,label,destination_area,seat_cents,seats_total,minutes,window_minutes,evidence_ref,valid_until,enabled)
   values(p_id,v_env,v_label,v_dest,p_seat_cents,p_seats_total,p_minutes,p_window_minutes,v_ev,p_valid_until,p_enabled) returning * into n;
 else
   update private.ride_pool_corridors set label=v_label,destination_area=v_dest,seat_cents=p_seat_cents,seats_total=p_seats_total,minutes=p_minutes,
     window_minutes=p_window_minutes,evidence_ref=v_ev,valid_until=p_valid_until,enabled=p_enabled where id=o.id returning * into n;
   update private.ride_pool_trips set destination_area=v_dest,minutes=p_minutes where corridor_id=o.id and state='forming'
     and (destination_area,minutes) is distinct from (v_dest,p_minutes::smallint);
 end if;
 if v_old is distinct from v_new then
   delete from private.ride_pool_stops where corridor_id=n.id;
   insert into private.ride_pool_stops(corridor_id,seq,area,label,walk_minutes,offset_minutes)
   select n.id,i,s->>'area',s->>'label',(s->>'walk_minutes')::int,(s->>'offset_minutes')::int from jsonb_array_elements(v_new) with ordinality x(s,i);
 end if;
 if o is distinct from n or v_old is distinct from v_new then
   perform private.audit('ride.pool_corridor_saved','ride_pool_corridors',n.id::text,jsonb_build_object('created',o.id is null,'label',v_label,
     'destination',v_dest,'seat_cents',p_seat_cents,'seats_total',p_seats_total,'minutes',p_minutes,'stops',jsonb_array_length(v_new),
     'evidence',v_ev,'until',p_valid_until,'enabled',p_enabled,'environment',v_env));
 end if;
 return private.ride_pool_corridor_view(n);
end $$;
create function public.admin_save_ride_pool_departure(p_id uuid,p_corridor uuid,p_departs_at timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); c private.ride_pool_corridors; o private.ride_pool_trips;
begin
 if p_id is null or p_corridor is null or p_departs_at is null or not isfinite(p_departs_at) then raise exception 'invalid_input'; end if;
 select * into c from private.ride_pool_corridors where id=p_corridor and environment=v_env;
 if not found then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 perform private.ride_pool_lock(v_env,'route_share',c.destination_area);
 select * into o from private.ride_pool_trips where id=p_id for update;
 if found then
   if o.corridor_id is distinct from c.id then raise exception 'idempotency_conflict'; end if;
   if o.departs_at=p_departs_at then return private.ride_pool_corridor_view(c); end if;
   if o.state<>'forming' or private.ride_pool_taken(o.id)>0 then raise exception 'ride_registry_frozen'; end if;
 end if;
 if p_departs_at<=now() or p_departs_at>now()+interval '180 days' then raise exception 'invalid_input'; end if;
 if exists(select from private.ride_pool_trips x where x.corridor_id=c.id and x.departs_at=p_departs_at and x.id<>p_id) then raise exception 'ride_registry_duplicate'; end if;
 if o.id is null then
   insert into private.ride_pool_trips(id,environment,kind,corridor_id,destination_area,departs_at,minutes,seats_total)
   values(p_id,v_env,'route_share',c.id,c.destination_area,p_departs_at,c.minutes,c.seats_total);
 else
   update private.ride_pool_trips set departs_at=p_departs_at where id=o.id;
 end if;
 perform private.audit('ride.pool_departure_saved','ride_pool_trips',p_id::text,jsonb_build_object('created',o.id is null,'corridor',c.id,
   'departs_at',p_departs_at,'environment',v_env));
 return private.ride_pool_corridor_view(c);
end $$;

-- ── Erasure ── Open requests of the person leave their trips (freed seats are offered again),
-- then the person's requests leave the ledger and the actor ids leave the events.
create function private.erase_ride_pool() returns trigger language plpgsql security definer set search_path='' as $$
declare r private.ride_pool_requests; v_key uuid:=gen_random_uuid();
begin
 for r in select x.* from private.ride_pool_requests x where x.passenger_id=new.id and x.state in ('waiting','offered','accepted') order by x.id loop
   perform private.ride_pool_lock(r.environment,r.kind,r.destination_area);
   update private.ride_pool_requests set state='withdrawn' where id=r.id;
   perform private.ride_pool_event(v_key,'released',r.id,r.trip_id,null,jsonb_build_object('reason','account_erased'));
   if r.trip_id is not null then perform private.ride_pool_fill(r.trip_id,v_key); end if;
 end loop;
 delete from private.ride_pool_requests where passenger_id=new.id;
 update private.ride_pool_events set actor_id=null,actor_role='system',data=data-'input'-'result' where actor_id=new.id;
 return null;
end $$;
create trigger erase_ride_pool after update of deleted_at on public.profiles for each row
 when(new.deleted_at is not null and old.deleted_at is null) execute function private.erase_ride_pool();

revoke all on function private.ride_pool_slots(uuid,timestamptz),private.ride_pool_roll(text,text,timestamptz),
 private.ride_pool_holds(private.ride_pool_requests),private.ride_pool_taken(uuid),private.guard_ride_pool_request(),
 private.guard_ride_pool_trip(),private.ride_pool_minutes(text,text,text),private.ride_pool_solo(text,text,text),private.ride_pool_reason(text,text),
 private.ride_pool_terms(text,text,text,text,int,timestamptz,int),private.ride_pool_view(private.ride_pool_requests),
 private.ride_pool_replay(uuid,uuid,text,jsonb),private.ride_pool_event(uuid,text,uuid,uuid,uuid,jsonb),private.ride_pool_lock(text,text,text),
 private.ride_pool_offer(uuid,uuid,text,timestamptz,int,int,uuid),private.ride_pool_fit(private.ride_pool_requests,private.ride_pool_trips),
 private.ride_pool_place(uuid,uuid,uuid),private.ride_pool_fill(uuid,uuid),private.ride_pool_mine(uuid,uuid),
 private.ride_pool_policy_view(private.ride_pool_policies),private.ride_pool_corridor_view(private.ride_pool_corridors),private.erase_ride_pool()
 from public,anon,authenticated,service_role;
revoke all on function public.ride_pool_board(),public.ride_pool_estimate(text,text,text,int,timestamptz),
 public.ride_pool_request(text,text,text,timestamptz,int,int,int,int,uuid),public.ride_pool_answer(uuid,boolean,uuid),public.ride_pool_withdraw(uuid,uuid),
 public.ride_pool_receipt(uuid),public.admin_ride_pool_registry(),
 public.admin_save_ride_pool_policy(text,int,int,int,int,text,timestamptz,boolean),
 public.admin_save_ride_pool_corridor(uuid,text,text,int,int,int,int,jsonb,text,timestamptz,boolean),
 public.admin_save_ride_pool_departure(uuid,uuid,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.ride_pool_board(),public.ride_pool_estimate(text,text,text,int,timestamptz),
 public.ride_pool_request(text,text,text,timestamptz,int,int,int,int,uuid),public.ride_pool_answer(uuid,boolean,uuid),public.ride_pool_withdraw(uuid,uuid),
 public.ride_pool_receipt(uuid),public.admin_ride_pool_registry(),
 public.admin_save_ride_pool_policy(text,int,int,int,int,text,timestamptz,boolean),
 public.admin_save_ride_pool_corridor(uuid,text,text,int,int,int,int,jsonb,text,timestamptz,boolean),
 public.admin_save_ride_pool_departure(uuid,uuid,timestamptz) to authenticated;
