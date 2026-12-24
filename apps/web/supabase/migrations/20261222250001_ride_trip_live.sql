-- Plan CP-08: the ride as the passenger follows it on the map. Adds to what already exists:
--   the forecast   minutes calculated here from the position of the car, so that the driver types nothing;
--   the card       the colour of the car and the average of the passengers.
-- Who may see the position, and since when, stays with private.ride_share_from_accept and public.ride_progress (DM-06).

-- ── The colour of the car: one of a list, so that the card shows nothing somebody wrote freely ──
alter table private.ride_dossiers add column vehicle_color text check (vehicle_color in
  ('white', 'black', 'silver', 'gray', 'red', 'blue', 'green', 'yellow', 'brown', 'beige', 'gold', 'orange'));

-- Only while the identification is being filled in: afterwards it changes with a new review, like the plate.
create function public.ride_set_vehicle_color(p_dossier uuid, p_color text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.active_ride_dossier_actor() or not private.ride_dossier_open() then raise exception 'not_allowed'; end if;
  update private.ride_dossiers set vehicle_color = p_color
    where id = p_dossier and driver_id = auth.uid() and status = 'draft' and expires_at > now();
  if not found then raise exception 'not_allowed'; end if;
exception when check_violation then raise exception 'invalid_input';
end $$;

-- ── The average the passengers gave. Null below 5 answers: too few to say anything, and enough to guess who gave them ──
create function private.ride_driver_rating(p_driver uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when count(*) >= 5 then round(avg(t.stars), 1) end
    from public.ride_legs l join private.ride_directional_ratings t on t.leg = l.id and t.direction = 'passenger'
    where l.driver_id = p_driver
$$;

CREATE OR REPLACE FUNCTION public.ride_trip_driver_identity(p_leg uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
 select jsonb_build_object('name',d.display_name,'number',d.public_driver_number,'model',d.vehicle_model,'plate',d.vehicle_plate,
   'color',d.vehicle_color,'rating',private.ride_driver_rating(l.driver_id),
   'photos',(select jsonb_object_agg(f.kind,f.id) from private.ride_dossier_files f where f.dossier_id=d.id and not f.replaced and f.kind in ('driver_photo','vehicle_photo')))
 from public.ride_legs l join public.rides r on r.id=l.ride_id
 join private.ride_driver_credentials c on c.driver_id=l.driver_id
 join private.ride_dossiers d on d.driver_id=l.driver_id and d.id::text=c.driver_document_ref
 where private.active_ride_dossier_actor() and l.id=p_leg and r.passenger_id=auth.uid() and l.environment='live' and private.ride_env()='live' and d.status in ('approved','rejected')
 and d.expires_at>now() and l.status in ('accepted','arriving','boarded')
$$;

CREATE OR REPLACE FUNCTION public.ride_dossier(p_driver uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare u uuid:=auth.uid(); target uuid:=coalesce(p_driver,u); d private.ride_dossiers; policy private.ride_dossier_policy; files jsonb;
begin
 if not private.active_ride_dossier_actor() or (target<>u and not public.is_admin()) then raise exception 'not_allowed'; end if;
 if not private.ride_dossier_open() then return jsonb_build_object('open',false); end if;
 select * into strict policy from private.ride_dossier_policy;
 select * into d from private.ride_dossiers where driver_id=target and status<>'superseded' and expires_at>now() order by created_at desc limit 1;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind) order by kind),'[]') into files
   from private.ride_dossier_files where dossier_id=d.id and not replaced;
 return jsonb_build_object('open',true,'version',policy.privacy_version,'retention_days',policy.retention_days,'dossier',case when d.id is not null then jsonb_build_object(
   'id',d.id,'status',d.status,'name',d.display_name,'plate',d.vehicle_plate,'model',d.vehicle_model,'color',d.vehicle_color,'number',d.public_driver_number,
   'reason',d.rejection_reason,'files',files) end);
end $$;

-- The colour belongs to the copy of their own data that a driver may ask for
CREATE OR REPLACE FUNCTION private.ride_export_without_places()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare u uuid:=auth.uid(); data jsonb;
begin
  if not private.ride_active_user(u) then raise exception 'not_allowed'; end if;
  select jsonb_build_object(
    'driver',(select jsonb_build_object('environment',d.environment,'vehicle',d.vehicle,'status',d.status,'online',d.online,'valid_until',d.valid_until)
      from public.ride_drivers d where d.id=u),
    'shifts',coalesce((select jsonb_agg(jsonb_build_object('area',s.area,'from',lower(s.period),'until',upper(s.period)) order by lower(s.period)) from private.ride_driver_shifts s where s.driver_id=u),'[]'),
    'dossiers',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'status',d.status,'name',d.display_name,'vehicle_model',d.vehicle_model,'vehicle_color',d.vehicle_color,
      'vehicle_plate',d.vehicle_plate,'number',d.public_driver_number,'privacy_version',d.privacy_version,'reviewed_at',d.reviewed_at,
      'reason',d.rejection_reason,'created_at',d.created_at,'expires_at',d.expires_at,'files',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,
      'kind',f.kind,'uploaded_at',f.uploaded_at) order by f.uploaded_at) from private.ride_dossier_files f where f.dossier_id=d.id and not f.replaced),'[]')) order by d.created_at)
      from private.ride_dossiers d where d.driver_id=u and d.expires_at>now()),'[]'),
    'route_requests',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',c.id,'status',c.status,'created_at',c.created_at,
      'origin',case when (u=c.passenger_id and (c.client_id is null or c.service_endpoint='destination')) or (u=c.client_id and c.service_endpoint='origin') then p.origin end,
      'destination',case when (u=c.passenger_id and (c.client_id is null or c.service_endpoint='origin')) or (u=c.client_id and c.service_endpoint='destination') then p.destination end)) order by c.created_at)
      from private.ride_route_cases c left join private.ride_route_points p on p.route_id=c.id and p.delete_by>now()
      where u in (c.creator_id,c.client_id,c.passenger_id)),'[]'),
    'device_registrations',coalesce((select jsonb_agg(jsonb_build_object('platform',d.transport,'expires_at',d.expires_at) order by d.transport)
      from private.ride_devices d where d.driver_id=u and d.expires_at>now()),'[]'),
    'driver_observations',coalesce((select jsonb_agg(jsonb_build_object('leg',o.leg_id,'observed_at',o.observed_at,'accuracy_m',o.accuracy_m,
      'onboard',o.onboard) order by o.observed_at) from private.ride_observations o join public.ride_legs l on l.id=o.leg_id
      where l.driver_id=u and o.observed_at>now()-interval '24 hours'),'[]'),
    'quotes',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'environment',q.environment,'status',q.status,'created_at',q.created_at,'expires_at',q.expires_at,
      'accepted',c.accepted,'decision_at',c.at,'my_authorized_legs',coalesce((select jsonb_agg(jsonb_build_object('seq',e->'seq','limit_cents',e->'limit_cents',
      'extras_cents',e->'extras_cents') order by (e->>'seq')::int) from jsonb_array_elements(q.legs) e where e->>'payer_id'=u::text),'[]')) order by q.created_at)
      from private.ride_quotes q left join private.ride_consents c on c.quote_id=q.id and c.actor_id=u where u=any(q.required_users) or q.actor_id=u),'[]'),
    'legs',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',l.id,'environment',l.environment,'sequence',l.seq,'revision',l.revision,
      'status',l.status,'pickup_at',l.pickup_at,'passenger',r.passenger_id=u,'payer',l.payer_id=u,'driver',coalesce(l.driver_id=u,false),
      'fare_cents',case when l.payer_id=u then l.fare_cents end,'financial',case when l.payer_id=u or l.driver_id=u then
        (select jsonb_strip_nulls(jsonb_build_object('paid_cents',case when l.payer_id=u then m->'paid_cents' end,
          'due_cents',case when l.payer_id=u then m->'due_cents' end,'reversed_cents',case when l.payer_id=u then m->'reversed_cents' end,
          'driver_cents',case when l.driver_id=u then m->'driver_cents' end,'commission_cents',case when l.driver_id=u then m->'commission_cents' end))
         from private.ride_receipt_money(l.id) m where m is not null) end,
      'journey',case when r.passenger_id=u and s.leg_id is not null then jsonb_build_object('origin',s.origin,'destination',s.destination,'boarded_at',s.boarded_at,
          'ended_at',s.ended_at,'points',s.route,'distance_m',s.measured_meters) end,'my_rating',case when r.passenger_id=u then v.stars end)) order by l.pickup_at,l.seq,l.revision)
      from public.ride_legs l join public.rides r on r.id=l.ride_id left join private.ride_receipts s on s.leg_id=l.id and s.expires_at>now()
      left join private.ride_ratings v on v.leg_id=l.id where u in (r.passenger_id,l.payer_id,l.driver_id)),'[]'),
    'help',coalesce((select jsonb_agg(jsonb_build_object('leg',h.leg_id,'reason',h.reason,'protocol',h.task_id) order by h.leg_id,h.reason) from private.ride_help h where h.actor=u),'[]')
  ) into data;
  return data;
end $$;

-- ── When the car gets there ──
-- To the pickup until somebody gets in, then to the destination. What the driver said in the last 2 minutes comes first;
-- then the straight line from the last position, with the factor and the speed of the market (DM-08 replaces this with
-- the route); then an older word of the driver. Without any of them, or with the driver already at the pickup, null.
create function private.ride_arrival_forecast(l public.ride_legs, p_position jsonb) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  v_said private.ride_arrival_estimates;
  v_to jsonb;
  c private.ride_market_dispatch;
begin
  if l.status not in ('accepted', 'arriving', 'boarded')
    or (l.status = 'arriving' and exists (select from private.ride_pickup_arrivals a where a.leg_id = l.id)) then return null; end if;
  select * into v_said from private.ride_arrival_estimates e
    where e.leg_id = l.id and e.updated_at > now() - interval '10 minutes' and e.arrives_at >= now()
      -- A forecast to the pickup says nothing about the destination
      and e.updated_at >= coalesce((select max(v.at) from private.ride_events v where v.leg_id = l.id and v.to_status = 'boarded'), '-infinity');
  if v_said.updated_at > now() - interval '2 minutes' or p_position ->> 'lat' is null then return v_said.arrives_at; end if;
  select case when l.status = 'boarded' then p.destination else coalesce(p.actual_pickup, p.origin) end into v_to
    from private.ride_route_points p where p.route_id = l.route_case_id and p.delete_by > now();
  if v_to is null then return v_said.arrives_at; end if;
  c := private.ride_dispatch_config(l.environment, l.origin);
  return greatest(now(), (p_position ->> 'at')::timestamptz + make_interval(secs =>
    private.ride_point_distance(p_position, v_to) * coalesce(c.detour_factor, 1.40) / (coalesce(c.fallback_kmh, 18) / 3.6)));
end $$;

CREATE OR REPLACE FUNCTION private.ride_position_hook(p_driver uuid, p_leg uuid, p_payload jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
      where e.leg_id = p_leg and e.updated_at > now() - interval '10 minutes' and e.arrives_at >= now()),
    'forecast', private.ride_arrival_forecast(l, p_payload)));
end $$;

create or replace function public.ride_trip_view(p_leg uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.ride_legs := private.safety_leg(p_leg, array['passenger']);
  v jsonb := public.ride_progress(p_leg);
begin
  -- `now` lets a device with a wrong clock count the minutes
  return v || jsonb_build_object('now', now(),
    'forecast', private.ride_arrival_forecast(l, v -> 'position'),
    'arrived_at', case when l.status = 'arriving' then (select a.arrived_at from private.ride_pickup_arrivals a where a.leg_id = l.id) end,
    'driver', public.ride_trip_driver_identity(p_leg));
end $$;

revoke all on function public.ride_set_vehicle_color(uuid, text), private.ride_driver_rating(uuid), private.ride_arrival_forecast(public.ride_legs, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.ride_set_vehicle_color(uuid, text) to authenticated;
