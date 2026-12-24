-- Plan DM-06: one private realtime channel per ride. The passenger and the driver of an active ride receive its state
-- and the position of the car; nobody else may join. This file is the only owner of the rule "car visible since the
-- accept" (privacy item 1): per market, off by default, with evidence, validity and two administrators.
-- While live_updates_enabled is off, or where the realtime service does not exist (the CI), nothing is sent and the
-- screens keep reading public.ride_progress.

-- ── "Since the accept", per market ──
alter table private.ride_market_dispatch
  add column share_from_accept boolean not null default false,
  add column share_ref text check (share_ref is null or length(trim(share_ref)) between 1 and 160),
  add column share_until timestamptz;

-- A ride accepted for later is not shared before the way to the pickup can start (30 minutes, as in ride_base_command),
-- nor while the driver still carries somebody else: that would show where the other passenger is.
create function private.ride_share_from_accept(l public.ride_legs) returns boolean
language sql stable security definer set search_path = '' as $$
  select l.driver_id is not null and l.status in ('accepted', 'arriving', 'boarded')
    and exists (select from private.ride_market_areas a
      join private.ride_market_dispatch d on d.environment = a.environment and d.market = a.market
      where a.environment = l.environment and a.area = l.origin and d.share_from_accept and (d.share_until is null or d.share_until > now()))
    and (l.status <> 'accepted' or (l.pickup_at <= now() + interval '30 minutes'
      and not exists (select from public.ride_legs o where o.driver_id = l.driver_id and o.id <> l.id and o.status in ('arriving', 'boarded', 'unknown'))))
$$;

create or replace function public.ride_can_transmit(p_leg uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
 select exists(select from public.ride_legs l join public.rides r on r.id=l.ride_id
 join public.ride_drivers d on d.id=l.driver_id
 join public.profiles p on p.id=d.id and p.deleted_at is null
 cross join private.ride_signal_settings g
 where l.id=p_leg and l.driver_id=auth.uid() and private.ride_active_user(r.passenger_id) and (l.status in ('arriving','boarded') or (l.status='accepted' and private.ride_share_from_accept(l)))
 and private.ride_driver_valid(d.id,private.sp_date(now())) and r.environment='live' and g.location_enabled)
$$;

-- ── The channel ──
-- The name changes with the driver. The realtime service keeps the permission of a connection until it closes, so a
-- driver who gave the ride back would otherwise keep hearing the next one.
create function private.ride_live_topic(l public.ride_legs) returns text
language sql immutable set search_path = '' as $$
  select 'ride:' || l.id || ':' || left(md5(l.id::text || l.driver_id::text), 8)
$$;

create function public.ride_live_can_read(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_topic ~ '^ride:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:[0-9a-f]{8}$' then
    exists (select from public.ride_legs l join public.rides r on r.id = l.ride_id
      where l.id = substr(p_topic, 6, 36)::uuid and p_topic = private.ride_live_topic(l) and l.environment = private.ride_env()
        and l.status in ('accepted', 'arriving', 'boarded') and auth.uid() in (r.passenger_id, l.driver_id)
        and private.ride_active_user(auth.uid()))
    else false end
$$;

-- Only place that talks to the service. A failure here never undoes the command of the ride.
create function private.ride_live_deliver(p_topic text, p_event text, p_payload jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then return false; end if;
  execute 'select realtime.send($1, $2, $3, true)' using p_payload, p_event, p_topic;
  return true;
exception when others then
  raise warning 'ride_live_deliver: %', sqlstate;
  return false;
end $$;

create function private.ride_live_publish(p_leg uuid, p_event text, p_payload jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_topic text;
begin
  if not private.live_updates_on() then return false; end if;
  select private.ride_live_topic(l) into v_topic from public.ride_legs l where l.id = p_leg;
  return v_topic is not null and private.ride_live_deliver(v_topic, p_event, p_payload);
end $$;

-- Reading only: there is no policy for sending, so what arrives in the channel always came from the database.
create function private.install_ride_live_policy() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then return false; end if;
  if not exists (select from pg_catalog.pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'ride_live_read') then
    execute $p$create policy ride_live_read on realtime.messages for select to authenticated
      using (extension = 'broadcast' and public.ride_live_can_read((select realtime.topic())))$p$;
  end if;
  return true;
exception when insufficient_privilege then
  -- Without the policy a private channel refuses everybody, and the screens keep reading on their own
  raise warning 'ride_live_read was not created: %', sqlerrm;
  return false;
end $$;

-- The service keeps what it sent for 3 days; the driver was told 24 hours. Ten minutes are enough here.
create function private.forget_ride_live_messages() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if to_regclass('realtime.messages') is null then return; end if;
  execute $q$delete from realtime.messages where private and extension = 'broadcast' and topic like 'ride:%'
    and inserted_at < (now() at time zone 'utc') - interval '10 minutes'$q$;
end $$;
select cron.schedule('workeasy-ride-live-retention', '*/10 * * * *', 'select private.forget_ride_live_messages()');

-- ── What is sent ──
create table private.ride_live_marks (
  leg_id uuid primary key references public.ride_legs(id) on delete cascade,
  sent_at timestamptz not null default now(),
  observed_at timestamptz not null
);
alter table private.ride_live_marks enable row level security;
revoke all on private.ride_live_marks from public, anon, authenticated, service_role;

-- Called with each accepted position of a ride (public.ride_can_transmit was already checked). At most one every 4 s.
create or replace function private.ride_position_hook(p_driver uuid, p_leg uuid, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.ride_legs;
  v_at timestamptz := (p_payload ->> 'at')::timestamptz;
begin
  if not private.live_updates_on() then return; end if;
  select * into l from public.ride_legs where id = p_leg and driver_id = p_driver;
  if l.id is null or not (l.status = 'boarded' or private.ride_share_from_accept(l)) then return; end if;
  insert into private.ride_live_marks as m (leg_id, observed_at) values (p_leg, v_at)
    on conflict (leg_id) do update set sent_at = now(), observed_at = excluded.observed_at
      where m.sent_at <= now() - interval '4 seconds' and m.observed_at < excluded.observed_at;
  if not found then return; end if;
  perform private.ride_live_publish(p_leg, 'position', jsonb_build_object('status', l.status, 'at', v_at,
    'lat', p_payload -> 'lat', 'lng', p_payload -> 'lng',
    'heading', case when (p_payload ->> 'heading')::float8 >= 0 and (p_payload ->> 'heading')::float8 < 360 then p_payload -> 'heading' end,
    'eta', (select e.arrives_at from private.ride_arrival_estimates e
      where e.leg_id = p_leg and e.updated_at > now() - interval '10 minutes' and e.arrives_at >= now())));
end $$;

create function private.ride_live_state() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'ride_pickup_arrivals' then
    perform private.ride_live_publish(new.leg_id, 'state', jsonb_build_object('status', 'arriving', 'arrived_at', new.arrived_at));
  elsif new.from_status <> new.to_status then
    perform private.ride_live_publish(new.leg_id, 'state', jsonb_build_object('status', new.to_status, 'at', new.at));
  end if;
  return null;
end $$;
create trigger ride_live_state after insert on private.ride_events for each row execute function private.ride_live_state();
create trigger ride_live_arrival after insert on private.ride_pickup_arrivals for each row execute function private.ride_live_state();

create or replace function public.driver_heartbeat(p_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_accuracy double precision DEFAULT NULL::double precision, p_heading double precision DEFAULT NULL::double precision, p_speed double precision DEFAULT NULL::double precision)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_uid uuid := auth.uid();
  v_platform text;
  v_reason text;
  v_position text := 'discarded';
  v_leg public.ride_legs;
begin
  if v_uid is null then raise exception 'not_allowed'; end if;
  update private.ride_driver_presence set heartbeat_at = now()
    where driver_id = v_uid and ended_at is null and heartbeat_at <= now() - interval '3 seconds'
    returning platform into v_platform;
  if not found then
    select end_reason into v_reason from private.ride_driver_presence where driver_id = v_uid;
    if not found or v_reason is not null then
      return jsonb_build_object('online', false, 'reason', coalesce(v_reason, 'other')); end if;
  end if;
  select l.* into v_leg from public.ride_legs l where l.driver_id = v_uid
      and (l.status in ('arriving', 'boarded') or (l.status = 'accepted' and public.ride_can_transmit(l.id)))
    order by l.status = 'boarded' desc, l.status = 'arriving' desc, l.pickup_at limit 1;

  if v_platform is not null then
    v_position := case when coalesce((select location_enabled from private.ride_signal_settings), false)
      then private.store_driver_position(v_uid, p_at, p_lat, p_lng, p_accuracy, p_heading, p_speed) else 'none' end;
    -- The sample of the ride, under the rule that already decides when a ride may be followed
    if v_leg.id is not null and p_lat is not null and p_lng is not null and p_accuracy between 0 and 200
       and p_at between now() - interval '30 seconds' and now() + interval '15 seconds' and public.ride_can_transmit(v_leg.id) then
      insert into private.ride_observations (leg_id, observed_at, latitude, longitude, accuracy_m, onboard)
        select v_leg.id, p_at, p_lat, p_lng, p_accuracy, v_leg.status = 'boarded'
        where not exists (select from private.ride_observations o where o.leg_id = v_leg.id and o.observed_at > p_at - interval '15 seconds')
        on conflict do nothing;
      perform private.ride_position_hook(v_uid, v_leg.id, jsonb_build_object('at', p_at, 'lat', p_lat, 'lng', p_lng,
        'accuracy_m', p_accuracy, 'heading', p_heading, 'speed_mps', p_speed));
    end if;
    -- The notice of a new offer is registered for 8 hours, and a shift lasts up to 12
    update private.ride_devices set expires_at = now() + interval '8 hours'
      where driver_id = v_uid and transport = v_platform and expires_at between now() and now() + interval '4 hours';
  end if;
  return jsonb_build_object('online', true, 'next_seconds', case when v_leg.id is null then 12 else 5 end, 'position', v_position,
    'offer', (select jsonb_build_object('leg', o.leg_id, 'expires_at', o.expires_at) from private.ride_driver_offers o
      where o.driver_id = v_uid and o.state = 'offered' and o.expires_at > now() order by o.expires_at limit 1),
    'leg', case when v_leg.id is not null then jsonb_build_object('id', v_leg.id, 'status', v_leg.status) end);
end $$;

create or replace function public.ride_send_position(p_leg uuid, p_at timestamp with time zone, p_lat double precision, p_lng double precision, p_accuracy double precision)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare v_status text;
begin
 select status into v_status from public.ride_legs where id=p_leg and driver_id=auth.uid() for share;
 if not public.ride_can_transmit(p_leg) then raise exception 'transmission_ended'; end if;
 if p_at is null or p_at < now()-interval '2 minutes' or p_at > now()+interval '15 seconds' then return false; end if;
 -- A stationary driver may send the same sample again after connectivity recovers.
 if exists(select from private.ride_observations where leg_id=p_leg and observed_at>=p_at-interval '3 seconds') then return false; end if;
 insert into private.ride_observations values(p_leg,p_at,p_lat,p_lng,p_accuracy,v_status='boarded') on conflict do nothing;
 if not found then return false; end if;
 perform private.ride_position_hook(auth.uid(), p_leg, jsonb_build_object('at',p_at,'lat',p_lat,'lng',p_lng));
 return true;
end $$;

-- ── The same facts for who has no channel ──
create or replace function public.ride_progress(p_leg uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.ride_legs; r public.rides; eta private.ride_arrival_estimates; pos jsonb; v_share boolean; v_since timestamptz;
begin
 select * into l from public.ride_legs where id=p_leg;
 select * into r from public.rides where id=l.ride_id;
 if not private.ride_active_user(auth.uid()) or not (coalesce(auth.uid() in (r.passenger_id,l.payer_id,l.driver_id),false)
   or exists(select from public.bookings b where b.id=r.booking_id and b.client_id=auth.uid()) or public.is_admin()) or r.id is null
 then raise exception 'not_allowed'; end if;
 if l.status in ('accepted','arriving','boarded') then
  select * into eta from private.ride_arrival_estimates where leg_id=p_leg and updated_at>now()-interval '10 minutes' and arrives_at>=now();
 end if;
 -- Position is displayed only to the actual passenger: during travel, or since this driver accepted where the market
 -- allows it. Other participants receive the driver's ETA, including for a provider's home pickup.
 v_share:=private.ride_share_from_accept(l);
 if r.environment='live' and r.passenger_id=auth.uid() and (l.status='boarded' or v_share) then
  select max(e.at) into v_since from private.ride_events e where e.leg_id=p_leg and e.to_status=case when v_share then 'accepted' else 'boarded' end;
  -- The sample of the ride is kept every 15 seconds; the last position of the shift is the fresher of the two
  select jsonb_strip_nulls(jsonb_build_object('lat',p.lat,'lng',p.lng,'at',p.at,'heading',p.heading)) into pos from (
    select o.latitude as lat,o.longitude as lng,o.observed_at as at,null::double precision as heading from private.ride_observations o
      where o.leg_id=p_leg and ((l.status='boarded' and o.onboard) or (v_share and o.observed_at>=v_since))
    union all
    select d.lat,d.lng,d.observed_at,d.heading from private.ride_driver_positions d where d.driver_id=l.driver_id and d.observed_at>=v_since) p
   where p.at>now()-interval '2 minutes' order by p.at desc limit 1;
 end if;
 return jsonb_build_object('status',l.status,'eta',eta.arrives_at,'position',pos,'simulation',r.environment='simulation',
   'topic',case when private.live_updates_on() and public.ride_live_can_read(private.ride_live_topic(l)) then private.ride_live_topic(l) end);
end $$;

-- ── Turning "since the accept" on: evidence, validity and two administrators (DD132) ──
insert into private.ride_activation_domains (domain, label, position) values ('live_position', 'Carro no mapa desde o aceite', 140);

create function private.ride_live_position_state(p_market text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('market', k.code, 'enabled', coalesce(d.share_from_accept and (d.share_until is null or d.share_until > now()), false),
      'evidence_ref', d.share_ref, 'valid_until', private.ride_activation_ts(d.share_until))
    from private.ride_markets k left join private.ride_market_dispatch d on d.environment = k.environment and d.market = k.code
    where k.environment = 'live' and k.code = p_market
$$;
create function private.ride_live_position_target(p jsonb) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or exists (select from jsonb_object_keys(p) k where k <> 'market')
     or private.ride_live_position_state(p ->> 'market') is null then raise exception 'invalid_input'; end if;
  return p ->> 'market';
end $$;
create function private.ride_activation_state_live_position(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$ select private.ride_live_position_state(p -> 'target' ->> 'market') $$;
create function private.ride_activation_live_live_position(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.ride_live_position_state(k.code)
      || jsonb_build_object('location', coalesce((select s.location_enabled from private.ride_signal_settings s), false)) order by k.code), '[]') from private.ride_markets k where k.environment = 'live'
$$;
create function private.ride_activation_check_live_position(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_market text := private.ride_live_position_target(p -> 'target');
begin
  if p -> 'payload' is distinct from '{}'::jsonb then raise exception 'invalid_input'; end if;
  if not coalesce((select s.location_enabled from private.ride_signal_settings s), false) then raise exception 'ride_feature_disabled'; end if;
  return jsonb_build_object('target', jsonb_build_object('market', v_market), 'payload', '{}'::jsonb,
    'after', private.ride_live_position_state(v_market) || jsonb_build_object('enabled', true, 'evidence_ref', p ->> 'evidence_ref', 'valid_until', p ->> 'valid_until'));
end $$;
create function private.ride_activation_apply_live_position(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_market text := private.ride_live_position_target(p -> 'target');
begin
  insert into private.ride_market_dispatch as d (environment, market, share_from_accept, share_ref, share_until, updated_by)
    values ('live', v_market, true, p ->> 'evidence_ref', (p ->> 'valid_until')::timestamptz, auth.uid())
    on conflict (environment, market) do update set share_from_accept = true, share_ref = excluded.share_ref,
      share_until = excluded.share_until, updated_by = excluded.updated_by, updated_at = now();
  return private.ride_live_position_state(v_market);
end $$;
create function private.ride_activation_disable_live_position(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_market text := private.ride_live_position_target(p -> 'target');
  v_before jsonb;
begin
  perform from private.ride_market_dispatch where environment = 'live' and market = v_market for update;
  v_before := private.ride_live_position_state(v_market);
  update private.ride_market_dispatch set share_from_accept = false, updated_by = auth.uid(), updated_at = now() where environment = 'live' and market = v_market;
  return jsonb_build_object('target', jsonb_build_object('market', v_market), 'before', v_before, 'after', private.ride_live_position_state(v_market));
end $$;

create or replace function private.ride_domain_active(p_domain text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select case p_domain
    when 'proximity' then (select count(*)::int from private.ride_market_dispatch d
      where d.environment = 'live' and d.mode = 'proximity' and (d.valid_until is null or d.valid_until > now()))
    when 'live_position' then (select count(*)::int from private.ride_market_dispatch d
      where d.environment = 'live' and d.share_from_accept and (d.share_until is null or d.share_until > now()))
    when 'signal' then private.ride_domain_active_before_proximity('signal')
      + (select s.offer_details_enabled::int from private.ride_signal_settings s)
    else private.ride_domain_active_before_proximity(p_domain) end
$$;

create or replace function private.expiring_items(p_now timestamp with time zone DEFAULT now())
 RETURNS TABLE(item text, label text, due_at timestamp with time zone, days_left integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select * from private.expiring_items_before_proximity(p_now)
  union all
  select d.item, d.label, d.due_at, private.sp_date(d.due_at) - private.sp_date(p_now)
    from (select 'ride_proximity' as item, 'Despacho por posição' as label, min(m.valid_until) as due_at from private.ride_market_dispatch m
        where m.environment = private.ride_env() and m.mode = 'proximity' and m.valid_until > p_now - interval '30 days'
      union all
      select 'ride_live_position', 'Carro no mapa desde o aceite', min(m.share_until) from private.ride_market_dispatch m
        where m.environment = private.ride_env() and m.share_from_accept and m.share_until > p_now - interval '30 days'
      union all
      select 'ride_signal_offer_details', 'Valor e destino na oferta ao motorista', s.offer_details_until
        from private.ride_signal_settings s where s.offer_details_enabled and s.offer_details_until > p_now - interval '30 days') d
    where d.due_at is not null and isfinite(d.due_at)
$$;

revoke all on function private.ride_share_from_accept(public.ride_legs), private.ride_live_topic(public.ride_legs), public.ride_live_can_read(text),
  private.ride_live_deliver(text, text, jsonb), private.ride_live_publish(uuid, text, jsonb), private.install_ride_live_policy(),
  private.forget_ride_live_messages(), private.ride_position_hook(uuid, uuid, jsonb), private.ride_live_state(), private.ride_live_position_state(text),
  private.ride_live_position_target(jsonb), private.ride_activation_state_live_position(jsonb), private.ride_activation_live_live_position(jsonb),
  private.ride_activation_check_live_position(jsonb), private.ride_activation_apply_live_position(jsonb), private.ride_activation_disable_live_position(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.ride_live_can_read(text) to authenticated;

select private.install_ride_live_policy();
