-- What the rides use per day, and how near they are to each limit (plan DM-14):
--  * private.ride_usage_daily: one row per day with counts and times, no person and no place;
--  * private.ride_scale_signals: use against the limit of each step of the infrastructure, in one place;
--  * the signal L06 of the daily e-mail, and L04 now also at 70%;
--  * public.admin_ride_usage: the two together, for /admin/corridas/uso.

-- 1. Counting without a hot row --------------------------------------------------------------------------------
-- A counter shared by all drivers would make each contact wait for the others. The contact already writes the row of
-- its own driver: the number goes there, and the summary of the night collects it.
alter table private.ride_driver_presence add column beats integer not null default 0;

CREATE OR REPLACE FUNCTION public.driver_heartbeat(p_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_accuracy double precision DEFAULT NULL::double precision, p_heading double precision DEFAULT NULL::double precision, p_speed double precision DEFAULT NULL::double precision)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_platform text;
  v_reason text;
  v_position text := 'discarded';
  v_leg public.ride_legs;
begin
  if v_uid is null then raise exception 'not_allowed'; end if;
  update private.ride_driver_presence set heartbeat_at = now(), beats = beats + 1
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
end $function$
;

create table private.ride_usage_daily (
  day date not null,
  environment text not null check (environment in ('simulation', 'live')),
  requests integer not null default 0,
  rides_completed integer not null default 0,
  heartbeats bigint not null default 0,
  drivers_peak integer not null default 0,
  rides_peak integer not null default 0,
  offers integer not null default 0,
  offers_seen integer not null default 0,
  seen_p50_ms integer,
  seen_p90_ms integer,
  live_messages bigint not null default 0,
  router_calls integer not null default 0,
  geocoder_calls integer not null default 0,
  primary key (day, environment)
);
comment on column private.ride_usage_daily.live_messages is 'Messages sent to the channels of the rides. The provider also bills one per device that receives them.';
alter table private.ride_usage_daily enable row level security;
revoke all on private.ride_usage_daily from public, anon, authenticated, service_role;

-- The messages are erased ten minutes after they are sent: the one that erases them counts them
create or replace function private.forget_ride_live_messages() returns void
language plpgsql security definer set search_path = '' as $$
declare v_count bigint;
begin
  if to_regclass('realtime.messages') is null then return; end if;
  execute $q$delete from realtime.messages where private and extension = 'broadcast' and topic like 'ride:%'
    and inserted_at < (now() at time zone 'utc') - interval '10 minutes'$q$;
  get diagnostics v_count = row_count;
  if v_count > 0 then
    insert into private.ride_usage_daily as u (day, environment, live_messages)
      values (private.sp_date(now() - interval '10 minutes'), private.ride_env(), v_count)
      on conflict (day, environment) do update set live_messages = u.live_messages + excluded.live_messages;
  end if;
end $$;

-- 2. The summary of a day ----------------------------------------------------------------------------------------
-- The most periods open at the same instant
create function private.ride_usage_peak(p_periods tstzrange[]) returns integer
language sql immutable set search_path = '' as $$
  select coalesce(max(s.open), 0)::int from (
    select sum(e.step) over (order by e.at, e.step rows unbounded preceding) as open
    from unnest(p_periods) as p(period)
      cross join lateral (values (lower(p.period), 1), (upper(p.period), -1)) as e(at, step)
    where not isempty(p.period)) s
$$;

-- Runs again without counting twice, except for the contacts, which are moved from the row of each driver
create function private.ride_usage_rollup(p_day date default private.sp_date(now()) - 1) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_env text := private.ride_env();
  v_day tstzrange;
  v_beats bigint;
begin
  select tstzrange(p_day::timestamp at time zone m.timezone, (p_day + 1)::timestamp at time zone m.timezone, '[)') into v_day
    from private.ride_markets m where m.environment = v_env order by m.code limit 1;
  if v_day is null then return; end if;

  with taken as (select driver_id, beats from private.ride_driver_presence where beats > 0 order by driver_id for update),
    emptied as (update private.ride_driver_presence p set beats = 0 from taken t where p.driver_id = t.driver_id)
    select coalesce(sum(beats), 0) into v_beats from taken;

  insert into private.ride_usage_daily as u (day, environment, requests, rides_completed, heartbeats, drivers_peak, rides_peak,
      offers, offers_seen, seen_p50_ms, seen_p90_ms, router_calls, geocoder_calls)
    select p_day, v_env,
      (select count(distinct r.leg_id) from private.ride_dispatch_rounds r join public.ride_legs l on l.id = r.leg_id
        where l.environment = v_env and r.started_at operator(pg_catalog.<@) v_day),
      (select count(*) from private.ride_events e join public.ride_legs l on l.id = e.leg_id
        where l.environment = v_env and e.to_status = 'completed' and e.from_status <> 'completed' and e.at operator(pg_catalog.<@) v_day),
      v_beats,
      private.ride_usage_peak(array(select tstzrange(greatest(o.started_at, lower(v_day)), least(coalesce(o.stopped_at, upper(v_day)), upper(v_day)), '[)')
        from private.ride_driver_online_periods o join public.ride_drivers d on d.id = o.driver_id
        where d.environment = v_env and o.started_at < upper(v_day) and coalesce(o.stopped_at, upper(v_day)) > lower(v_day))),
      private.ride_usage_peak(array(select tstzrange(greatest(t.began, lower(v_day)), least(coalesce(t.ended, upper(v_day)), upper(v_day)), '[)')
        from (select min(e.at) filter (where e.to_status = 'accepted') as began,
            max(e.at) filter (where e.to_status in ('completed', 'cancelled')) as ended
          from private.ride_events e join public.ride_legs l on l.id = e.leg_id
          -- No ride lasts two days: an older one without an end is a record to correct, not a ride in progress
          where l.environment = v_env and e.at > lower(v_day) - interval '1 day' and e.at < upper(v_day) + interval '1 day'
          group by e.leg_id) t
        where t.began < upper(v_day) and coalesce(t.ended, upper(v_day)) > greatest(lower(v_day), t.began))),
      (select count(*) from private.ride_offer_history h join public.ride_legs l on l.id = h.leg_id
        where l.environment = v_env and h.state = 'offered' and h.at operator(pg_catalog.<@) v_day),
      seen.n, seen.p50, seen.p90,
      (select coalesce(sum(calls), 0) from private.ride_provider_usage where day = p_day and kind <> 'geocode'),
      (select coalesce(sum(calls), 0) from private.ride_provider_usage where day = p_day and kind = 'geocode')
    from (select count(*)::int as n,
        percentile_cont(0.5) within group (order by extract(epoch from v.seen_at - v.offered_at) * 1000)::int as p50,
        percentile_cont(0.9) within group (order by extract(epoch from v.seen_at - v.offered_at) * 1000)::int as p90
      from private.ride_offer_views v join public.ride_legs l on l.id = v.leg_id
      where l.environment = v_env and v.offered_at operator(pg_catalog.<@) v_day) seen
    on conflict (day, environment) do update set requests = excluded.requests, rides_completed = excluded.rides_completed,
      heartbeats = u.heartbeats + excluded.heartbeats, drivers_peak = excluded.drivers_peak, rides_peak = excluded.rides_peak,
      offers = excluded.offers, offers_seen = excluded.offers_seen, seen_p50_ms = excluded.seen_p50_ms, seen_p90_ms = excluded.seen_p90_ms,
      router_calls = excluded.router_calls, geocoder_calls = excluded.geocoder_calls;
  delete from private.ride_usage_daily where day < p_day - 400;
end $$;
-- 03:12 UTC, just after midnight in the only market there is
select cron.schedule('workeasy-ride-usage', '12 3 * * *', 'select private.ride_usage_rollup()');

-- 3. How near each limit is ----------------------------------------------------------------------------------------
-- The ceilings are of the free plan of the hosting, checked on 2026-12-23 (2 million messages a month, 200 connections),
-- and the triggers of docs/operacao/31-despacho-por-posicao-e-escala.md. A new plan is a new migration.
create function private.ride_scale_signals(p_now timestamptz default now())
returns table (id text, used bigint, ceiling bigint) language sql stable security definer set search_path = '' as $$
  with peak as (
    select coalesce(max(drivers_peak), 0)::bigint as drivers, coalesce(max(rides_peak), 0)::bigint as rides,
      coalesce(max(drivers_peak + rides_peak), 0)::bigint as devices
    from private.ride_usage_daily where environment = private.ride_env() and day >= private.sp_date(p_now) - 7
  ), month as (
    -- One sent and one received by the other person of the ride. A link shared adds more, and is not known here
    select coalesce(sum(live_messages), 0)::bigint * 2 as messages from private.ride_usage_daily
      where environment = private.ride_env() and day >= date_trunc('month', private.sp_date(p_now)::timestamp)::date
  )
  select 'messages', month.messages, 2000000::bigint from month
  union all select 'connections', peak.devices, 200 from peak
  union all select 'drivers', peak.drivers, 300 from peak
  union all select 'rides', peak.rides, 300 from peak
$$;

-- 4. The daily e-mail: same signals as 20261222310001, L04 from 70% and the new L06 ---------------------------------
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
          and (u.calls >= plan.ceiling * 0.7 or (u.failures >= 10 and u.failures * 5 >= u.calls)))),
    ('L05', 'Cadastro de motorista com a previsão de resposta vencida',
      (select count(*) from private.ride_dossiers d
        where d.status = 'submitted' and d.expires_at > p_now and d.due_on < private.sp_date(p_now))),
    ('L06', 'Corridas perto do limite da estrutura contratada',
      (select count(*) from private.ride_scale_signals(p_now) s where s.used >= s.ceiling * 0.7))
  ) as signals(id, label, occurrences);
$function$
;

-- 5. What the administrator reads -----------------------------------------------------------------------------------
create function public.admin_ride_usage(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'environment', private.ride_env(),
    'limits', (select jsonb_agg(to_jsonb(s)) from private.ride_scale_signals() s),
    'days', (select coalesce(jsonb_agg(to_jsonb(u) - 'environment' order by u.day desc), '[]') from private.ride_usage_daily u
      where u.environment = private.ride_env() and u.day > private.sp_date(now()) - least(greatest(coalesce(p_days, 30), 1), 400)));
end $$;

revoke all on function private.ride_usage_peak(tstzrange[]), private.ride_usage_rollup(date), private.ride_scale_signals(timestamptz),
  public.admin_ride_usage(integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_ride_usage(integer) to authenticated;
