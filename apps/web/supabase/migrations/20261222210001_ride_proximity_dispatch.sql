-- Plan DM-03: the dispatch by position. In a market in the mode "proximity", an immediate ride is offered to the nearest
-- driver who can take it, one at a time, and the search ends on the server. Everything else keeps the dispatch by areas.
--
--   * the source of candidates changes in the two places that already chose them: private.ride_approach_plan (offer and
--     acceptance) and private.ride_capacity_candidates (price, class and quote). Both call private.ride_nearby_plan.
--   * eligibility, the timed offer, the acceptance, the exclusion of overlapping rides and the states do not change.
--   * no distance is computed here: it comes from private.ride_nearby_drivers (plan DM-01).
--   * in the live network, turning the mode on takes evidence, validity and two administrators (DD132).

-- ── The mode of a market, with evidence and validity ──
alter table private.ride_market_dispatch
  add column evidence_ref text check (evidence_ref is null or length(trim(evidence_ref)) between 1 and 160),
  add column valid_until timestamptz;

-- As in 20261222190001, and an approval that ended goes back to the dispatch by areas at that instant.
create or replace function private.ride_dispatch_config(p_env text, p_area text) returns private.ride_market_dispatch
language plpgsql stable security definer set search_path = '' as $$
declare v private.ride_market_dispatch;
begin
  select d.* into v from private.ride_market_areas a
    join private.ride_market_dispatch d on d.environment = a.environment and d.market = a.market
    where a.environment = p_env and a.area = p_area;
  if not found then
    v.environment := p_env;
    v.market := (select a.market from private.ride_market_areas a where a.environment = p_env and a.area = p_area);
    v.mode := 'areas';
  elsif v.valid_until <= now() then
    v.mode := 'areas';
  end if;
  return v;
end $$;

-- What applies to one leg. By position only the first leg of a ride asked for now, with a measured route: a scheduled
-- ride, a continuation and a leg without a point have no "near me now" to look for.
create function private.ride_leg_dispatch(l public.ride_legs) returns private.ride_market_dispatch
language plpgsql stable security definer set search_path = '' as $$
declare v private.ride_market_dispatch := private.ride_dispatch_config(l.environment, l.origin);
begin
  if v.mode = 'proximity' and (l.seq <> 1 or l.route_case_id is null or l.pickup_at > now() + interval '15 minutes'
     or exists (select from public.rides r where r.id = l.ride_id and r.scheduled_at is not null)
     or exists (select from private.ride_quotes q where q.id = l.source_quote_id and q.scheduled_at is not null)) then
    v.mode := 'areas';
  end if;
  return v;
end $$;

-- ── The plan of one driver, by position ──
-- Minutes and metres to the pickup, and the time the ride takes from this driver, starting now. Empty when the driver is
-- not near, not heard from, on a ride, out of the shift, or has something else in that time. Until a router orders the
-- candidates (plan DM-07), the way is the straight line times a factor, at one speed.
create function private.ride_nearby_plan(p_driver uuid, p_cfg private.ride_market_dispatch, p_point jsonb, p_origin text,
  p_destination text, p_minutes integer, p_return_minutes integer, p_leg uuid)
returns table (minutes integer, meters integer, driver_slot tstzrange)
language sql stable security definer set search_path = '' as $$
  with near as (
    select greatest(1, ceil(n.meters * p_cfg.detour_factor * 60 / (p_cfg.fallback_kmh * 1000.0)))::int as minutes,
      round(n.meters * p_cfg.detour_factor)::int as meters
    from private.ride_nearby_drivers(p_cfg.environment, p_cfg.market, (p_point ->> 'lat')::float8, (p_point ->> 'lng')::float8,
      p_cfg.radius_m, 1, p_cfg.fresh_seconds, p_driver) n
  ), plan as (
    select near.*, tstzrange(now(), now() + make_interval(mins => near.minutes + p_minutes), '[)') as slot,
      tstzrange(now(), now() + make_interval(mins => near.minutes + p_minutes + p_return_minutes), '[)') as busy
    from near join private.ride_network f on f.environment = p_cfg.environment and near.minutes <= f.max_approach_minutes
  )
  select p.minutes, p.meters, p.slot from plan p
  where (exists (select from private.ride_driver_shifts s where s.driver_id = p_driver and s.period operator(pg_catalog.@>) p.busy)
      or (p_cfg.environment = 'simulation' and not exists (select from private.ride_driver_shifts s where s.driver_id = p_driver)))
    and not exists (select from public.bookings b where b.provider_id = p_driver
      and b.status in ('requested', 'accepted', 'paid', 'in_progress') and b.period operator(pg_catalog.&&) p.busy)
    and not exists (select from public.shifts s where s.provider_id = p_driver
      and s.status in ('assigned', 'checked_in') and s.period operator(pg_catalog.&&) p.busy)
    and not exists (select from public.ride_legs o where o.driver_id = p_driver and o.id is distinct from p_leg
      and (o.status = 'unknown' or (o.status in ('accepted', 'arriving', 'boarded')
        and coalesce(o.driver_slot, o.slot) operator(pg_catalog.&&) p.busy)))
    and private.ride_shuttle_calendar_fits(p_driver, p_cfg.environment, 'leg', p_leg, p.busy, p_origin,
      case when p_return_minutes > 0 then p_origin else p_destination end, now() + make_interval(mins => p.minutes))
    -- The next ride already accepted: with no declared way to it, the longest approach the network allows is kept free
    and not exists (
      select from private.ride_dispatch_calendar(p_driver, p_cfg.environment) nx cross join private.ride_network f
      where f.environment = p_cfg.environment and nx.active and (nx.kind, nx.id) is distinct from ('leg', p_leg)
        and nx.pickup_at >= now()
        and upper(p.busy) + make_interval(mins => coalesce(private.ride_calendar_transfer_minutes(p_cfg.environment,
          case when p_return_minutes > 0 then p_origin else p_destination end, nx.origin, nx.pickup_at), f.max_approach_minutes)) > nx.pickup_at)
$$;

-- The pickup of a measured route, while the server keeps it.
create function private.ride_pickup_point(p_route uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pt.actual_pickup, pt.origin) from private.ride_route_points pt where pt.route_id = p_route and pt.delete_by > now()
$$;

create function private.ride_approach_plan_nearby(p_driver uuid, l public.ride_legs)
returns table (minutes integer, meters integer, driver_slot tstzrange)
language sql stable security definer set search_path = '' as $$
  select p.* from private.ride_nearby_plan(p_driver, private.ride_leg_dispatch(l), private.ride_pickup_point(l.route_case_id),
    l.origin, l.destination, l.duration_minutes,
    coalesce((select b.return_minutes from private.ride_leg_blocks b where b.leg_id = l.id), 0), l.id) p
$$;

-- ── First place: the plan of an offer and of an acceptance ──
alter function private.ride_approach_plan(uuid, public.ride_legs) rename to ride_approach_plan_areas;
create function private.ride_approach_plan(p_driver uuid, l public.ride_legs) returns table (minutes integer, driver_slot tstzrange)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (private.ride_leg_dispatch(l)).mode = 'proximity' then
    return query select p.minutes, p.driver_slot from private.ride_approach_plan_nearby(p_driver, l) p;
  else
    return query select p.minutes, p.driver_slot from private.ride_approach_plan_areas(p_driver, l) p;
  end if;
end $$;

alter function private.driver_offer_metrics(uuid, public.ride_legs) rename to driver_offer_metrics_areas;
create function private.driver_offer_metrics(p_driver uuid, l public.ride_legs) returns table (minutes integer, meters integer, cost_cents integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (private.ride_leg_dispatch(l)).mode = 'proximity' then
    return query select p.minutes, p.meters,
        case when f.cost_per_km_cents is not null then
          ((((q.legs -> (l.quote_seq - 1)) ->> 'meters')::bigint + p.meters) * f.cost_per_km_cents + 500)::bigint / 1000 end::integer
      from private.ride_approach_plan_nearby(p_driver, l) p
        join private.ride_quotes q on q.id = l.source_quote_id
        left join private.ride_driver_preferences f on f.driver_id = p_driver;
  else
    return query select m.minutes, m.meters, m.cost_cents from private.driver_offer_metrics_areas(p_driver, l) m;
  end if;
end $$;

-- ── Second place: who could take a ride that does not exist yet ──
-- The estimate is priced in memory and has no route: it says where the pickup is through workeasy.ride_pickup, which lasts
-- one transaction. Up to the 50 nearest are looked at.
alter function private.ride_capacity_candidates(private.ride_route_cases, timestamptz) rename to ride_capacity_candidates_areas;
create function private.ride_capacity_candidates(c private.ride_route_cases, depart timestamptz)
returns table (driver_id uuid, minutes integer, occupied tstzrange)
language plpgsql stable set search_path = '' as $$
declare
  v_cfg private.ride_market_dispatch := private.ride_dispatch_config(c.environment, c.origin_area);
  v_point jsonb;
begin
  if v_cfg.mode <> 'proximity' or depart > now() + interval '15 minutes' then
    return query select a.driver_id, a.minutes, a.occupied from private.ride_capacity_candidates_areas(c, depart) a;
    return;
  end if;
  v_point := case when c.id is not null then private.ride_pickup_point(c.id)
    else nullif(current_setting('workeasy.ride_pickup', true), '')::jsonb end;
  if v_point is null then return; end if;
  return query
    select n.driver_id, p.minutes, p.driver_slot
    from private.ride_nearby_drivers(v_cfg.environment, v_cfg.market, (v_point ->> 'lat')::float8, (v_point ->> 'lng')::float8,
        v_cfg.radius_m, 50, v_cfg.fresh_seconds) n
      cross join lateral private.ride_nearby_plan(n.driver_id, v_cfg, v_point, c.origin_area, c.destination_area, c.minutes, 0, null) p
    where n.driver_id is distinct from c.passenger_id;
end $$;

-- As in 20261222150001, and the pickup goes along, for the search by position.
drop function public.ride_estimate_options(uuid, text, text, int, int);
create function public.ride_estimate_options(p_user uuid, p_origin text, p_destination text, p_meters int, p_minutes int,
  p_lat double precision default null, p_lng double precision default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c private.ride_route_cases;
  k private.ride_markets;
begin
  if not private.ride_quote_open() or (p_user is null and not private.ride_guest_price_on()) then raise exception 'ride_feature_disabled'; end if;
  c.environment := private.ride_env();
  if p_meters is null or p_meters not between 1 and 100000 or p_minutes is null or p_minutes not between 1 and 240 then
    raise exception 'invalid_route_measurement';
  end if;
  if not coalesce(private.ride_area_allowed(c.environment, p_origin, 'quote') and private.ride_area_allowed(c.environment, p_destination, 'quote'), false) then
    raise exception 'route_unavailable';
  end if;
  -- Only in memory. A visitor has no id: the nil one is nobody's, and it keeps the arrival in the answer.
  c.passenger_id := coalesce(p_user, '00000000-0000-0000-0000-000000000000');
  c.origin_area := p_origin;
  c.destination_area := p_destination;
  c.meters := p_meters;
  c.minutes := p_minutes;
  k := private.ride_market_for(c.environment, p_origin, p_destination);
  perform set_config('workeasy.ride_pickup',
    case when p_lat is null or p_lng is null then '' else jsonb_build_object('lat', p_lat, 'lng', p_lng)::text end, true);
  return jsonb_build_object('market', k.code, 'currency', k.currency,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('code', o -> 'code', 'label', o -> 'label', 'fare_cents', o -> 'fare_cents',
        'available', o -> 'available', 'approach_minutes', o -> 'approach_minutes', 'duration_minutes', o -> 'duration_minutes') order by i), '[]')
      from jsonb_array_elements(private.ride_class_list(c, c.passenger_id, now(), null)) with ordinality e (o, i)));
end $$;

-- ── The dispatch ──
alter table private.ride_dispatch_rounds add column started_at timestamptz not null default now();

-- A ride of one person, on its own and of a single leg: the search that ends by itself. A transport to a service and a
-- ride of several legs keep looking for as long as the dispatch by areas would.
create function private.ride_leg_alone(l public.ride_legs) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.rides r where r.id = l.ride_id and r.booking_id is null)
    and not exists (select from public.ride_legs o where o.ride_id = l.ride_id and o.id <> l.id)
$$;

-- Called by private.dispatch_ride_leg, which holds the lock of the leg: the end of the search, the expiry of an offer
-- and an acceptance are one after the other, never together.
create function private.dispatch_ride_leg_nearby(l public.ride_legs, r private.ride_dispatch_rounds, p_cfg private.ride_market_dispatch)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := statement_timestamp();
  v_alone boolean := private.ride_leg_alone(l);
  v_end timestamptz := case when v_alone then r.started_at + make_interval(secs => p_cfg.search_seconds) else l.pickup_at + interval '10 minutes' end;
  v_wave int := private.driver_wave_size(l, p_cfg.wave_size);
  v_point jsonb := private.ride_pickup_point(l.route_case_id);
  v_open int;
  v_tried int;
  v_cap int;
  v_added int := 0;
  v_driver uuid;
begin
  if v_alone and v_end <= v_now then
    -- Nobody accepted in time. The trigger of the state withdraws what is open and closes the round
    update public.ride_legs set status = 'cancelled', updated_at = now() where id = l.id and status = 'requested';
    update private.ride_dispatch_rounds set status = 'no_driver' where leg_id = l.id;
    return;
  end if;
  update private.ride_driver_offers o set state = case when o.expires_at <= v_now then 'expired' else 'withdrawn' end
    where o.leg_id = l.id and o.generation = r.generation and o.state = 'offered'
      and (o.expires_at <= v_now or not private.ride_offer_eligible(o.driver_id, l));
  if v_end <= v_now then
    update private.ride_dispatch_rounds set status = 'no_driver' where leg_id = l.id;
    return;
  end if;

  -- Up to max_candidates drivers, and up to two more in place of those who refused
  select count(*) filter (where o.state = 'offered'), count(*) filter (where o.state <> 'withdrawn'),
      least(8, p_cfg.max_candidates + least(2, count(*) filter (where o.state = 'declined')))
    into v_open, v_tried, v_cap
    from private.ride_driver_offers o where o.leg_id = l.id and o.generation = r.generation;
  -- An offer of less than 5 seconds is one that nobody can read
  if v_open < v_wave and v_tried < v_cap and v_point is not null and v_end >= v_now + interval '5 seconds' then
    for v_driver in
      select n.driver_id from private.ride_nearby_drivers(p_cfg.environment, p_cfg.market, (v_point ->> 'lat')::float8,
          (v_point ->> 'lng')::float8, p_cfg.radius_m, 50, p_cfg.fresh_seconds) n
        where not exists (select from private.ride_driver_offers o where o.leg_id = l.id and o.generation = r.generation
          and o.driver_id = n.driver_id and o.state <> 'withdrawn')
        order by private.driver_queue_order(n.driver_id, l) nulls last, n.meters, n.driver_id
    loop
      exit when v_open >= v_wave or v_tried >= v_cap;
      continue when not private.ride_offer_eligible(v_driver, l);
      -- One open offer per driver. Whoever finds the driver taken by another search looks at the next one, without
      -- waiting; the reading after the lock sees an offer that was committed in between
      continue when not pg_try_advisory_xact_lock(hashtextextended('ride-offer:' || v_driver::text, 0));
      continue when exists (select from private.ride_driver_offers o where o.driver_id = v_driver and o.state = 'offered' and o.expires_at > v_now);
      insert into private.ride_driver_offers (leg_id, generation, driver_id, state, offered_at, expires_at, approach_minutes, approach_meters, driver_cents, cost_cents)
        select l.id, r.generation, v_driver, 'offered', v_now, least(v_end, v_now + make_interval(secs => p_cfg.offer_seconds)),
          m.minutes, m.meters, l.driver_cents, m.cost_cents from private.driver_offer_metrics(v_driver, l) m
        on conflict (leg_id, generation, driver_id) do update set state = 'offered', revision = private.ride_driver_offers.revision + 1,
          offered_at = excluded.offered_at, expires_at = excluded.expires_at, approach_minutes = excluded.approach_minutes,
          approach_meters = excluded.approach_meters, cost_cents = excluded.cost_cents
          where private.ride_driver_offers.state = 'withdrawn';
      if found then
        v_open := v_open + 1;
        v_tried := v_tried + 1;
        v_added := v_added + 1;
      end if;
    end loop;
  end if;
  update private.ride_dispatch_rounds set
      status = case when v_open > 0 then 'offered' when v_tried >= v_cap then 'no_driver' else 'waiting' end,
      -- Somebody may come near or online at any moment: with nobody to call, look again in 5 seconds
      next_scan = least(v_end, case when v_open > 0 then (select min(o.expires_at) from private.ride_driver_offers o
          where o.leg_id = l.id and o.generation = r.generation and o.state = 'offered')
        when v_tried >= v_cap then v_end else v_now + interval '5 seconds' end)
    where leg_id = l.id;
  if v_added > 0 and l.environment = 'live' then perform private.dispatch_ride_alerts(); end if;
end $$;

-- As in 20261127110201, with one new line: a leg by position goes to the function above.
create or replace function private.dispatch_ride_leg(p_leg uuid) returns void language plpgsql security definer set search_path='' as $$
declare l public.ride_legs; cfg private.ride_dispatch_rules; r private.ride_dispatch_rounds; near private.ride_market_dispatch;
 active int; added int; cutoff timestamptz;
begin
 select * into l from public.ride_legs where id=p_leg for update skip locked;
 if not found then return; end if;
 select * into cfg from private.ride_dispatch_rules where environment=l.environment and enabled;
 if not found then return; end if;
 insert into private.ride_dispatch_rounds(leg_id) values(p_leg) on conflict do nothing;
 select * into strict r from private.ride_dispatch_rounds where leg_id=p_leg;
 if l.status<>'requested' then
   update private.ride_driver_offers set state=case when driver_id=l.driver_id and l.status='accepted' then 'assigned' else 'withdrawn' end
    where leg_id=p_leg and generation=r.generation and state='offered';
   update private.ride_dispatch_rounds set status=case when l.driver_id is not null then 'assigned' else 'closed' end where leg_id=p_leg;
   return;
 end if;
 near:=private.ride_leg_dispatch(l);
 if near.mode='proximity' then perform private.dispatch_ride_leg_nearby(l,r,near); return; end if;
 cutoff:=l.pickup_at+interval '10 minutes';
 update private.ride_driver_offers o set state=case when o.expires_at<=statement_timestamp() then 'expired' else 'withdrawn' end
   where o.leg_id=p_leg and o.generation=r.generation and o.state='offered'
     and (o.expires_at<=statement_timestamp() or not private.ride_offer_eligible(o.driver_id,l));
 if cutoff<=statement_timestamp() then
   update private.ride_dispatch_rounds set status='no_driver' where leg_id=p_leg;
   return;
 end if;
 select count(*) into active from private.ride_driver_offers where leg_id=p_leg and generation=r.generation and state='offered';
 cfg.wave_size:=private.driver_wave_size(l,cfg.wave_size);
 if active<cfg.wave_size then
   insert into private.ride_driver_offers(leg_id,generation,driver_id,state,offered_at,expires_at,approach_minutes,approach_meters,driver_cents,cost_cents)
    select p_leg,r.generation,d.id,'offered',statement_timestamp(),least(cutoff,statement_timestamp()+make_interval(secs=>cfg.lifetime_seconds)),
      m.minutes,m.meters,l.driver_cents,m.cost_cents
    from public.ride_drivers d cross join lateral private.driver_offer_metrics(d.id,l) m
    left join private.ride_driver_interest i on i.leg_id=l.id and i.driver_id=d.id
    where d.environment=l.environment and d.online and private.ride_offer_eligible(d.id,l)
     and not exists(select from private.ride_driver_offers prior where prior.leg_id=p_leg and prior.generation=r.generation and prior.driver_id=d.id and prior.state<>'withdrawn')
    order by private.driver_queue_order(d.id,l) nulls last,i.at nulls last,m.minutes,d.id limit(cfg.wave_size-active) on conflict(leg_id,generation,driver_id) do update
     set state='offered',revision=private.ride_driver_offers.revision+1,offered_at=excluded.offered_at,expires_at=excluded.expires_at,
       approach_minutes=excluded.approach_minutes,approach_meters=excluded.approach_meters,cost_cents=excluded.cost_cents
     where private.ride_driver_offers.state='withdrawn';
   get diagnostics added=row_count;
 else added:=0; end if;
 update private.ride_dispatch_rounds set status=case when active+added>0 then 'offered' else 'waiting' end,
   next_scan=least(cutoff,coalesce((select min(expires_at) from private.ride_driver_offers where leg_id=p_leg and generation=r.generation and state='offered'),statement_timestamp()+interval '1 minute'))
   where leg_id=p_leg;
 -- Existing push dispatcher checks its gate and Vault. Cron separately retries leased, unacknowledged deliveries.
 if added>0 and l.environment='live' then perform private.dispatch_ride_alerts(); end if;
end $$;

-- What is due in the markets by position: an offer that expired, a search with nobody to call, a search that ended.
-- The job of one minute (workeasy-recover-driver-offers) stays as it is and covers this one if it stops.
create function private.recover_proximity_dispatch() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_leg uuid;
  v_count integer := 0;
begin
  if not exists (select from private.ride_market_dispatch where mode = 'proximity') then return 0; end if;
  for v_leg in
    select l.id from public.ride_legs l join private.ride_dispatch_rounds r on r.leg_id = l.id
      where l.status = 'requested' and r.next_scan <= statement_timestamp()
        and (r.status in ('waiting', 'offered') or (r.status = 'no_driver' and private.ride_leg_alone(l)))
        and (private.ride_leg_dispatch(l)).mode = 'proximity'
      order by r.next_scan, l.id limit 100
  loop
    begin
      perform private.dispatch_ride_leg(v_leg);
      v_count := v_count + 1;
    exception when others then
      -- One leg with a problem does not stop the search of the others. It is tried again in a minute
      raise warning 'recover_proximity_dispatch: leg % failed: % %', v_leg, sqlstate, sqlerrm;
      update private.ride_dispatch_rounds set next_scan = statement_timestamp() + interval '1 minute' where leg_id = v_leg;
    end;
  end loop;
  return v_count;
end $$;
select cron.schedule('workeasy-offer-expiry-fast', '5 seconds', 'select private.recover_proximity_dispatch()');
-- It writes 17 thousand lines a day in the history of the scheduler, which nothing cleans. Only its own lines go
select cron.schedule('workeasy-offer-expiry-history', '20 5 * * *',
  $$delete from cron.job_run_details d using cron.job j where j.jobid = d.jobid and j.jobname = 'workeasy-offer-expiry-fast' and d.end_time < now() - interval '3 days'$$);

-- One open request per passenger. ride_request_confirm already asks this; here it also holds for the other ways to ask,
-- because by position one person with two searches would take two drivers from the others.
create function private.guard_single_ride_search() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v public.rides;
begin
  select * into strict v from public.rides where id = new.ride_id;
  if v.booking_id is null and (private.ride_leg_dispatch(new)).mode = 'proximity'
     -- Without waiting: a second request at the same instant is refused, not queued
     and (not pg_try_advisory_xact_lock(hashtextextended('ride-passenger:' || v.passenger_id::text, 0))
       or private.ride_other_open(v.passenger_id, (select q.request_key from private.ride_quotes q where q.id = v.quote_id))) then
    raise exception 'ride_already_requested';
  end if;
  return new;
end $$;
create trigger ride_single_search before insert on public.ride_legs
  for each row when (new.status = 'requested' and new.seq = 1) execute function private.guard_single_ride_search();

-- ── Turning it on in the live network: evidence, validity and two administrators (DD132) ──
insert into private.ride_activation_domains (domain, label, position) values ('proximity', 'Despacho por posição', 130);

create function private.ride_proximity_state(p_market text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('market', k.code, 'enabled', coalesce(d.mode = 'proximity' and (d.valid_until is null or d.valid_until > now()), false),
      'offer_seconds', coalesce(d.offer_seconds, 20), 'max_candidates', coalesce(d.max_candidates, 6), 'radius_m', coalesce(d.radius_m, 4000),
      'evidence_ref', d.evidence_ref, 'valid_until', private.ride_activation_ts(d.valid_until))
    from private.ride_markets k left join private.ride_market_dispatch d on d.environment = k.environment and d.market = k.code
    where k.environment = 'live' and k.code = p_market
$$;
create function private.ride_proximity_target(p jsonb) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or exists (select from jsonb_object_keys(p) k where k <> 'market')
     or private.ride_proximity_state(p ->> 'market') is null then raise exception 'invalid_input'; end if;
  return p ->> 'market';
end $$;
create function private.ride_activation_state_proximity(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$ select private.ride_proximity_state(p -> 'target' ->> 'market') $$;
create function private.ride_activation_live_proximity(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.ride_proximity_state(k.code)
      || jsonb_build_object('location', coalesce((select s.location_enabled from private.ride_signal_settings s), false)) order by k.code), '[]') from private.ride_markets k where k.environment = 'live'
$$;
create function private.ride_activation_check_proximity(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_market text := private.ride_proximity_target(p -> 'target');
begin
  if p -> 'payload' is distinct from '{}'::jsonb then raise exception 'invalid_input'; end if;
  -- Without the position of the drivers, nobody would be found
  if not coalesce((select s.location_enabled from private.ride_signal_settings s), false) then raise exception 'ride_feature_disabled'; end if;
  return jsonb_build_object('target', jsonb_build_object('market', v_market), 'payload', '{}'::jsonb,
    'after', private.ride_proximity_state(v_market) || jsonb_build_object('enabled', true, 'evidence_ref', p ->> 'evidence_ref', 'valid_until', p ->> 'valid_until'));
end $$;
create function private.ride_activation_apply_proximity(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_market text := private.ride_proximity_target(p -> 'target');
begin
  insert into private.ride_market_dispatch as d (environment, market, mode, evidence_ref, valid_until, updated_by)
    values ('live', v_market, 'proximity', p ->> 'evidence_ref', (p ->> 'valid_until')::timestamptz, auth.uid())
    on conflict (environment, market) do update set mode = 'proximity', evidence_ref = excluded.evidence_ref,
      valid_until = excluded.valid_until, updated_by = excluded.updated_by, updated_at = now();
  return private.ride_proximity_state(v_market);
end $$;
create function private.ride_activation_disable_proximity(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_market text := private.ride_proximity_target(p -> 'target');
  v_before jsonb;
begin
  perform from private.ride_market_dispatch where environment = 'live' and market = v_market for update;
  v_before := private.ride_proximity_state(v_market);
  update private.ride_market_dispatch set mode = 'areas', updated_by = auth.uid(), updated_at = now() where environment = 'live' and market = v_market;
  return jsonb_build_object('target', jsonb_build_object('market', v_market), 'before', v_before, 'after', private.ride_proximity_state(v_market));
end $$;

-- The screen "O que está ligado" and the notice of what is about to expire
alter function private.ride_domain_active(text) rename to ride_domain_active_before_proximity;
create function private.ride_domain_active(p_domain text) returns int
language sql stable security definer set search_path = '' as $$
  select case when p_domain = 'proximity' then (select count(*)::int from private.ride_market_dispatch d
      where d.environment = 'live' and d.mode = 'proximity' and (d.valid_until is null or d.valid_until > now()))
    else private.ride_domain_active_before_proximity(p_domain) end
$$;
alter function private.expiring_items(timestamptz) rename to expiring_items_before_proximity;
create function private.expiring_items(p_now timestamptz default now())
returns table (item text, label text, due_at timestamptz, days_left int)
language sql stable security definer set search_path = '' as $$
  select * from private.expiring_items_before_proximity(p_now)
  union all
  select 'ride_proximity', 'Despacho por posição', d.due_at, private.sp_date(d.due_at) - private.sp_date(p_now)
    from (select min(m.valid_until) as due_at from private.ride_market_dispatch m
      where m.environment = private.ride_env() and m.mode = 'proximity' and m.valid_until > p_now - interval '30 days') d
    where d.due_at is not null
$$;

revoke all on function private.ride_leg_dispatch(public.ride_legs),
  private.ride_nearby_plan(uuid, private.ride_market_dispatch, jsonb, text, text, integer, integer, uuid), private.ride_pickup_point(uuid),
  private.ride_approach_plan_nearby(uuid, public.ride_legs), private.ride_approach_plan(uuid, public.ride_legs),
  private.driver_offer_metrics(uuid, public.ride_legs), private.ride_capacity_candidates(private.ride_route_cases, timestamptz),
  public.ride_estimate_options(uuid, text, text, int, int, double precision, double precision), private.ride_leg_alone(public.ride_legs),
  private.dispatch_ride_leg_nearby(public.ride_legs, private.ride_dispatch_rounds, private.ride_market_dispatch),
  private.recover_proximity_dispatch(), private.guard_single_ride_search(), private.ride_proximity_state(text), private.ride_proximity_target(jsonb),
  private.ride_activation_state_proximity(jsonb), private.ride_activation_live_proximity(jsonb), private.ride_activation_check_proximity(jsonb),
  private.ride_activation_apply_proximity(jsonb), private.ride_activation_disable_proximity(jsonb), private.ride_domain_active(text),
  private.expiring_items(timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.ride_estimate_options(uuid, text, text, int, int, double precision, double precision) to service_role;
