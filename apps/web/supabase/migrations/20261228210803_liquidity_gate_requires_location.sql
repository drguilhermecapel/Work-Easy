-- DD246: the region-wide scoreboard counts only approved providers who have
-- told us where they are (a base location or a legacy provider_neighborhoods row).
-- Match the location prerequisite of private.provider_serves for the null district.
-- Keep the explicit-district predicates and all other metrics and permissions unchanged.
-- Forward migration: the original DD246 migration has already been applied.
create or replace FUNCTION public.admin_liquidity_gates(p_today date DEFAULT NULL::date, p_occupations text[] DEFAULT NULL::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := coalesce(p_today, private.sp_date(now()));
  v_week date := date_trunc('week', coalesce(p_today, private.sp_date(now())))::date; -- Monday of this week
  v_occupations constant text[] := coalesce(p_occupations, array['diarista', 'passadeira']);
  v_cell jsonb;
  v_districts jsonb;
  v_city jsonb;
  v_country jsonb;
begin
  perform private.require_admin();

  -- ── Cell: one row per occupation and district ──
  select coalesce(jsonb_agg(row order by row ->> 'occupation', row ->> 'district'), '[]') into v_cell from (
    select jsonb_build_object(
      'occupation', o.slug, 'district', d.slug, 'district_name', d.name,
      'approved', (select count(distinct p.id) from public.providers p
                     join public.provider_occupations po on po.provider_id = p.id and po.occupation_slug = o.slug and po.approved
                    where p.status = 'approved'
                      and (case when d.id is null then
                              p.base_neighborhood_id is not null or exists (select from public.provider_neighborhoods pn
                                where pn.provider_id = p.id)
                            else
                              p.base_neighborhood_id = d.id or exists (select from public.provider_neighborhoods pn
                                where pn.provider_id = p.id and pn.neighborhood_id = d.id)
                            end)),
      'requests_14d', (select count(*) from private.gate_requests(v_today) g where g.occupation = o.slug and (d.id is null or g.district = d.id) and g.day > v_today - 14),
      'in_2h_14d', (select count(*) from private.gate_requests(v_today) g where g.occupation = o.slug and (d.id is null or g.district = d.id) and g.day > v_today - 14 and g.in_2h),
      'paid_30d', (select count(*) from private.gate_paid(v_today) g where g.occupation = o.slug and (d.id is null or g.district = d.id) and g.day > v_today - 30),
      'policy', exists (select from public.occupation_policies op where op.occupation_slug = o.slug)) as row
      from unnest(v_occupations) o(slug) cross join private.gate_districts() d) cells;

  -- ── District: the last 2 complete ISO weeks, 8 valid requests and 70% in 2 h each; 5 approved ──
  select coalesce(jsonb_agg(row order by row ->> 'district'), '[]') into v_districts from (
    select jsonb_build_object(
      'district', d.slug, 'district_name', d.name,
      'weeks', (select jsonb_agg(jsonb_build_object('week', w.start,
                  'requests', (select count(*) from private.gate_requests(v_today) g where (d.id is null or g.district = d.id) and g.occupation = any (v_occupations)
                                and g.day >= w.start and g.day < w.start + 7),
                  'in_2h', (select count(*) from private.gate_requests(v_today) g where (d.id is null or g.district = d.id) and g.occupation = any (v_occupations)
                             and g.day >= w.start and g.day < w.start + 7 and g.in_2h)) order by w.start desc)
                  from (select v_week - 7 * k as start from generate_series(1, 2) k) w),
      'approved', (select count(distinct p.id) from public.providers p
                     join public.provider_occupations po on po.provider_id = p.id and po.occupation_slug = any (v_occupations) and po.approved
                    where p.status = 'approved'
                      and (case when d.id is null then
                              p.base_neighborhood_id is not null or exists (select from public.provider_neighborhoods pn
                                where pn.provider_id = p.id)
                            else
                              p.base_neighborhood_id = d.id or exists (select from public.provider_neighborhoods pn
                                where pn.provider_id = p.id and pn.neighborhood_id = d.id)
                            end)),
      'green_weeks_8', (select count(*) from (select v_week - 7 * k as start from generate_series(1, 8) k) w
                         where (select count(*) from private.gate_requests(v_today) g where (d.id is null or g.district = d.id) and g.occupation = any (v_occupations)
                                 and g.day >= w.start and g.day < w.start + 7) >= 8
                           and (select count(*) filter (where g.in_2h) * 10 >= count(*) * 7 from private.gate_requests(v_today) g
                                 where (d.id is null or g.district = d.id) and g.occupation = any (v_occupations) and g.day >= w.start and g.day < w.start + 7))
    ) as row from private.gate_districts() d) ds;

  -- Each district item is green when both weeks pass and 5 approved serve it. The owner's hours are by hand.
  select coalesce(jsonb_agg(x || jsonb_build_object('ok',
           (select bool_and((wk ->> 'requests')::int >= 8 and (wk ->> 'in_2h')::int * 10 >= (wk ->> 'requests')::int * 7)
              from jsonb_array_elements(x -> 'weeks') wk) and (x ->> 'approved')::int >= 5)), '[]')
    into v_districts from jsonb_array_elements(v_districts) x;

  -- ── City and country ──
  v_city := jsonb_build_object(
    'districts_green_8w', (select count(*) from jsonb_array_elements(v_districts) x where (x ->> 'green_weeks_8')::int >= 8),
    'paid_total', (select count(*) from private.gate_paid(v_today)),
    'paid_30d', (select count(*) from private.gate_paid(v_today) g where g.day > v_today - 30),
    -- Repurchase: clients whose second paid service came within 30 days of the first, among clients whose first
    -- paid service is at least 30 days old.
    'repurchase', (select jsonb_build_object('clients', count(*), 'again', count(*) filter (where second <= first + 30))
                     from (select g.client, min(g.day) as first,
                                  (array_agg(g.day order by g.day))[2] as second
                             from private.gate_paid(v_today) g where g.client is not null group by g.client) c
                    where c.first <= v_today - 30),
    'disputed', (select count(*) filter (where g.disputed) from private.gate_paid(v_today) g),
    'commission_on', coalesce((select (s.value #>> '{}')::boolean from public.platform_settings s where s.key = 'commission_enabled'), false));
  v_country := jsonb_build_object('paid_30d', v_city -> 'paid_30d');

  return jsonb_build_object('today', v_today, 'occupations', to_jsonb(v_occupations),
    'cell', v_cell, 'districts', v_districts, 'city', v_city, 'country', v_country);
end $function$;
