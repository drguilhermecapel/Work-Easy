-- Phase A is closed by default. A short-lived cohort lives outside the Data API.
create table private.ai_pilot_accounts (
  account_id uuid not null references public.profiles(id) on delete cascade,
  feature text not null check (feature in ('request_assist', 'quote_assist')),
  expires_at timestamptz not null,
  primary key (account_id, feature)
);

-- Keep reservations after account deletion so erasure cannot restore the global budget.
-- A task id is random, scoped by account and feature in reporting, and expires with this row.
create table private.ai_pilot_calls (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.profiles(id) on delete set null,
  task_id uuid not null,
  feature text not null check (feature in ('request_assist', 'quote_assist')),
  started_at timestamptz not null default clock_timestamp(),
  reserved_usd_micros integer not null,
  model text not null,
  config_version text not null,
  outcome text check (outcome in ('ok', 'refusal', 'incomplete', 'invalid_output', 'error')),
  latency_ms integer check (latency_ms >= 0),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  cost_usd_micros integer check (cost_usd_micros >= 0),
  shown boolean not null default false,
  applied boolean not null default false,
  edited boolean not null default false,
  rejected boolean not null default false
);

create index ai_pilot_calls_started_idx on private.ai_pilot_calls (started_at);
create index ai_pilot_calls_account_feature_started_idx on private.ai_pilot_calls (account_id, feature, started_at);

alter table private.ai_pilot_accounts enable row level security;
alter table private.ai_pilot_calls enable row level security;
revoke all on private.ai_pilot_accounts, private.ai_pilot_calls from public, anon, authenticated;

create function private.ai_pilot_budget()
returns integer
language sql stable
set search_path = ''
as $$
  select coalesce((
    select case when jsonb_typeof(value) = 'number' and value::text ~ '^[1-9][0-9]{0,8}$'
      then value::text::integer else 0 end
    from public.platform_settings where key = 'ai_pilot_daily_usd_micros'
  ), 0);
$$;

create function private.ai_pilot_enabled(p_user uuid, p_feature text)
returns boolean
language sql stable
set search_path = ''
as $$
  select p_feature in ('request_assist', 'quote_assist')
    and private.ai_pilot_budget() > 0
    and exists (
      select 1 from public.platform_settings
      where key = p_feature || '_enabled' and value = 'true'::jsonb
    )
    and exists (
      select 1 from private.ai_pilot_accounts
      where account_id = p_user and feature = p_feature and expires_at > now()
    );
$$;

create function public.ai_pilot_available(p_feature text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(private.ai_pilot_enabled(auth.uid(), p_feature), false);
$$;

create function public.begin_ai_pilot_call(
  p_user uuid, p_feature text, p_task uuid, p_user_limit integer, p_model text, p_config_version text
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_now timestamptz;
  -- Haiku 5.5 standard rates, input under 100k tokens and output at most 1200 tokens.
  -- Preserve this reserve on refusals, timeouts and unknown consumption.
  v_reserve constant integer := 11000;
  v_budget integer;
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_user is null or p_task is null or coalesce(p_user_limit, 0) < 1 then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_pilot_budget', 0));
  perform pg_advisory_xact_lock(hashtextextended('assist_quota:' || p_user::text, 0));
  v_now := clock_timestamp();
  v_budget := private.ai_pilot_budget();
  if not coalesce(private.ai_pilot_enabled(p_user, p_feature), false) then
    return null;
  end if;

  if (select count(*) from public.assist_usage_events where user_id = p_user
        and used_at > v_now - interval '1 hour') >= p_user_limit
    or (select count(*) from private.ai_pilot_calls where account_id = p_user
        and feature = p_feature and started_at > v_now - interval '1 hour') >= 4
    or (select count(*) from private.ai_pilot_calls where feature = p_feature
        and started_at > v_now - interval '1 day') >= 100
    or (select coalesce(sum(greatest(reserved_usd_micros, coalesce(cost_usd_micros, 0))), 0)
        from private.ai_pilot_calls where started_at > v_now - interval '1 day') + v_reserve > v_budget
  then
    return null;
  end if;

  insert into public.assist_usage_events(user_id, used_at) values (p_user, v_now);
  insert into private.ai_pilot_calls(account_id, task_id, feature, started_at, reserved_usd_micros, model, config_version)
  values (p_user, p_task, p_feature, v_now, v_reserve, p_model, p_config_version)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.finish_ai_pilot_call(
  p_id uuid, p_outcome text, p_latency integer, p_input integer, p_output integer, p_cost integer
)
returns void
language sql security definer
set search_path = ''
as $$
  update private.ai_pilot_calls
  set outcome = p_outcome, latency_ms = p_latency, input_tokens = p_input,
      output_tokens = p_output, cost_usd_micros = p_cost
  where private.is_service_role() and id = p_id and outcome is null;
$$;

create function public.record_ai_pilot_event(p_id uuid, p_event text)
returns void
language sql security definer
set search_path = ''
as $$
  update private.ai_pilot_calls
  set shown = true,
      applied = applied or p_event in ('applied', 'edited'),
      edited = edited or p_event = 'edited',
      rejected = rejected or p_event = 'rejected'
  where account_id = auth.uid() and id = p_id and outcome = 'ok'
    and started_at > now() - interval '1 day'
    and p_event in ('shown', 'applied', 'edited', 'rejected');
$$;

revoke all on function private.ai_pilot_budget(), private.ai_pilot_enabled(uuid, text) from public, anon, authenticated;
revoke all on function public.ai_pilot_available(text), public.record_ai_pilot_event(uuid, text),
  public.begin_ai_pilot_call(uuid, text, uuid, integer, text, text),
  public.finish_ai_pilot_call(uuid, text, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.ai_pilot_available(text), public.record_ai_pilot_event(uuid, text) to authenticated;
grant execute on function public.begin_ai_pilot_call(uuid, text, uuid, integer, text, text),
  public.finish_ai_pilot_call(uuid, text, integer, integer, integer, integer) to service_role;

create or replace function public.run_retention_purge()
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_consent_proofs bigint;
  v_access_events bigint;
begin
  select count(*) into v_consent_proofs from public.consent_proofs where retain_until <= now();
  select count(*) into v_access_events from public.access_events where occurred_at < now() - interval '6 months';
  perform private.purge_expired_consent_proofs();
  perform private.purge_access_events();
  delete from public.assist_usage_events where used_at < now() - interval '1 day';
  delete from private.ai_pilot_calls where started_at < now() - interval '1 day';
  delete from private.ai_pilot_accounts where expires_at <= now();
  return jsonb_build_object('consent_proofs_removed', v_consent_proofs, 'access_events_removed', v_access_events);
end;
$$;
