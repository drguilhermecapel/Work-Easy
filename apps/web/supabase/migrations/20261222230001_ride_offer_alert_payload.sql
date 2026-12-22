/* Plan DM-05: the offer on the driver's phone.
 *
 *   * claim_ride_offer_alerts: what the sender takes: the open offers, now with their validity, and two new notices to
 *     the driver of a ride, "cancelled" and "change". claim_ride_alerts stays as it is: the function of the previous
 *     version keeps working until the new one is published.
 *   * The notice carries the leg, its kind and its validity, and nothing else. How much and where to are read by the app,
 *     signed in, behind the fourth ride signal ("offer_details", one of the privacy items): evidence, validity and four
 *     eyes (DD132), off until then. Without it a live offer shows only the pickup.
 *   * driver_offer_seen: when the offer reached the eyes of the driver, for the time between the two.
 *   * The address of the phone is kept for 30 days instead of 8 hours. It still leaves when the driver goes offline.
 */

-- ── Signal "offer_details" ──
alter table private.ride_signal_settings
  add column offer_details_enabled boolean not null default false,
  add column offer_details_ref text check (offer_details_ref is null or length(trim(offer_details_ref)) between 1 and 160),
  add column offer_details_until timestamptz;

create or replace function private.ride_signal_target(p jsonb) returns text language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or exists (select from jsonb_object_keys(p) k where k <> 'signal')
     or coalesce(p ->> 'signal', '') not in ('location', 'push', 'guest_price', 'offer_details') then raise exception 'invalid_input'; end if;
  return p ->> 'signal';
end $$;
create or replace function private.ride_signal_state(p_signal text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case p_signal
    when 'location' then jsonb_build_object('signal', 'location', 'enabled', s.location_enabled, 'evidence_ref', s.location_ref,
                                            'valid_until', private.ride_activation_ts(s.location_until))
    when 'push' then jsonb_build_object('signal', 'push', 'enabled', s.push_enabled, 'evidence_ref', s.push_ref,
                                        'valid_until', private.ride_activation_ts(s.push_until))
    when 'guest_price' then jsonb_build_object('signal', 'guest_price', 'enabled', s.guest_price_enabled, 'evidence_ref', s.guest_price_ref,
                                               'valid_until', private.ride_activation_ts(s.guest_price_until))
    when 'offer_details' then jsonb_build_object('signal', 'offer_details', 'enabled', s.offer_details_enabled, 'evidence_ref', s.offer_details_ref,
                                                 'valid_until', private.ride_activation_ts(s.offer_details_until)) end
    from private.ride_signal_settings s
$$;
create or replace function private.ride_activation_apply_signal(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_signal text := private.ride_signal_target(p -> 'target');
  v_ref text := p ->> 'evidence_ref';
  v_until timestamptz := (p ->> 'valid_until')::timestamptz;
begin
  if v_signal = 'location' then
    update private.ride_signal_settings set location_enabled = true, location_ref = v_ref, location_until = v_until;
  elsif v_signal = 'guest_price' then
    update private.ride_signal_settings set guest_price_enabled = true, guest_price_ref = v_ref, guest_price_until = v_until;
  elsif v_signal = 'offer_details' then
    update private.ride_signal_settings set offer_details_enabled = true, offer_details_ref = v_ref, offer_details_until = v_until;
  else
    update private.ride_signal_settings set push_enabled = true, push_ref = v_ref, push_until = v_until;
  end if;
  return private.ride_signal_state(v_signal);
end $$;
create or replace function private.ride_activation_disable_signal(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_signal text := private.ride_signal_target(p -> 'target');
  v_before jsonb;
begin
  perform from private.ride_signal_settings for update;
  v_before := private.ride_signal_state(v_signal);
  if v_signal = 'location' then update private.ride_signal_settings set location_enabled = false;
  elsif v_signal = 'guest_price' then update private.ride_signal_settings set guest_price_enabled = false;
  elsif v_signal = 'offer_details' then update private.ride_signal_settings set offer_details_enabled = false;
  else update private.ride_signal_settings set push_enabled = false; end if;
  return jsonb_build_object('target', jsonb_build_object('signal', v_signal), 'before', v_before, 'after', private.ride_signal_state(v_signal));
end $$;
create or replace function private.ride_activation_live_signal(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(private.ride_signal_state('location'), private.ride_signal_state('push'), private.ride_signal_state('guest_price'),
    private.ride_signal_state('offer_details'))
$$;
create or replace function private.expire_ride_signals(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_signal text;
  v_count int := 0;
begin
  for v_signal in
    select x.signal from private.ride_signal_settings s
     cross join lateral (values ('location', s.location_enabled, s.location_until), ('push', s.push_enabled, s.push_until),
                                ('guest_price', s.guest_price_enabled, s.guest_price_until),
                                ('offer_details', s.offer_details_enabled, s.offer_details_until)) x (signal, enabled, until_at)
     where x.enabled and x.until_at <= p_now
  loop
    perform private.audit('ride.signal_expired', 'ride_signal_settings', v_signal,
      private.ride_activation_disable_signal(jsonb_build_object('target', jsonb_build_object('signal', v_signal))));
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
create or replace function private.expiring_items(p_now timestamptz default now())
returns table (item text, label text, due_at timestamptz, days_left int)
language sql stable security definer set search_path = '' as $$
  select * from private.expiring_items_before_proximity(p_now)
  union all
  select d.item, d.label, d.due_at, private.sp_date(d.due_at) - private.sp_date(p_now)
    from (select 'ride_proximity' as item, 'Despacho por posição' as label, min(m.valid_until) as due_at from private.ride_market_dispatch m
        where m.environment = private.ride_env() and m.mode = 'proximity' and m.valid_until > p_now - interval '30 days'
      union all
      select 'ride_signal_offer_details', 'Valor e destino na oferta ao motorista', s.offer_details_until
        from private.ride_signal_settings s where s.offer_details_enabled and s.offer_details_until > p_now - interval '30 days') d
    where d.due_at is not null and isfinite(d.due_at)
$$;
create or replace function private.ride_domain_active(p_domain text) returns int
language sql stable security definer set search_path = '' as $$
  select case p_domain
    when 'proximity' then (select count(*)::int from private.ride_market_dispatch d
      where d.environment = 'live' and d.mode = 'proximity' and (d.valid_until is null or d.valid_until > now()))
    when 'signal' then private.ride_domain_active_before_proximity('signal')
      + (select s.offer_details_enabled::int from private.ride_signal_settings s)
    else private.ride_domain_active_before_proximity(p_domain) end
$$;

-- ── What a driver reads of a ride that is not theirs yet ──
create function private.ride_offer_details_on() returns boolean language sql stable security definer set search_path = '' as $$
  select private.ride_env() = 'simulation' or coalesce((select s.offer_details_enabled
      and (s.offer_details_until is null or s.offer_details_until > now()) from private.ride_signal_settings s), false)
$$;
-- The size of the trip and the cost of its kilometres tell the destination too
create function private.ride_offers_shown(p_offers jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.ride_offer_details_on() then p_offers else coalesce((select jsonb_agg(o.item
      || jsonb_build_object('destination', null, 'driver_cents', null)
      || case when o.item ? 'cost_cents' then jsonb_build_object('trip_minutes', null, 'trip_meters', null, 'cost_cents', null) else '{}' end
      order by o.pos) from jsonb_array_elements(p_offers) with ordinality o (item, pos)), '[]') end
$$;
-- "now" lets the phone count the time of an offer by the clock of the server
create or replace function public.ride_dashboard() returns jsonb language sql stable security definer set search_path = '' as $$
  select d.panel || jsonb_build_object('external_direct', private.ride_external_direct_on(), 'now', clock_timestamp(),
      'offers', private.ride_offers_shown(d.panel -> 'offers'))
    from (select private.ride_dashboard_before_external_direct() as panel) d
$$;
create or replace function public.driver_opportunities() returns jsonb language sql stable security definer set search_path = '' as $$
  select private.ride_offers_shown(coalesce(jsonb_agg(s.item order by s.pickup_at), '[]'::jsonb)) from (
    select l.pickup_at, jsonb_build_object('id', l.id, 'origin', l.origin, 'destination', l.destination, 'pickup_at', l.pickup_at,
        'driver_cents', l.driver_cents, 'scheduled', r.scheduled_at is not null, 'interested', i.driver_id is not null) as item
      from public.ride_legs l join public.rides r on r.id = l.ride_id
        join private.ride_dispatch_rules cfg on cfg.environment = l.environment and cfg.enabled
        left join private.ride_driver_interest i on i.driver_id = auth.uid() and i.leg_id = l.id
      where l.status = 'requested' and l.pickup_at + interval '10 minutes' > now() and private.ride_offer_eligible(auth.uid(), l)
      order by l.pickup_at limit 50) s
$$;

-- ── Notices to the driver of a ride ──
-- A queue: the row leaves when the notice is delivered, when it is 5 minutes old or with the address of the phone.
create table private.ride_driver_notices (
  id uuid primary key default gen_random_uuid(),
  leg_id uuid not null references public.ride_legs (id) on delete cascade,
  device_id uuid not null references private.ride_devices (id) on delete cascade,
  kind text not null check (kind in ('cancelled', 'change')),
  attempts int not null default 0,
  leased_until timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on private.ride_driver_notices (leg_id);
create index on private.ride_driver_notices (device_id);
alter table private.ride_driver_notices enable row level security;

create function private.queue_ride_driver_notice(p_leg uuid, p_driver uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- One of each kind waiting: a second change before the first notice leaves is the same news
  insert into private.ride_driver_notices (leg_id, device_id, kind)
    select p_leg, d.id, p_kind from private.ride_devices d
      where d.driver_id = p_driver and d.expires_at > now() and exists (select from private.ride_signal_settings where push_enabled)
        and not exists (select from private.ride_driver_notices n where n.leg_id = p_leg and n.device_id = d.id and n.kind = p_kind and n.attempts = 0);
  if found then perform private.dispatch_ride_alerts(); end if;
end $$;
-- What the driver did is not told to the driver
create function private.notice_driver_of_cancel() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is distinct from old.driver_id then perform private.queue_ride_driver_notice(new.id, old.driver_id, 'cancelled'); end if;
  return null;
end $$;
create trigger zz_ride_driver_cancel_notice after update of status on public.ride_legs for each row
  when (new.environment = 'live' and new.status = 'cancelled' and old.driver_id is not null and old.status in ('accepted', 'arriving', 'boarded'))
  execute function private.notice_driver_of_cancel();
create function private.notice_driver_of_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select from public.ride_legs l where l.id = new.leg_id and l.environment = 'live') then
    perform private.queue_ride_driver_notice(new.leg_id, new.assigned_driver, 'change');
  end if;
  return null;
end $$;
create trigger zz_ride_driver_change_notice after insert on private.ride_amendments for each row
  when (new.status = 'pending' and new.assigned_driver is not null and new.assigned_driver <> new.proposer)
  execute function private.notice_driver_of_change();

-- ── What the sender takes, and what it answers ──
create function public.claim_ride_offer_alerts()
returns table (kind text, notice uuid, leg uuid, device uuid, transport text, token text, attempt int, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.ride_driver_notices n where n.created_at <= now() - interval '5 minutes';
  return query
    select 'offer'::text, null::uuid, c.leg, c.device, c.transport, c.token, c.attempt,
        -- Without timed offers the ride waits for whoever takes it: a minute is enough for a notice
        coalesce(o.until, now() + interval '1 minute')
      from public.claim_ride_alerts() c join private.ride_devices d on d.id = c.device
      left join lateral (select max(x.expires_at) as until from private.ride_driver_offers x
        where x.leg_id = c.leg and x.driver_id = d.driver_id and x.state = 'offered') o on true;
  if not exists (select from private.ride_signal_settings where push_enabled) then return; end if;
  return query
    with picked as (
      select n.id from private.ride_driver_notices n join private.ride_devices d on d.id = n.device_id
        where n.leased_until <= now() and n.attempts < 3 and d.expires_at > now()
        order by n.created_at limit 12 for update of n skip locked
    ), taken as (
      update private.ride_driver_notices n set attempts = n.attempts + 1, leased_until = now() + interval '20 seconds'
        from picked where n.id = picked.id returning n.*
    )
    select t.kind, t.id, t.leg_id, t.device_id, d.transport, d.token, t.attempts, t.created_at + interval '5 minutes'
      from taken t join private.ride_devices d on d.id = t.device_id;
end $$;
create function public.ack_ride_driver_notice(p_notice uuid) returns void language sql security definer set search_path = '' as $$
  delete from private.ride_driver_notices where id = p_notice
$$;
-- Apple or Google said that this address no longer exists
create function public.drop_ride_device(p_device uuid, p_token text) returns void language sql security definer set search_path = '' as $$
  delete from private.ride_devices where id = p_device and token = p_token
$$;

-- ── The offer reached the eyes of the driver ──
create table private.ride_offer_views (
  leg_id uuid not null,
  generation int not null,
  driver_id uuid not null,
  revision int not null,
  via text not null check (via in ('push', 'app')),
  offered_at timestamptz not null,
  seen_at timestamptz not null default now(),
  primary key (leg_id, generation, driver_id, revision),
  -- Leaves with the offer: 30 days, or with the account
  foreign key (leg_id, generation, driver_id) references private.ride_driver_offers (leg_id, generation, driver_id) on delete cascade
);
alter table private.ride_offer_views enable row level security;
create function public.driver_offer_seen(p_leg uuid, p_via text) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_offer private.ride_driver_offers;
begin
  if p_via is null or p_via not in ('push', 'app') then raise exception 'invalid_input'; end if;
  select * into v_offer from private.ride_driver_offers o where o.leg_id = p_leg and o.driver_id = auth.uid()
    order by o.generation desc limit 1;
  if not found then raise exception 'not_allowed'; end if;
  insert into private.ride_offer_views (leg_id, generation, driver_id, revision, via, offered_at)
    values (v_offer.leg_id, v_offer.generation, v_offer.driver_id, v_offer.revision, p_via, v_offer.offered_at) on conflict do nothing;
end $$;

-- ── The address of the phone ──
create or replace function public.ride_device(p_transport text, p_token text, p_enable boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Serialize new token registration with account erasure, which clears every device.
  perform 1 from public.profiles where id = auth.uid() and deleted_at is null for share;
  if not found then
    raise exception 'not_allowed';
  end if;
  if p_enable is false then
    delete from private.ride_devices where driver_id = auth.uid() and transport = p_transport and token = p_token;
    return;
  end if;
  if p_enable is null or not public.ride_push_ready() then
    raise exception 'push_disabled';
  end if;
  if p_transport is null or p_transport not in ('ios', 'android')
     or p_token is null or length(p_token) not between 20 and 4096 or p_token !~ '^[A-Za-z0-9:_-]+$'
     or (p_transport = 'ios' and (length(p_token) not between 64 and 256 or p_token !~ '^[0-9A-Fa-f]+$')) then
    raise exception 'invalid_token';
  end if;
  -- A phone lent to another driver: the address follows it only when the previous driver is offline, and so not called
  delete from private.ride_devices v where v.expires_at <= now() or (v.token = p_token and v.driver_id <> auth.uid()
    and not exists (select from public.ride_drivers d where d.id = v.driver_id and d.online));
  insert into private.ride_devices (driver_id, transport, token, expires_at)
  values (auth.uid(), p_transport, p_token, now() + interval '30 days')
  on conflict (driver_id, transport) do update set token = excluded.token, expires_at = excluded.expires_at;
end $$;

revoke all on table private.ride_driver_notices, private.ride_offer_views from public, anon, authenticated, service_role;
revoke all on function private.ride_offer_details_on(), private.ride_offers_shown(jsonb), private.queue_ride_driver_notice(uuid, uuid, text),
  private.notice_driver_of_cancel(), private.notice_driver_of_change(), public.claim_ride_offer_alerts(), public.ack_ride_driver_notice(uuid),
  public.drop_ride_device(uuid, text), public.driver_offer_seen(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.claim_ride_offer_alerts(), public.ack_ride_driver_notice(uuid), public.drop_ride_device(uuid, text) to service_role;
grant execute on function public.driver_offer_seen(uuid, text) to authenticated;
