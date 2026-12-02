-- Preserve monthly report rows and add the groups for each approved live window.
create or replace function public.ride_pilot_report()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  report jsonb;
  env text := private.ride_env();
begin
  perform private.require_admin();
  with observations as (
    select date_trunc('month', e.entered_at at time zone 'America/Sao_Paulo')::date as month,
      p.period, e.market, e.stratum, e.arm, e.closed_at, e.completed, e.margin_cents, e.support_minutes
    from private.ride_pilot_entries e
    left join private.ride_pilot p on e.environment = 'live' and p.period @> e.entered_at
    where e.environment = env
  ), metrics as (
    select month, period, market, stratum, arm,
      count(*) as eligible, count(closed_at) as closed, count(*) filter (where completed) as completed,
      case when count(*) = count(closed_at) then round(sum(margin_cents)::numeric / count(*), 2) end as cents_per_eligible,
      case when count(*) = count(closed_at) then round(sum(support_minutes)::numeric / count(*), 2) end as minutes_per_eligible
    from observations
    group by grouping sets ((month, market, stratum, arm), (period, market, stratum, arm))
    having grouping(period) = 1 or period is not null
  ), windows as (
    select lower(m.period) as starts_at, upper(m.period) as ends_at,
      jsonb_agg(to_jsonb(m) - 'month' - 'period' order by m.market, m.stratum, m.arm) as rows
    from metrics m
    where m.period is not null
    group by m.period
  )
  select jsonb_build_object(
    'environment', env,
    'rows', (select coalesce(jsonb_agg(to_jsonb(m) - 'period' order by m.month desc, m.market, m.stratum, m.arm), '[]')
             from metrics m where m.period is null),
    'windows', (select coalesce(jsonb_agg(to_jsonb(w) order by w.starts_at desc, w.ends_at desc), '[]') from windows w)
  ) into report;
  return report;
end;
$$;
