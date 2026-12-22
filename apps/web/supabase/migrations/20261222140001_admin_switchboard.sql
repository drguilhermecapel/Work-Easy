-- Plan FD-12: one screen that answers "o que está ligado?", validity alerts and the ride signals by an audited path.
--  * public.admin_switchboard(): every setting with who changed it and when, the ride domains, the validities and
--    the channels with a credential, in one read. Administrators only; nothing is written.
--  * private.expiring_items(): what stops working on a date. A daily job e-mails 30 and 7 days before.
--  * The ride signals (location, push) become the domain "signal" of the four-eyes console (DD132): until now they
--    could only be changed with SQL. A signal past its validity is turned off by a job, with an audit row.
--  * admin_set_setting refuses to turn on a setting that has no effect today (held payment).
--  * The Edge Functions report, per channel, only "configured or not". No credential reaches the database.

-- ── Channels: a yes or no from the functions ──
create table private.channel_status (
  channel text primary key check (channel in ('email', 'whatsapp', 'web_push', 'android_push', 'ios_push', 'payments',
                                              'payments_webhook', 'ai', 'route', 'address')),
  configured boolean not null,
  reported_at timestamptz not null default now()
);
alter table private.channel_status enable row level security;
revoke all on private.channel_status from public, anon, authenticated, service_role;

-- Only true or false of a known channel is stored: anything else is refused, so a value can never land here.
create function public.report_channel_status(p_status jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status is null or jsonb_typeof(p_status) <> 'object'
     or exists (select from jsonb_each(p_status) e where jsonb_typeof(e.value) <> 'boolean') then
    raise exception 'invalid_input';
  end if;
  insert into private.channel_status as s (channel, configured)
  select e.key, e.value = 'true'::jsonb from jsonb_each(p_status) e
  on conflict (channel) do update set configured = excluded.configured, reported_at = now()
    where s.configured is distinct from excluded.configured or s.reported_at < now() - interval '1 hour';
end $$;
revoke all on function public.report_channel_status(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.report_channel_status(jsonb) to service_role;

-- ── Ride signals: domain "signal" of the four-eyes console ──
-- target {signal: location | push}; payload {}; the act keeps its evidence and validity beside the switch.
-- A row written before this migration has neither and keeps its reading.
alter table private.ride_signal_settings
  add column location_ref text check (location_ref is null or length(trim(location_ref)) between 1 and 160),
  add column location_until timestamptz,
  add column push_ref text check (push_ref is null or length(trim(push_ref)) between 1 and 160),
  add column push_until timestamptz;
insert into private.ride_activation_domains (domain, label, position) values ('signal', 'Sinais da corrida', 120);

create function private.ride_signal_target(p jsonb) returns text language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or exists (select from jsonb_object_keys(p) k where k <> 'signal')
     or coalesce(p ->> 'signal', '') not in ('location', 'push') then raise exception 'invalid_input'; end if;
  return p ->> 'signal';
end $$;
create function private.ride_signal_state(p_signal text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case p_signal
    when 'location' then jsonb_build_object('signal', 'location', 'enabled', s.location_enabled, 'evidence_ref', s.location_ref,
                                            'valid_until', private.ride_activation_ts(s.location_until))
    when 'push' then jsonb_build_object('signal', 'push', 'enabled', s.push_enabled, 'evidence_ref', s.push_ref,
                                        'valid_until', private.ride_activation_ts(s.push_until)) end
    from private.ride_signal_settings s
$$;
create function private.ride_activation_check_signal(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_signal text := private.ride_signal_target(p -> 'target');
begin
  if jsonb_typeof(p -> 'payload') is distinct from 'object' or p -> 'payload' <> '{}'::jsonb then raise exception 'invalid_input'; end if;
  return jsonb_build_object('target', jsonb_build_object('signal', v_signal), 'payload', '{}'::jsonb,
    'after', jsonb_build_object('signal', v_signal, 'enabled', true, 'evidence_ref', p ->> 'evidence_ref', 'valid_until', p ->> 'valid_until'));
end $$;
create function private.ride_activation_state_signal(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.ride_signal_state(p -> 'target' ->> 'signal')
$$;
create function private.ride_activation_apply_signal(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_signal text := private.ride_signal_target(p -> 'target');
  v_ref text := p ->> 'evidence_ref';
  v_until timestamptz := (p ->> 'valid_until')::timestamptz;
begin
  if v_signal = 'location' then
    update private.ride_signal_settings set location_enabled = true, location_ref = v_ref, location_until = v_until;
  else
    update private.ride_signal_settings set push_enabled = true, push_ref = v_ref, push_until = v_until;
  end if;
  return private.ride_signal_state(v_signal);
end $$;
create function private.ride_activation_disable_signal(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_signal text := private.ride_signal_target(p -> 'target');
  v_before jsonb;
begin
  perform from private.ride_signal_settings for update;
  v_before := private.ride_signal_state(v_signal);
  if v_signal = 'location' then update private.ride_signal_settings set location_enabled = false;
  else update private.ride_signal_settings set push_enabled = false; end if;
  return jsonb_build_object('target', jsonb_build_object('signal', v_signal), 'before', v_before, 'after', private.ride_signal_state(v_signal));
end $$;
create function private.ride_activation_live_signal(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(private.ride_signal_state('location'), private.ride_signal_state('push'))
$$;

-- The functions that read the switches do not know the validity, so the switch itself goes off when it passes.
create function private.expire_ride_signals(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_signal text;
  v_count int := 0;
begin
  for v_signal in
    select x.signal from private.ride_signal_settings s
     cross join lateral (values ('location', s.location_enabled, s.location_until), ('push', s.push_enabled, s.push_until)) x (signal, enabled, until_at)
     where x.enabled and x.until_at <= p_now
  loop
    perform private.audit('ride.signal_expired', 'ride_signal_settings', v_signal,
      private.ride_activation_disable_signal(jsonb_build_object('target', jsonb_build_object('signal', v_signal))));
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ── Validities ──
-- One row per thing in force that ends on a date. Labels are fixed texts: no person, company or address.
-- An item that ended in the last 30 days still shows, so a missed date is not silent.
create function private.expiring_items(p_now timestamptz default now())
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
    select 'ai_pilot', 'Grupo de teste da IA', max(a.expires_at) from private.ai_pilot_accounts a
  )
  select r.item, r.label, r.due_at, private.sp_date(r.due_at) - private.sp_date(p_now)
    from raw r
   where r.due_at is not null and isfinite(r.due_at) and r.due_at > p_now - interval '30 days'
$$;

-- The alert of each item and date goes out once at 30 days and once at 7.
alter table private.ops_alerts add column subject text check (subject is null or char_length(subject) <= 120);
alter table private.ops_alerts drop constraint ops_alerts_kind_check;
alter table private.ops_alerts add constraint ops_alerts_kind_check
  check (kind in ('site_down', 'client_errors', 'daily_digest', 'weekly_digest', 'validity'));

insert into public.platform_settings (key, value, internal) values ('ops_validity_alerts_enabled', 'true'::jsonb, true)
on conflict (key) do nothing;
alter table public.platform_settings add constraint ops_validity_alerts_flag_boolean
  check (key <> 'ops_validity_alerts_enabled' or jsonb_typeof(value) = 'boolean');

create function private.ops_validity_alerts(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_text text;
begin
  if not exists (select from public.platform_settings where key = 'ops_validity_alerts_enabled' and value = 'true'::jsonb) then
    return 0;
  end if;
  with due as (
    select i.label, i.due_at, i.days_left,
           i.item || '|' || private.sp_date(i.due_at) || '|' || case when i.days_left <= 7 then 7 else 30 end as subject
      from private.expiring_items(p_now) i where i.days_left between 0 and 30
  ), sent as (
    insert into private.ops_alerts (kind, subject, opened_at, closed_at)
    select 'validity', d.subject, p_now, p_now from due d
     where not exists (select from private.ops_alerts a where a.kind = 'validity' and a.subject = d.subject)
    returning subject
  )
  select string_agg(format('%s: vence em %s (%s dias)', d.label, to_char(private.sp_date(d.due_at), 'DD/MM/YYYY'), d.days_left),
                    '; ' order by d.due_at, d.label)
    into v_text from due d join sent s using (subject);
  if v_text is null then return 0; end if;
  return private.alert_admins('Validades do WorkEasy perto do fim', v_text
    || '. Depois da data, o item para de funcionar. Veja o que fazer em Administração, O que está ligado.');
end $$;

-- 10:23 UTC, after the daily digest; the signals are checked every hour
select cron.schedule('workeasy-ops-validity', '23 10 * * *', 'select private.ops_validity_alerts()');
select cron.schedule('workeasy-ride-signal-expiry', '41 * * * *', 'select private.expire_ride_signals()');

-- ── Settings without effect ──
-- Kept in the table by earlier versions: no rule reads them today (service commission is a fixed 10%, D14; the paid
-- plan is retired). escrow_enabled only changes the words of the payment panel: no charge is held.
create function private.settings_without_effect() returns text[] language sql immutable set search_path = '' as $$
  select array['escrow_enabled', 'commission_bps', 'commission_cap_cents', 'free_proposals_per_month', 'pro_price_cents', 'pro_trial_days']
$$;

-- Same function as 20261124100009, except for the two checks marked "FD-12"
create or replace function public.admin_set_setting(p_key text, p_value jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_min numeric;
  v_max numeric;
  v_number numeric;
begin
  perform private.require_admin();
  if nullif(trim(p_key), '') is null or p_value is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  if p_key in ('commission_enabled', 'escrow_enabled', 'care_line_open') then
    if jsonb_typeof(p_value) <> 'boolean' then
      raise exception 'invalid_setting' using errcode = '23514', detail = p_key || ' is true or false';
    end if;
  elsif p_key = 'pilot_neighborhoods' then
    if jsonb_typeof(p_value) <> 'array'
       or jsonb_array_length(p_value) > 200
       or exists (select 1 from jsonb_array_elements(p_value) e
                   where jsonb_typeof(e.value) <> 'string'
                      or not exists (select 1 from public.neighborhoods n where n.slug = e.value #>> '{}')) then
      raise exception 'invalid_setting' using errcode = '23514',
        detail = p_key || ' is a list of neighborhood slugs that exist';
    end if;
  elsif p_key in ('commission_bps', 'pro_price_cents', 'proposal_limit', 'labor_lock_days_per_week',
                  'commission_cap_cents', 'free_proposals_per_month', 'pro_trial_days', 'pro_grace_days',
                  'provider_review_sla_days') then -- FD-12: the days of the review are edited on the screen
    select r.lo, r.hi into v_min, v_max
      from (values ('commission_bps', 0, 5000), ('pro_price_cents', 100, 100000),
                   ('proposal_limit', 1, 10), ('labor_lock_days_per_week', 1, 7),
                   ('commission_cap_cents', 0, 1000000), ('free_proposals_per_month', 0, 100),
                   ('pro_trial_days', 0, 90), ('pro_grace_days', 0, 60), ('provider_review_sla_days', 1, 10)) as r(k, lo, hi)
     where r.k = p_key;
    if jsonb_typeof(p_value) <> 'number' then
      raise exception 'invalid_setting' using errcode = '23514', detail = p_key || ' is a whole number';
    end if;
    v_number := (p_value #>> '{}')::numeric;
    if v_number <> trunc(v_number) or v_number < v_min or v_number > v_max then
      raise exception 'invalid_setting' using errcode = '23514',
        detail = p_key || ' is a whole number from ' || v_min || ' to ' || v_max;
    end if;
  end if;

  -- FD-12: turning on a promise the system does not keep is refused; turning it off always passes
  if p_value = 'true'::jsonb and p_key = any (private.settings_without_effect()) then
    raise exception 'setting_without_effect' using errcode = 'P0001', detail = p_key;
  end if;

  select value into v_old from public.platform_settings where key = p_key;
  insert into public.platform_settings (key, value) values (p_key, p_value)
  on conflict (key) do update set value = excluded.value;

  perform private.audit('setting.changed', 'platform_setting', p_key,
                        jsonb_build_object('from', v_old, 'to', p_value));
  return p_value;
end;
$$;

-- ── The switchboard ──
-- How many records of each ride domain are in force now. null = a domain this function does not know.
create function private.ride_domain_active(p_domain text) returns int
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
    when 'signal' then (select s.location_enabled::int + s.push_enabled::int from private.ride_signal_settings s)
  end)::int
$$;

create function public.admin_switchboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'settings', (select coalesce(jsonb_agg(jsonb_build_object(
        'key', s.key, 'value', s.value, 'internal', s.internal, 'has_effect', s.key <> all (private.settings_without_effect()),
        'changed_at', c.at, 'changed_by', c.full_name) order by s.key), '[]')
      from public.platform_settings s
      left join lateral (select a.at, p.full_name from public.audit_log a left join public.profiles p on p.id = a.actor_id
                          where a.action = 'setting.changed' and a.entity = 'platform_setting' and a.entity_id = s.key
                          order by a.at desc, a.id desc limit 1) c on true),
    'rides', jsonb_build_object(
      'environment', private.ride_env(),
      'domains', (select coalesce(jsonb_agg(jsonb_build_object('domain', d.domain, 'label', d.label,
          'active', private.ride_domain_active(d.domain),
          'pending', (select count(*) from private.ride_activation_proposals r
                       where r.domain = d.domain and r.status = 'pending' and r.expires_at > now())) order by d.position), '[]')
        from private.ride_activation_domains d),
      'signals', private.ride_activation_live_signal('{}'::jsonb)),
    'validities', (select coalesce(jsonb_agg(jsonb_build_object('item', i.item, 'label', i.label, 'due_at', i.due_at,
        'days_left', i.days_left) order by i.due_at, i.item), '[]') from private.expiring_items() i),
    'channels', (select coalesce(jsonb_agg(jsonb_build_object('channel', c.channel, 'configured', c.configured,
        'reported_at', c.reported_at) order by c.channel), '[]') from private.channel_status c),
    'ai_pilot_accounts', (select count(distinct a.account_id) from private.ai_pilot_accounts a where a.expires_at > now()));
end $$;
revoke all on function public.admin_switchboard() from public, anon, authenticated, service_role;
grant execute on function public.admin_switchboard() to authenticated;

revoke all on function private.ride_signal_target(jsonb), private.ride_signal_state(text), private.ride_activation_check_signal(jsonb),
  private.ride_activation_state_signal(jsonb), private.ride_activation_apply_signal(jsonb), private.ride_activation_disable_signal(jsonb),
  private.ride_activation_live_signal(jsonb), private.expire_ride_signals(timestamptz), private.expiring_items(timestamptz),
  private.ops_validity_alerts(timestamptz), private.settings_without_effect(), private.ride_domain_active(text)
  from public, anon, authenticated, service_role;
