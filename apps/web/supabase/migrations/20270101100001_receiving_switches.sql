-- DD257 and DD258: what the payment company answered in writing on 31/12/2026, kept by the database.
--
-- 1. escrow_enabled (DD240) cannot be turned on: receiving the client's payment in the platform's account and sending
--    the professional's part later is not authorized. Turning it off always passes. If that answer ever changes, a new
--    migration empties private.settings_not_authorized().
-- 2. receiving_accounts_enabled: whether a professional can open a receiving account in the app. Each one is charged to
--    the platform and the first starts the evaluation period, while the jobs of this phase are paid directly to who
--    works (DD242, DD244). It starts off; accounts that already exist go on as they are.

create function private.settings_not_authorized() returns text[] language sql immutable set search_path = '' as $$
  select array['escrow_enabled']
$$;
revoke all on function private.settings_not_authorized() from public, anon, authenticated, service_role;

insert into public.platform_settings (key, value) values ('receiving_accounts_enabled', 'false'::jsonb)
on conflict (key) do nothing;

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

  if p_key in ('commission_enabled', 'escrow_enabled', 'care_line_open', 'request_assist_enabled', 'request_assist_open',
                'quote_assist_enabled', 'receiving_accounts_enabled') then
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

  -- DD257: what the payment company does not allow is refused; turning it off always passes
  if p_value = 'true'::jsonb and p_key = any (private.settings_not_authorized()) then
    raise exception 'setting_not_authorized' using errcode = 'P0001', detail = p_key;
  end if;

  select value into v_old from public.platform_settings where key = p_key;
  insert into public.platform_settings (key, value) values (p_key, p_value)
  on conflict (key) do update set value = excluded.value;

  perform private.audit('setting.changed', 'platform_setting', p_key,
                        jsonb_build_object('from', v_old, 'to', p_value));
  return p_value;
end;
$$;

with turned_off as (
  update public.platform_settings s set value = 'false'::jsonb
   where s.key = any (private.settings_not_authorized()) and s.value = 'true'::jsonb
  returning s.key)
select private.audit('setting.changed', 'platform_setting', t.key,
                     jsonb_build_object('from', true, 'to', false, 'decision', 'DD257'))
  from turned_off t;
