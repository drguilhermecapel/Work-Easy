-- Plan DM-07: who arrives first by road goes first, and every question to a map provider is counted.
--
-- The dispatch by position chose the nearest driver in a straight line. A river, an expressway or a one-way street
-- between the two makes that one arrive last. When the ride is asked for, the server now asks a router, once, how
-- long each of the 8 nearest takes, and the search follows that order for a minute.

-- The question and its answer. Goes with the position of the driver (offline, or an hour without contact).
create table private.ride_candidate_rank (
  route_case_id uuid not null references private.ride_route_cases (id) on delete cascade,
  driver_id uuid not null references private.ride_driver_positions (driver_id) on delete cascade,
  request uuid not null,
  slot smallint not null,
  lat double precision not null,
  lng double precision not null,
  seconds integer check (seconds between 0 and 14400),
  meters integer check (meters between 0 and 100000),
  -- True without a time: the router found no way by road from there
  answered boolean not null default false,
  ranked_at timestamptz not null default now(),
  primary key (route_case_id, driver_id)
);
comment on table private.ride_candidate_rank is
  'Tempo por rua de cada motorista próximo até o embarque (DM-07). Vale 60 segundos e até o motorista andar 300 m.';
create index ride_candidate_rank_driver on private.ride_candidate_rank (driver_id);
create index ride_candidate_rank_age on private.ride_candidate_rank (ranked_at);

-- No person, no place: how many questions each provider answered in a day.
create table private.ride_provider_usage (
  day date not null,
  provider text not null check (provider ~ '^[a-z]{2,40}$'),
  kind text not null check (kind in ('route', 'matrix', 'geocode')),
  calls integer not null default 0,
  failures integer not null default 0,
  primary key (day, provider, kind)
);
comment on table private.ride_provider_usage is 'Consultas por provedor de mapas e por dia, com as que falharam (DM-07). Guardadas por 90 dias.';
alter table private.ride_candidate_rank enable row level security;
alter table private.ride_provider_usage enable row level security;
revoke all on private.ride_candidate_rank, private.ride_provider_usage from public, anon, authenticated, service_role;

-- Whether the order of an offer came from the road or from the straight line. Null in the dispatch by areas.
alter table private.ride_driver_offers add column by_road boolean;

create function public.ride_provider_used(p_provider text, p_kind text, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_day date := private.sp_date(now());
begin
  insert into private.ride_provider_usage as u (day, provider, kind, calls, failures)
    values (v_day, p_provider, p_kind, 1, case when p_ok then 0 else 1 end)
    on conflict (day, provider, kind) do update set calls = u.calls + 1, failures = u.failures + excluded.failures;
  delete from private.ride_provider_usage where day < v_day - 90;
end $$;

-- The pickup and the drivers around it, for the router: rounded, in an order that says nothing about who they are.
-- Null when there is nothing to order: another kind of dispatch, no driver near, or an order made just now.
create function public.ride_rank_input(p_route uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c private.ride_route_cases;
  v_cfg private.ride_market_dispatch;
  v_point jsonb;
  v_request uuid := gen_random_uuid();
begin
  select * into c from private.ride_route_cases r where r.id = p_route and r.environment = private.ride_env()
    and r.booking_id is null and r.valid_until > now() for update;
  if not found or not exists (select from private.ride_network n where n.environment = c.environment and n.module_enabled and n.dispatch_enabled) then
    return null;
  end if;
  v_cfg := private.ride_dispatch_config(c.environment, c.origin_area);
  v_point := private.ride_pickup_point(c.id);
  if v_cfg.mode is distinct from 'proximity' or v_point is null
     or exists (select from private.ride_candidate_rank k where k.route_case_id = c.id and k.ranked_at > now() - interval '20 seconds') then
    return null;
  end if;
  delete from private.ride_candidate_rank k where k.route_case_id = c.id or k.ranked_at < now() - interval '10 minutes';
  insert into private.ride_candidate_rank (route_case_id, driver_id, request, slot, lat, lng)
    select c.id, near.driver_id, v_request, row_number() over (order by random()), near.lat, near.lng
    from (select n.driver_id, p.lat, p.lng
      from private.ride_nearby_drivers(v_cfg.environment, v_cfg.market, (v_point ->> 'lat')::float8, (v_point ->> 'lng')::float8,
          v_cfg.radius_m, 9, v_cfg.fresh_seconds) n
        join private.ride_driver_positions p on p.driver_id = n.driver_id
      where n.driver_id is distinct from c.passenger_id
      order by n.meters limit 8) near;
  if not found then return null; end if;
  return jsonb_build_object('request', v_request,
    'pickup', jsonb_build_array(round((v_point ->> 'lng')::numeric, 4), round((v_point ->> 'lat')::numeric, 4)),
    'drivers', (select jsonb_agg(jsonb_build_array(round(k.lng::numeric, 3), round(k.lat::numeric, 3)) order by k.slot)
      from private.ride_candidate_rank k where k.request = v_request and k.route_case_id = c.id));
end $$;

-- One entry per driver, in the order they were given; null for who has no way by road.
create function public.ride_rank_commit(p_route uuid, p_request uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 8 then raise exception 'invalid_input'; end if;
  update private.ride_candidate_rank k set answered = true, seconds = (e.v ->> 'seconds')::int, meters = (e.v ->> 'meters')::int
    from jsonb_array_elements(p_rows) with ordinality e (v, n)
    where k.route_case_id = p_route and k.request = p_request and k.slot = e.n;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.ride_provider_used(text, text, boolean), public.ride_rank_input(uuid), public.ride_rank_commit(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.ride_provider_used(text, text, boolean), public.ride_rank_input(uuid), public.ride_rank_commit(uuid, uuid, jsonb) to service_role;

-- How long a driver takes to the pickup: by road while the answer is fresh, or by the straight line as before.
-- by_road is null for who the router found no way from: the straight line would call that one near, so it goes last.
create function private.ride_approach_way(p_cfg private.ride_market_dispatch, p_driver uuid, p_route uuid, p_meters integer)
returns table (seconds integer, meters integer, by_road boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(r.seconds, ceil(p_meters * p_cfg.detour_factor * 3600 / (p_cfg.fallback_kmh * 1000.0))::int),
    coalesce(r.meters, round(p_meters * p_cfg.detour_factor)::int), case when r.seconds is not null then true when r.answered then null else false end
  from (select) one left join lateral (
    select ceil(k.seconds * private.ride_eta_factor(p_cfg.environment, p_cfg.market, 'pickup', now()))::int as seconds, k.meters, k.answered
    from private.ride_candidate_rank k join private.ride_driver_positions p on p.driver_id = k.driver_id
    where k.route_case_id = p_route and k.driver_id = p_driver and k.answered
      and k.ranked_at > now() - interval '60 seconds'
      and private.ride_point_distance(jsonb_build_object('lat', p.lat, 'lng', p.lng), jsonb_build_object('lat', k.lat, 'lng', k.lng)) < 300
  ) r on true
$$;
revoke all on function private.ride_approach_way(private.ride_market_dispatch, uuid, uuid, integer) from public, anon, authenticated, service_role;

drop function private.ride_nearby_plan(uuid, private.ride_market_dispatch, jsonb, text, text, integer, integer, uuid);
CREATE FUNCTION private.ride_nearby_plan(p_driver uuid, p_cfg private.ride_market_dispatch, p_point jsonb, p_origin text, p_destination text, p_minutes integer, p_return_minutes integer, p_leg uuid, p_route uuid default null)
 RETURNS TABLE(minutes integer, meters integer, driver_slot tstzrange)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with near as (
    select greatest(1, ceil(w.seconds / 60.0))::int as minutes, w.meters
    from private.ride_nearby_drivers(p_cfg.environment, p_cfg.market, (p_point ->> 'lat')::float8, (p_point ->> 'lng')::float8,
      p_cfg.radius_m, 1, p_cfg.fresh_seconds, p_driver) n
      cross join lateral private.ride_approach_way(p_cfg, p_driver, p_route, n.meters) w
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
$function$;
revoke all on function private.ride_nearby_plan(uuid, private.ride_market_dispatch, jsonb, text, text, integer, integer, uuid, uuid)
  from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.ride_approach_plan_nearby(p_driver uuid, l ride_legs)
 RETURNS TABLE(minutes integer, meters integer, driver_slot tstzrange)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.* from private.ride_nearby_plan(p_driver, private.ride_leg_dispatch(l), private.ride_pickup_point(l.route_case_id),
    l.origin, l.destination, l.duration_minutes,
    coalesce((select b.return_minutes from private.ride_leg_blocks b where b.leg_id = l.id), 0), l.id, l.route_case_id) p
$function$;

CREATE OR REPLACE FUNCTION private.ride_capacity_candidates(c private.ride_route_cases, depart timestamp with time zone)
 RETURNS TABLE(driver_id uuid, minutes integer, occupied tstzrange)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
      cross join lateral private.ride_nearby_plan(n.driver_id, v_cfg, v_point, c.origin_area, c.destination_area, c.minutes, 0, null, c.id) p
    where n.driver_id is distinct from c.passenger_id;
end $function$;

CREATE OR REPLACE FUNCTION private.dispatch_ride_leg_nearby(l ride_legs, r private.ride_dispatch_rounds, p_cfg private.ride_market_dispatch)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_by_road boolean;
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
    for v_driver, v_by_road in
      select n.driver_id, w.by_road from private.ride_nearby_drivers(p_cfg.environment, p_cfg.market, (v_point ->> 'lat')::float8,
          (v_point ->> 'lng')::float8, p_cfg.radius_m, 50, p_cfg.fresh_seconds) n
        cross join lateral private.ride_approach_way(p_cfg, n.driver_id, l.route_case_id, n.meters) w
        where not exists (select from private.ride_driver_offers o where o.leg_id = l.id and o.generation = r.generation
          and o.driver_id = n.driver_id and o.state <> 'withdrawn')
        order by private.driver_queue_order(n.driver_id, l) nulls last, w.by_road is null, w.seconds, n.meters, n.driver_id
    loop
      exit when v_open >= v_wave or v_tried >= v_cap;
      continue when not private.ride_offer_eligible(v_driver, l);
      -- One open offer per driver. Whoever finds the driver taken by another search looks at the next one, without
      -- waiting; the reading after the lock sees an offer that was committed in between
      continue when not pg_try_advisory_xact_lock(hashtextextended('ride-offer:' || v_driver::text, 0));
      continue when exists (select from private.ride_driver_offers o where o.driver_id = v_driver and o.state = 'offered' and o.expires_at > v_now);
      insert into private.ride_driver_offers (leg_id, generation, driver_id, state, offered_at, expires_at, approach_minutes, approach_meters, driver_cents, cost_cents, by_road)
        select l.id, r.generation, v_driver, 'offered', v_now, least(v_end, v_now + make_interval(secs => p_cfg.offer_seconds)),
          m.minutes, m.meters, l.driver_cents, m.cost_cents, coalesce(v_by_road, false) from private.driver_offer_metrics(v_driver, l) m
        on conflict (leg_id, generation, driver_id) do update set state = 'offered', revision = private.ride_driver_offers.revision + 1,
          offered_at = excluded.offered_at, expires_at = excluded.expires_at, approach_minutes = excluded.approach_minutes,
          approach_meters = excluded.approach_meters, cost_cents = excluded.cost_cents, by_road = excluded.by_road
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
end $function$;

-- Where the dispatch is by position nobody measures by hand: the server says so, and the function asks for a new try.
CREATE OR REPLACE FUNCTION public.ride_measure_input(p_route uuid, p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c private.ride_route_cases;pt private.ride_route_points;
begin
 if not private.ride_active_user(p_user) or not exists(select from private.ride_network where environment=private.ride_env()
   and module_enabled and quote_enabled) then raise exception 'not_allowed'; end if;
 select * into c from private.ride_route_cases where id=p_route and environment=private.ride_env() and p_user in (passenger_id,client_id) for share;
 if not found or not private.ride_active_user(c.passenger_id) or (c.client_id is not null and not private.ride_active_user(c.client_id))
   or c.valid_until<=now() then raise exception 'route_unavailable'; end if;
 select * into pt from private.ride_route_points where route_id=c.id and delete_by>now();
 if not found then raise exception 'route_unavailable'; end if;
 if c.status='verified' then return jsonb_build_object('verified',true); end if;
 if c.status<>'awaiting_review' or c.reviewer_id is not null or not private.ride_point_in_scope(c.environment,c.origin_area,pt.origin)
    or not private.ride_point_in_scope(c.environment,c.destination_area,pt.destination)
    or exists(select from jsonb_array_elements(pt.stops) s where not private.ride_point_in_scope(c.environment,null,s)) then raise exception 'route_unavailable'; end if;
 return jsonb_build_object('version',pt.route_version,
   'proximity',coalesce((private.ride_dispatch_config(c.environment,c.origin_area)).mode='proximity',false),'coordinates',(
   select jsonb_agg(jsonb_build_array(p->'lng',p->'lat') order by n)
   from jsonb_array_elements(jsonb_build_array(pt.origin)||pt.stops||jsonb_build_array(pt.destination)) with ordinality e(p,n)));
end $function$;

CREATE OR REPLACE FUNCTION private.ops_daily_counts(p_now timestamp with time zone DEFAULT now())
 RETURNS TABLE(id text, label text, occurrences bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select * from (values
    ('S01', 'Eventos de pagamento não concluídos há mais de 10 min',
      (select count(*) from public.payment_events
        where processed_at is null and created_at < p_now - interval '10 minutes')),
    ('S03', 'Falhas e não verificados do webhook (2 dias)',
      (select count(*) from public.audit_log
        where action in ('payment_event.failed', 'payment_event.unverified') and at > p_now - interval '2 days')),
    ('S06', 'Pago com atendimento que não avançou',
      (select count(*) from public.payments p join public.bookings b on b.id = p.booking_id
        where p.status in ('received', 'confirmed') and b.status in ('requested', 'accepted', 'canceled'))),
    ('S07', 'Cobrança pendente vencida com atendimento aceito',
      (select count(*) from public.payments p join public.bookings b on b.id = p.booking_id
        where p.status = 'pending' and b.status = 'accepted' and p.due_date < private.sp_date(p_now))),
    ('S10', 'Conta de recebimento presa',
      (select count(*) from public.provider_payment_accounts a
        where a.status in ('creating', 'key_not_stored', 'key_not_returned')
           or (a.status = 'active' and a.api_key_secret_id is null))),
    ('S16', 'Avisos que falharam nas últimas 24 horas',
      (select count(*) from public.notifications where status = 'failed' and created_at > p_now - interval '24 hours')),
    ('S17', 'Avisos presos em envio',
      (select count(*) from public.notifications
        where status = 'sending' and (claimed_at is null or claimed_at < p_now - interval '10 minutes'))),
    ('S18', 'Avisos na fila vencidos há mais de 5 min',
      (select count(*) from public.notifications where status = 'queued' and scheduled_for < p_now - interval '5 minutes')),
    ('S20', 'Fila vencida e nenhuma chamada do despachante em 10 min',
      (select case when exists (select 1 from public.notifications
                                 where status = 'queued' and scheduled_for < p_now - interval '5 minutes')
                    and not exists (select 1 from private.notify_dispatch_http_responses()
                                     where created > p_now - interval '10 minutes')
                   then 1 else 0 end::bigint)),
    ('S20b', 'Respostas do despachante com erro (24 h)',
      (select count(*) from private.notify_dispatch_http_responses()
        where created > p_now - interval '24 hours'
          and (status_code is distinct from 200 or timed_out or transport_error))),
    ('S21', 'Chaves do despachante ausentes no cofre (de 2)',
      (select 2 - count(*) from vault.secrets where name in ('notify_dispatch_url', 'cron_secret'))),
    -- Launch signals. L01: the date shown to the person has passed. While the review waits for the person there is
    -- no date and it does not count; without a date and with nothing to wait for (a switch or a policy changed), it does.
    ('L01', 'Cadastro com a previsão de resposta vencida',
      (select count(*) from public.providers where status = 'pending_review'
          and (review_due_at < private.sp_date(p_now) or (review_due_at is null and not private.review_waits_for_provider(id))))),
    ('L02', 'Pedido aberto sem proposta há mais de 2 h',
      (select count(*) from public.requests r
        where r.status = 'open' and r.created_at < p_now - interval '2 hours'
          and not exists (select 1 from public.proposals pr where pr.request_id = r.id))),
    ('L03', 'Disputa aberta há mais de 24 h',
      (select count(*) from public.bookings b
        where b.status = 'disputed'
          and coalesce((select max(e.at) from public.booking_events e
                         where e.booking_id = b.id and e.to_status = 'disputed'), b.created_at) < p_now - interval '24 hours')),
    -- The ceilings are the free daily plans of the providers, checked on 2026-12-23. A router of ours has no ceiling
    ('L04', 'Serviço de mapas perto do limite grátis ou falhando (hoje e ontem)',
      (select count(*) from private.ride_provider_usage u
        left join (values ('openrouteservice', 'route', 2000), ('openrouteservice', 'matrix', 500), ('geoapify', 'geocode', 3000)) as plan(provider, kind, ceiling)
          using (provider, kind)
        where u.day >= private.sp_date(p_now) - 1
          and (u.calls >= plan.ceiling * 0.8 or (u.failures >= 10 and u.failures * 5 >= u.calls))))
  ) as signals(id, label, occurrences);
$function$;
