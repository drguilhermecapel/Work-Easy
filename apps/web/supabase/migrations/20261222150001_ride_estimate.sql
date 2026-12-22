-- Plan CP-04: route, closed price and arrival in one call, without a tap and (behind its own switch) without an account.
--  * public.ride_estimate_gate(): who may ask, whether the WorkEasy network serves the two points, and the daily limit.
--    It runs before any road router is called; without a network it answers {"network": false}.
--  * public.ride_estimate_options(): the same list as ride_class_options (private.ride_class_list), for a route that
--    exists only in memory. Same tariff, same rounding, same arrival. Nothing is stored about the route.
--  * The price before signing in (item 2 of the four privacy items) is a third ride signal: evidence, validity and four
--    eyes (DD132), off until then. The functions below named "signal" are those of 20261222140001 with that signal added.

-- ── Signal "guest_price" ──
alter table private.ride_signal_settings
  add column guest_price_enabled boolean not null default false,
  add column guest_price_ref text check (guest_price_ref is null or length(trim(guest_price_ref)) between 1 and 160),
  add column guest_price_until timestamptz;

create or replace function private.ride_signal_target(p jsonb) returns text language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or exists (select from jsonb_object_keys(p) k where k <> 'signal')
     or coalesce(p ->> 'signal', '') not in ('location', 'push', 'guest_price') then raise exception 'invalid_input'; end if;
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
                                               'valid_until', private.ride_activation_ts(s.guest_price_until)) end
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
  else update private.ride_signal_settings set push_enabled = false; end if;
  return jsonb_build_object('target', jsonb_build_object('signal', v_signal), 'before', v_before, 'after', private.ride_signal_state(v_signal));
end $$;
create or replace function private.ride_activation_live_signal(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(private.ride_signal_state('location'), private.ride_signal_state('push'), private.ride_signal_state('guest_price'))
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
                                ('guest_price', s.guest_price_enabled, s.guest_price_until)) x (signal, enabled, until_at)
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
  with env as (select private.ride_env() as code), raw (item, label, due_at) as (
    select 'external_apps', 'Lista de outros aplicativos de corrida', least(n.external_apps_until,
             (select min(a.valid_until) from private.ride_external_apps a where a.environment = n.environment and a.enabled))
      from private.ride_network n, env where n.environment = env.code and n.external_apps_enabled
    union all
    select 'ride_network', 'Rede própria de corridas', n.release_until
      from private.ride_network n, env where n.environment = env.code and n.module_enabled
    union all
    select 'ride_area', 'Autorização de área das corridas', min(a.until_at)
      from private.ride_area_authorizations a, env where env.code = 'live' and a.until_at > p_now - interval '30 days'
    union all
    select 'ride_modality', 'Autorização de modalidade de corrida', min(m.valid_until)
      from private.ride_market_modalities m, env
     where m.environment = env.code and m.status <> 'inventory' and m.valid_until > p_now - interval '30 days'
    union all
    -- The last policy of each direction: an older one already replaced is not a pending item
    select 'ride_safety', 'Seguro das corridas', min(s.until_at)
      from (select upper(range_agg(p.period)) as until_at from private.ride_safety_policies p, env
             where p.environment = env.code group by p.origin, p.destination) s
     where s.until_at > p_now - interval '30 days'
    union all
    select 'ride_psp', 'Contrato de pagamento das corridas', min(c.valid_until)
      from private.ride_live_psp_corridors c, env where env.code = 'live' and c.valid_until > p_now - interval '30 days'
    union all
    select 'ride_finance', 'Liberação financeira das corridas', f.until_at
      from private.ride_live_finance_release f, env where env.code = 'live' and f.enabled
    union all
    select 'ride_method', 'Liberação do meio de pagamento das corridas', min(r.until_at)
      from (select upper(range_agg(x.validity)) as until_at from private.ride_method_releases x, env
             where x.environment = env.code group by x.origin, x.destination, x.method) r
     where r.until_at > p_now - interval '30 days'
    union all
    select 'ride_signal_location', 'Posição do motorista', s.location_until from private.ride_signal_settings s where s.location_enabled
    union all
    select 'ride_signal_push', 'Aviso de corrida no aparelho', s.push_until from private.ride_signal_settings s where s.push_enabled
    union all
    select 'ride_signal_guest_price', 'Preço da corrida antes de entrar', s.guest_price_until from private.ride_signal_settings s where s.guest_price_enabled
    union all
    select 'ai_pilot', 'Grupo de teste da IA', max(a.expires_at) from private.ai_pilot_accounts a
  )
  select r.item, r.label, r.due_at, private.sp_date(r.due_at) - private.sp_date(p_now)
    from raw r
   where r.due_at is not null and isfinite(r.due_at) and r.due_at > p_now - interval '30 days'
$$;
create or replace function private.ride_domain_active(p_domain text) returns int
language sql stable security definer set search_path = '' as $$
  select (case p_domain
    when 'area' then (select count(*) from private.ride_area_authorizations where until_at > now())
    when 'modality' then (select count(*) from private.ride_market_modalities where environment = 'live' and status <> 'inventory' and valid_until > now())
    when 'network' then (select n.module_enabled::int + n.quote_enabled::int + n.dispatch_enabled::int + n.monetization_enabled::int
                           from private.ride_network n where n.environment = 'live' and private.ride_activation_network_current())
    when 'safety' then (select count(*) from private.ride_safety_policies where environment = 'live' and period @> now())
    when 'staffing' then (select count(*) from private.ride_coverage where period @> now())
    when 'psp' then (select count(*) from private.ride_live_psp_corridors where valid_until > now())
    when 'method' then (select count(*) from private.ride_method_releases where environment = 'live' and validity @> now())
    when 'fleet_receiving' then (select count(*) from private.ride_fleet_receiving_authorizations
                                  where environment = 'live' and revoked_at is null and valid_until > now())
    when 'org_billing' then (select count(*) from private.ride_org_billing_contracts where environment = 'live' and enabled and valid_until > now())
    when 'external_apps' then (select count(*) from private.ride_external_apps a join private.ride_network n using (environment)
                                where environment = 'live' and a.enabled and a.valid_until > now()
                                  and n.external_apps_enabled and n.external_apps_until > now())
    when 'signal' then (select s.location_enabled::int + s.push_enabled::int + s.guest_price_enabled::int from private.ride_signal_settings s)
  end)::int
$$;

-- ── Who may ask, and where ──
-- The WorkEasy network takes requests now: the same rule as require_ride_feature('quote'), without a person.
create function private.ride_quote_open() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from private.ride_network n where n.environment = private.ride_env()
    and n.module_enabled and n.quote_enabled and (n.environment <> 'live' or private.ride_activation_network_current()))
$$;
create function private.ride_guest_price_on() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.guest_price_enabled and (s.guest_price_until is null or s.guest_price_until > now())
                     from private.ride_signal_settings s), false)
$$;

-- Read by the visitor's screen before it sends any point: while this is false, no coordinate leaves the device.
create function public.ride_guest_price_open() returns boolean language sql stable security definer set search_path = '' as $$
  select private.ride_guest_price_on() and private.ride_quote_open()
$$;

-- The daily count of price checks lives beside the visitor's address searches (CP-02): digest, day and number only,
-- removed after two days. '*price' is the total of the visitors, so they never use up what signed-in people have.
alter table private.ride_public_usage drop constraint ride_public_usage_bucket_check;
alter table private.ride_public_usage add constraint ride_public_usage_bucket_check
  check (bucket in ('*', '*price') or bucket ~ '^[0-9a-f]{64}$');

-- Called by ride-estimate with a person (p_user) or a visitor (p_key, the salted digest of CP-02).
-- {"network": false}: nothing to price here, and no router may be called. Limits a day: 100 per person, 20 per
-- visitor, 1000 for all visitors. A point outside the served areas does not count.
create function public.ride_estimate_gate(p_user uuid, p_key text, p_origin jsonb, p_destination jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_env text := private.ride_env();
  v_day date := private.sp_date(now());
  v_key text := p_key;
  v_areas jsonb;
  v_calls int;
begin
  if p_user is not null then
    if not private.ride_active_user(p_user) then raise exception 'not_allowed'; end if;
    v_key := encode(sha256(convert_to('price|' || v_day || '|' || p_user, 'UTF8')), 'hex');
  elsif not private.ride_guest_price_on() then
    raise exception 'not_allowed';
  elsif v_key is null or v_key !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_input';
  end if;
  if not private.ride_quote_open() then return '{"network": false}'; end if;

  v_areas := public.ride_geocode_areas(jsonb_build_array(p_origin, p_destination));
  if v_areas ->> 0 is null or v_areas ->> 1 is null
     -- ride_quote refuses a pair of areas that belongs to an intercity corridor; ride_prepare_route, an unknown rehearsal area
     or private.ride_corridor_registered(v_env, v_areas ->> 0, v_areas ->> 1)
     or (v_env = 'simulation' and (not exists (select from private.ride_routes r where r.environment = v_env and r.origin = v_areas ->> 0)
                                or not exists (select from private.ride_routes r where r.environment = v_env and r.destination = v_areas ->> 1))) then
    return '{"network": false}';
  end if;

  delete from private.ride_public_usage u where u.day < v_day - 1;
  if p_user is null and (select u.calls from private.ride_public_usage u where u.bucket = '*price' and u.day = v_day) >= 1000 then
    raise exception 'rate_limited';
  end if;
  insert into private.ride_public_usage (bucket, day) values (v_key, v_day)
    on conflict (bucket, day) do update set calls = private.ride_public_usage.calls + 1 returning calls into v_calls;
  if v_calls > (case when p_user is null then 20 else 100 end) then raise exception 'rate_limited'; end if;
  if p_user is null then
    insert into private.ride_public_usage (bucket, day) values ('*price', v_day)
      on conflict (bucket, day) do update set calls = private.ride_public_usage.calls + 1;
  end if;
  return jsonb_build_object('network', true, 'origin', v_areas ->> 0, 'destination', v_areas ->> 1);
end $$;

-- ── Options of a route measured by the server ──
create function public.ride_estimate_options(p_user uuid, p_origin text, p_destination text, p_meters int, p_minutes int) returns jsonb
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
  return jsonb_build_object('market', k.code, 'currency', k.currency,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('code', o -> 'code', 'label', o -> 'label', 'fare_cents', o -> 'fare_cents',
        'available', o -> 'available', 'approach_minutes', o -> 'approach_minutes', 'duration_minutes', o -> 'duration_minutes') order by i), '[]')
      from jsonb_array_elements(private.ride_class_list(c, c.passenger_id, now(), null)) with ordinality e (o, i)));
end $$;

revoke all on function private.ride_quote_open(), private.ride_guest_price_on(), public.ride_guest_price_open(),
  public.ride_estimate_gate(uuid, text, jsonb, jsonb), public.ride_estimate_options(uuid, text, text, int, int)
  from public, anon, authenticated, service_role;
grant execute on function public.ride_guest_price_open() to anon, authenticated;
grant execute on function public.ride_estimate_gate(uuid, text, jsonb, jsonb), public.ride_estimate_options(uuid, text, text, int, int) to service_role;
