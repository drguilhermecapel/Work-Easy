-- FD-01 (docs/operacao/plano/FD-01.md): where people stop in each journey, without knowing who they are.
--   * private.journey_events: one row per step start or finish. No user id, no content, no IP: only the journey, the
--     step, a random attempt id made by the device for this visit, whether the person had an account, which screen
--     (old or new) and which surface (web, pwa, android, ios). Rows older than 400 days are deleted by pg_cron.
--   * public.track_journey_step: callable by visitors and accounts. Closed list of journeys and steps; one row per
--     (attempt, journey, step, phase); a global cap per hour, and what the cap drops is counted, not lost silently.
--   * public.admin_journey_funnel: admins only. Per journey and step: starts, finishes, abandons (a start with no finish
--     in 30 minutes) and the median time between start and finish.
--   * journey_tracking_enabled (public switch, starts off). The app sends nothing while it is off.
-- Also enforces at rest the types of the FD-03 switches, like service_recurring_flag_boolean does.

-- ---------------------------------------------------------------------------
-- Switches
-- ---------------------------------------------------------------------------

insert into public.platform_settings (key, value) values ('journey_tracking_enabled', 'false'::jsonb)
on conflict (key) do nothing;

alter table public.platform_settings add constraint journey_tracking_flag_boolean
  check (key <> 'journey_tracking_enabled' or jsonb_typeof(value) = 'boolean');
alter table public.platform_settings add constraint surface_flags_boolean
  check (key not in ('surface_staffing', 'surface_ride_extras', 'surface_ensaio', 'surface_prototypes')
         or jsonb_typeof(value) = 'boolean');
alter table public.platform_settings add constraint min_client_build_number
  check (key <> 'min_client_build' or (jsonb_typeof(value) = 'number' and (value #>> '{}')::numeric >= 0));
-- Each journey is off, opt_in or on; unknown journeys are refused so a typo cannot pass for a switch
alter table public.platform_settings add constraint ui_journeys_modes
  check (key <> 'ui_journeys' or (
    jsonb_typeof(value) = 'object'
    and value - array['cliente', 'trabalho', 'corrida', 'motorista'] = '{}'::jsonb
    and coalesce(value ->> 'cliente', 'off') in ('off', 'opt_in', 'on')
    and coalesce(value ->> 'trabalho', 'off') in ('off', 'opt_in', 'on')
    and coalesce(value ->> 'corrida', 'off') in ('off', 'opt_in', 'on')
    and coalesce(value ->> 'motorista', 'off') in ('off', 'opt_in', 'on')));

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------

-- The steps each journey measures today. `jornada` is the whole journey: it starts when the screen opens and is done
-- when the journey ends well, so its abandons are the journey's. The other steps start when the person sends and are
-- done when the answer is good. A new step comes in a new migration.
create function private.journey_step_allowed(p_journey text, p_step text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_journey, p_step) in (
    ('pedido', 'jornada'), ('pedido', 'enviado'),
    ('corrida', 'jornada'), ('corrida', 'preco'), ('corrida', 'pedida'),
    ('entrar', 'jornada'), ('entrar', 'codigo_enviado'), ('entrar', 'entrou'),
    ('cadastro', 'jornada'), ('cadastro', 'enviado'),
    ('resposta', 'jornada'), ('resposta', 'proposta_enviada')
  );
$$;
revoke all on function private.journey_step_allowed(text, text) from public, anon, authenticated, service_role;

create table private.journey_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  day date generated always as (private.product_event_day(occurred_at)) stored,
  journey text not null,
  step text not null,
  phase text not null check (phase in ('start', 'done')),
  attempt_id uuid not null,
  has_account boolean not null,
  ui_version text not null check (ui_version in ('atual', 'nova')),
  surface text not null check (surface in ('web', 'pwa', 'android', 'ios')),
  constraint journey_events_step_allowed check (private.journey_step_allowed(journey, step)),
  constraint journey_events_once unique (attempt_id, journey, step, phase)
);
create index journey_events_day_idx on private.journey_events (day, journey, step);
create index journey_events_occurred_idx on private.journey_events (occurred_at desc);
alter table private.journey_events enable row level security;
revoke all on private.journey_events from public, anon, authenticated, service_role;

-- What the hourly cap dropped, per hour, so a full hour is visible instead of silent.
create table private.journey_events_dropped (
  hour timestamptz primary key,
  dropped int not null default 0
);
alter table private.journey_events_dropped enable row level security;
revoke all on private.journey_events_dropped from public, anon, authenticated, service_role;

create function public.track_journey_step(
  p_journey text,
  p_step text,
  p_phase text,
  p_attempt uuid,
  p_has_account boolean,
  p_ui_version text,
  p_surface text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Off: nothing is stored (the app does not call while off; this covers an old app or a direct call)
  if coalesce((select value = 'true'::jsonb from public.platform_settings where key = 'journey_tracking_enabled'), false) is false then
    return;
  end if;
  -- A value outside the lists is refused, so the caller learns about a typo in tests
  if p_attempt is null or p_has_account is null
     or p_phase not in ('start', 'done')
     or p_ui_version not in ('atual', 'nova')
     or p_surface not in ('web', 'pwa', 'android', 'ios')
     or not private.journey_step_allowed(p_journey, p_step) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  -- Global cap: past 5000 events in the last hour the rest are dropped and counted
  if (select count(*) from private.journey_events where occurred_at > now() - interval '1 hour') >= 5000 then
    insert into private.journey_events_dropped (hour, dropped) values (date_trunc('hour', now()), 1)
    on conflict (hour) do update set dropped = private.journey_events_dropped.dropped + 1;
    return;
  end if;
  insert into private.journey_events (journey, step, phase, attempt_id, has_account, ui_version, surface)
  values (p_journey, p_step, p_phase, p_attempt, p_has_account, p_ui_version, p_surface)
  on conflict on constraint journey_events_once do nothing;
end;
$$;
revoke all on function public.track_journey_step(text, text, text, uuid, boolean, text, text) from public, anon, authenticated, service_role;
grant execute on function public.track_journey_step(text, text, text, uuid, boolean, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin reading
-- ---------------------------------------------------------------------------

create function public.admin_journey_funnel(p_from date, p_to date)
returns table (
  journey text,
  step text,
  starts bigint,
  finishes bigint,
  abandons bigint,
  median_seconds numeric,
  dropped bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return query
    with starts as (
      select e.journey, e.step, e.attempt_id, e.occurred_at
        from private.journey_events e
       where e.phase = 'start' and e.day between p_from and p_to
    ),
    finishes as (
      select e.journey, e.step, e.attempt_id, e.occurred_at
        from private.journey_events e
       where e.phase = 'done' and e.day between p_from and p_to
    ),
    -- A finish whose start was not recorded (sent before the switch, or dropped by the cap) still counts as a finish
    pairs as (
      select coalesce(s.journey, f.journey) as journey, coalesce(s.step, f.step) as step,
             s.occurred_at as started, f.occurred_at as finished
        from starts s
        full join finishes f on f.attempt_id = s.attempt_id and f.journey = s.journey and f.step = s.step
    )
    select p.journey, p.step,
           count(p.started)::bigint,
           count(p.finished)::bigint,
           count(*) filter (where p.finished is null and p.started < now() - interval '30 minutes')::bigint,
           round((percentile_cont(0.5) within group (order by extract(epoch from p.finished - p.started))
                  filter (where p.started is not null and p.finished is not null))::numeric, 1),
           (select coalesce(sum(x.dropped), 0)::bigint from private.journey_events_dropped x
             where private.product_event_day(x.hour) between p_from and p_to)
      from pairs p
     group by p.journey, p.step
     order by p.journey, p.step;
end;
$$;
revoke all on function public.admin_journey_funnel(date, date) from public, anon, service_role;
grant execute on function public.admin_journey_funnel(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Retention. Without the `workeasy-` prefix, like product-events-retention: the scheduler test lists those jobs exactly.
-- ---------------------------------------------------------------------------

create function private.purge_journey_events()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.journey_events where occurred_at < now() - interval '90 days';
  delete from private.journey_events_dropped where hour < now() - interval '90 days';
$$;
revoke all on function private.purge_journey_events() from public, anon, authenticated, service_role;

select cron.schedule('journey-events-retention', '27 3 * * *', 'select private.purge_journey_events()');
