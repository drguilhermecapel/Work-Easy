-- Plan FD-14 (DD227): the AI assistants open by a percentage of the accounts, on the administration screen, under a
-- daily ceiling. Everything starts closed: both switches off, 0% of the accounts and a ceiling of zero.
-- The test group (private.ai_pilot_accounts) keeps working as before, beside the percentage.

insert into public.platform_settings (key, value, internal) values
  ('request_assist_enabled', 'false'::jsonb, true),
  ('quote_assist_enabled', 'false'::jsonb, true),
  ('ai_pilot_daily_usd_micros', '0'::jsonb, true),
  ('ai_pilot_percent', '0'::jsonb, true)
on conflict (key) do nothing;

/** 0 to 99, always the same for an account: raising the percentage only adds people, and nobody is stored. */
create function private.ai_pilot_bucket(p_user uuid) returns integer
language sql immutable strict set search_path = '' as $$
  select ('x' || substr(md5('ai_pilot:' || p_user::text), 1, 7))::bit(28)::integer % 100;
$$;

create function private.ai_pilot_percent() returns integer
language sql stable set search_path = '' as $$
  select coalesce((
    select case when jsonb_typeof(value) = 'number' and value::text ~ '^[0-9]{1,3}$' then least(value::text::integer, 100) else 0 end
    from public.platform_settings where key = 'ai_pilot_percent'), 0);
$$;

create or replace function private.ai_pilot_enabled(p_user uuid, p_feature text)
returns boolean
language sql stable
set search_path = ''
as $$
  select p_user is not null
    and p_feature in ('request_assist', 'quote_assist')
    and private.ai_pilot_budget() > 0
    and exists (
      select 1 from public.platform_settings
      where key = p_feature || '_enabled' and value = 'true'::jsonb
    )
    and (private.ai_pilot_bucket(p_user) < private.ai_pilot_percent()
      or exists (
        select 1 from private.ai_pilot_accounts
        where account_id = p_user and feature = p_feature and expires_at > now()
      ));
$$;

/** What the ceiling already counts: the last 24 hours, with the reserve of each call or its cost when that is higher. */
create function public.admin_ai_usage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object(
      'calls', count(*),
      'spent_usd_micros', coalesce(sum(greatest(c.reserved_usd_micros, coalesce(c.cost_usd_micros, 0))), 0),
      'limit_usd_micros', private.ai_pilot_budget())
    from private.ai_pilot_calls c where c.started_at > now() - interval '1 day');
end $$;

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

  if p_key in ('commission_enabled', 'escrow_enabled', 'care_line_open', 'request_assist_enabled', 'quote_assist_enabled') then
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
                  'provider_review_sla_days', -- FD-12: the days of the review are edited on the screen
                  'ai_pilot_percent', 'ai_pilot_daily_usd_micros') then -- FD-14: how many accounts, and the daily ceiling
    select r.lo, r.hi into v_min, v_max
      from (values ('commission_bps', 0, 5000), ('pro_price_cents', 100, 100000),
                   ('proposal_limit', 1, 10), ('labor_lock_days_per_week', 1, 7),
                   ('commission_cap_cents', 0, 1000000), ('free_proposals_per_month', 0, 100),
                   ('pro_trial_days', 0, 90), ('pro_grace_days', 0, 60), ('provider_review_sla_days', 1, 10),
                   ('ai_pilot_percent', 0, 100), ('ai_pilot_daily_usd_micros', 0, 2000000)) as r(k, lo, hi)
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

revoke all on function private.ai_pilot_bucket(uuid), private.ai_pilot_percent(), public.admin_ai_usage()
  from public, anon, authenticated, service_role;
grant execute on function public.admin_ai_usage() to authenticated;
