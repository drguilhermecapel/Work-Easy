-- Compare one approved pilot across a month boundary without mixing other windows or environments.
begin;
select plan(5);
select tests.setup_fixture();

insert into private.ride_pilot(period, approved_ref, budget_cents, frozen)
values
  (tstzrange(tests.sp('2030-01-20 09:00'), tests.sp('2030-02-17 09:00')), 'test-window-a', 5000, true),
  (tstzrange(tests.sp('2030-02-17 09:00'), tests.sp('2030-03-17 09:00')), 'test-window-b', 5000, false);

insert into private.ride_pilot_entries(id, environment, market, stratum, arm, entered_at,
  recorded_by, closed_at, completed, margin_cents, support_minutes)
select gen_random_uuid(), environment, 'public', 'Corredor de ensaio', 'public', tests.sp(entered_at),
  tests.uid('admin'), case when completed is not null then tests.sp(entered_at) + interval '1 hour' end,
  completed, margin_cents, minutes
from (values
  ('live',       '2030-01-19 12:00', true,   100,  1),
  ('live',       '2030-01-31 12:00', true,   300,  4),
  ('live',       '2030-02-01 12:00', false, -500, 10),
  ('live',       '2030-02-17 09:00', null,  null, null),
  ('simulation', '2030-01-31 12:00', true,   999, 99)
) as entries(environment, entered_at, completed, margin_cents, minutes);

select tests.authenticate_as('admin');
select is(public.ride_pilot_report()->'windows', '[]'::jsonb,
  'simulação mantém apenas as linhas mensais');
select is((public.ride_pilot_report()->'rows'->0->>'cents_per_eligible')::numeric, 999::numeric,
  'a visão mensal de simulação conserva suas próprias observações');
select tests.clear_authentication();

update private.ride_deployment set environment = 'live';
select tests.authenticate_as('admin');
select results_eq(
  $$select (win->>'starts_at')::timestamptz, (win->>'ends_at')::timestamptz
    from jsonb_array_elements(public.ride_pilot_report()->'windows') win$$,
  $$values
    (tests.sp('2030-02-17 09:00'), tests.sp('2030-03-17 09:00')),
    (tests.sp('2030-01-20 09:00'), tests.sp('2030-02-17 09:00'))$$,
  'mostra as duas janelas em ordem, inclusive a congelada');
select results_eq(
  $$select (r->>'eligible')::int, (r->>'closed')::int, (r->>'completed')::int,
           (r->>'cents_per_eligible')::numeric, (r->>'minutes_per_eligible')::numeric
    from jsonb_array_elements(public.ride_pilot_report()->'windows') win
    cross join lateral jsonb_array_elements(win->'rows') r order by (win->>'starts_at')::timestamptz$$,
  $$values (2, 2, 1, -100::numeric, 7::numeric), (1, 0, 0, null::numeric, null::numeric)$$,
  'mede o grupo inteiro em dois meses, mantém o cancelamento e adia o resultado do grupo aberto');
select results_eq(
  $$select (r->>'month')::date, (r->>'eligible')::int
    from jsonb_array_elements(public.ride_pilot_report()->'rows') r$$,
  $$values (date '2030-02-01', 2), (date '2030-01-01', 2)$$,
  'o histórico mensal conserva inclusive a observação antiga sem janela');

select * from finish();
rollback;
