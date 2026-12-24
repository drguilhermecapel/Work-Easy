-- Plan CP-09 (DD208): the passenger shows the trip to somebody without an account, by a link that ends by itself.
-- The invite by e-mail (private.ride_shares, public.ride_shared_progress) stays as it was.

-- ── Signal "public_share" ──
alter table private.ride_signal_settings
  add column public_share_enabled boolean not null default false,
  add column public_share_ref text check (public_share_ref is null or length(trim(public_share_ref)) between 1 and 160),
  add column public_share_until timestamptz;

create or replace function private.ride_signal_target(p jsonb) returns text language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or exists (select from jsonb_object_keys(p) k where k <> 'signal')
     or coalesce(p ->> 'signal', '') not in ('location', 'push', 'guest_price', 'offer_details', 'public_share') then raise exception 'invalid_input'; end if;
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
                                                 'valid_until', private.ride_activation_ts(s.offer_details_until))
    when 'public_share' then jsonb_build_object('signal', 'public_share', 'enabled', s.public_share_enabled, 'evidence_ref', s.public_share_ref,
                                                'valid_until', private.ride_activation_ts(s.public_share_until)) end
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
  elsif v_signal = 'public_share' then
    update private.ride_signal_settings set public_share_enabled = true, public_share_ref = v_ref, public_share_until = v_until;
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
  elsif v_signal = 'public_share' then update private.ride_signal_settings set public_share_enabled = false;
  else update private.ride_signal_settings set push_enabled = false; end if;
  return jsonb_build_object('target', jsonb_build_object('signal', v_signal), 'before', v_before, 'after', private.ride_signal_state(v_signal));
end $$;
create or replace function private.ride_activation_live_signal(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(private.ride_signal_state('location'), private.ride_signal_state('push'), private.ride_signal_state('guest_price'),
    private.ride_signal_state('offer_details'), private.ride_signal_state('public_share'))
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
                                ('offer_details', s.offer_details_enabled, s.offer_details_until),
                                ('public_share', s.public_share_enabled, s.public_share_until)) x (signal, enabled, until_at)
     where x.enabled and x.until_at <= p_now
  loop
    perform private.audit('ride.signal_expired', 'ride_signal_settings', v_signal,
      private.ride_activation_disable_signal(jsonb_build_object('target', jsonb_build_object('signal', v_signal))));
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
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
        from private.ride_signal_settings s where s.offer_details_enabled and s.offer_details_until > p_now - interval '30 days'
      union all
      select 'ride_signal_public_share', 'Viagem compartilhada por link', s.public_share_until
        from private.ride_signal_settings s where s.public_share_enabled and s.public_share_until > p_now - interval '30 days') d
    where d.due_at is not null and isfinite(d.due_at)
$$;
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
      + (select s.offer_details_enabled::int + s.public_share_enabled::int from private.ride_signal_settings s)
    else private.ride_domain_active_before_proximity(p_domain) end
$$;

-- ── The link ──
create function private.ride_public_share_on() returns boolean language sql stable security definer set search_path = '' as $$
  select private.ride_env() = 'simulation' or coalesce((select s.public_share_enabled
      and (s.public_share_until is null or s.public_share_until > now()) from private.ride_signal_settings s), false)
$$;

create table private.ride_share_links (
  token_hash bytea primary key,
  leg uuid not null references public.ride_legs (id) on delete cascade,
  issuer uuid not null,
  -- Another driver on the same ride ends the link
  driver_id uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '60 minutes',
  revoked_at timestamptz,
  -- How often the link was read in the present minute, by everybody who has it
  minute_at timestamptz not null default now(),
  reads int not null default 0,
  check (expires_at <= created_at + interval '60 minutes')
);
alter table private.ride_share_links enable row level security;
create index ride_share_links_leg on private.ride_share_links (leg);
comment on table private.ride_share_links is 'Links of trips shown without an account: only the hash of each one, for 60 minutes at most';

create function public.ride_share_link(p_leg uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.ride_legs;
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  l := private.lock_safety_leg(p_leg, array['passenger']);
  if l.status <> 'boarded' or l.driver_id is null then raise exception 'invalid_transition'; end if;
  if not private.ride_public_share_on() then raise exception 'not_allowed'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ride-share-link:' || p_leg::text, 0));
  if (select count(*) from private.ride_share_links s where s.leg = p_leg and s.created_at > now() - interval '1 hour') >= 12 then
    raise exception 'rate_limited'; end if;
  insert into private.ride_share_links (token_hash, leg, issuer, driver_id)
    values (sha256(convert_to(v_token, 'UTF8')), l.id, auth.uid(), l.driver_id);
  return jsonb_build_object('token', v_token, 'expires_at', now() + interval '60 minutes');
end $$;

-- Ends every link of the trip, whatever its state: nobody waits for a switch to stop showing where they are
create function public.ride_share_link_stop(p_leg uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.safety_leg(p_leg, array['passenger']);
  update private.ride_share_links set revoked_at = now() where leg = p_leg and issuer = auth.uid() and revoked_at is null;
  return found;
end $$;

-- What whoever has the link sees. Every refusal is the same null: it does not tell a wrong link from an ended one.
create function public.ride_public_progress(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s private.ride_share_links;
  l public.ride_legs;
  v_position jsonb;
  v_driver jsonb;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' or not private.ride_public_share_on() then return null; end if;
  select * into s from private.ride_share_links k
    where k.token_hash = sha256(convert_to(p_token, 'UTF8')) and k.revoked_at is null and k.expires_at > now();
  if s.leg is null then return null; end if;
  select * into l from public.ride_legs g
    where g.id = s.leg and g.driver_id = s.driver_id and g.environment = private.ride_env() and g.status = 'boarded';
  if l.id is null or not private.ride_active_user(s.issuer) or not private.ride_active_user(l.driver_id) then return null; end if;
  -- 120 reads a minute is about twenty people following the same trip
  update private.ride_share_links k
    set reads = case when k.minute_at > now() - interval '1 minute' then k.reads + 1 else 1 end,
        minute_at = case when k.minute_at > now() - interval '1 minute' then k.minute_at else now() end
    where k.token_hash = s.token_hash returning * into s;
  if s.reads > 120 then raise exception 'rate_limited'; end if;
  if l.environment = 'live' then
    select jsonb_build_object('lat', o.latitude, 'lng', o.longitude, 'at', o.observed_at) into v_position
      from private.ride_observations o where o.leg_id = l.id and o.onboard and o.observed_at > now() - interval '2 minutes'
      order by o.observed_at desc limit 1;
    select jsonb_build_object('name', split_part(trim(d.display_name), ' ', 1), 'model', d.vehicle_model, 'color', d.vehicle_color, 'plate', d.vehicle_plate)
      into v_driver from private.ride_driver_credentials c join private.ride_dossiers d on d.driver_id = c.driver_id and d.id::text = c.driver_document_ref
      where c.driver_id = l.driver_id and d.status in ('approved', 'rejected') and d.expires_at > now();
  end if;
  return jsonb_build_object('status', l.status, 'simulation', l.environment = 'simulation', 'now', now(), 'expires_at', s.expires_at,
    'forecast', date_trunc('minute', private.ride_arrival_forecast(l, v_position)), 'driver', v_driver,
    -- Two decimals: a square of about 1 km, as in the invite by e-mail
    'position', case when v_position is not null then jsonb_build_object('lat', round((v_position ->> 'lat')::numeric, 2),
      'lng', round((v_position ->> 'lng')::numeric, 2), 'at', v_position -> 'at') end);
end $$;

-- The screen of the passenger knows whether it may offer the link, and until when somebody can be looking
create or replace function public.ride_trip_view(p_leg uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  l public.ride_legs := private.safety_leg(p_leg, array['passenger']);
  v jsonb := public.ride_progress(p_leg);
begin
  -- `now` lets a device with a wrong clock count the minutes
  return v || jsonb_build_object('now', now(),
    'forecast', private.ride_arrival_forecast(l, v -> 'position'),
    'arrived_at', case when l.status = 'arriving' then (select a.arrived_at from private.ride_pickup_arrivals a where a.leg_id = l.id) end,
    'share', case when l.status = 'boarded' then jsonb_build_object('open', private.ride_public_share_on(),
      'until', (select max(s.expires_at) from private.ride_share_links s
        where s.leg = l.id and s.driver_id = l.driver_id and s.revoked_at is null and s.expires_at > now())) end,
    'driver', public.ride_trip_driver_identity(p_leg));
end $$;

-- ── The link leaves with the trip and with the account ──
create function private.forget_ride_share_links() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.ride_share_links where leg = new.id;
  return null;
end $$;
create trigger ride_share_links_end after update of status, driver_id on public.ride_legs for each row
  when (new.status in ('completed', 'cancelled', 'unknown') or new.driver_id is distinct from old.driver_id)
  execute function private.forget_ride_share_links();
CREATE OR REPLACE FUNCTION private.on_safety_account_erasure()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 delete from private.ride_chat m using public.ride_legs l,public.rides r where m.leg=l.id and r.id=l.ride_id and new.id in (m.author,m.driver_id,r.passenger_id);
 delete from private.ride_shares where issuer=new.id or driver_id=new.id;
 delete from private.ride_share_links where issuer=new.id or driver_id=new.id;
 delete from private.ride_access_preferences where owner_id=new.id;
 delete from private.ride_pair_blocks where new.id in(actor,other);
 delete from private.ride_recording_notices where actor=new.id;
 delete from private.ride_wellness_ack where actor=new.id;
 delete from private.ride_incident_media m where m.uploader=new.id and not exists(select from private.ride_incident_media_holds h where h.media=m.id and h.until_at>now());
 return null;
end $function$;

CREATE OR REPLACE FUNCTION private.purge_ride_safety_before_minors()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 delete from private.ride_chat where sent_at<=now()-interval '24 hours';
 delete from private.ride_shares where expires_at<=now() or revoked_at is not null;
 -- An hour more, so that the limit of links per hour counts the ended ones
 delete from private.ride_share_links where created_at<=now()-interval '1 hour';
 delete from private.ride_safety_paths where expires_at<=now();
 delete from private.ride_incident_media m where m.expires_at<=now() and not exists(select from private.ride_incident_media_holds h where h.media=m.id and h.until_at>now());
 delete from private.ride_pins where consumed_at is null and expires_at<=now()-interval '24 hours';
 delete from private.ride_wellness_ack where at<now()-interval '24 hours';
 delete from private.ride_access_preferences p using public.ride_legs l where l.id=p.leg and l.status in ('completed','cancelled') and l.updated_at<now()-interval '24 hours';
$function$;

revoke all on function private.ride_public_share_on(), private.forget_ride_share_links(), public.ride_share_link(uuid), public.ride_share_link_stop(uuid),
  public.ride_public_progress(text) from public, anon, authenticated, service_role;
grant execute on function public.ride_share_link(uuid), public.ride_share_link_stop(uuid) to authenticated;
grant execute on function public.ride_public_progress(text) to anon, authenticated;
