-- Plan FD-01: journey steps without knowing who the person is. Visitors and accounts record steps from a closed list,
-- only while journey_tracking_enabled is on; the hourly cap drops and counts; only admins read the funnel.
begin;
select plan(17);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');
select tests.setup_fixture();

select is((select value from public.platform_settings where key = 'journey_tracking_enabled'), 'false'::jsonb,
          'measurement starts off');
select hasnt_column('private', 'journey_events', 'user_id', 'the events table has no person column');
select hasnt_column('private', 'journey_events', 'ip', 'the events table has no address column');

-- Off: a call stores nothing
select tests.authenticate_anon();
select lives_ok($$select public.track_journey_step('pedido', 'jornada', 'start', '00000000-0000-0000-0000-0000000000a1', false, 'atual', 'web')$$,
                'a visitor may call while off');
select tests.clear_authentication();
select is((select count(*)::int from private.journey_events), 0, 'nothing is stored while off');

update public.platform_settings set value = 'true'::jsonb where key = 'journey_tracking_enabled';

select tests.authenticate_anon();
select lives_ok($$select public.track_journey_step('pedido', 'jornada', 'start', '00000000-0000-0000-0000-0000000000a1', false, 'atual', 'web')$$,
                'a visitor records the start of a journey');
select lives_ok($$select public.track_journey_step('pedido', 'jornada', 'start', '00000000-0000-0000-0000-0000000000a1', false, 'atual', 'web')$$,
                'the same step sent twice is not an error');
select throws_ok($$select public.track_journey_step('pedido', 'passo_inventado', 'start', '00000000-0000-0000-0000-0000000000a1', false, 'atual', 'web')$$,
                 '22023', 'invalid_input', 'a step outside the list is refused');
select throws_ok($$select public.track_journey_step('pedido', 'jornada', 'start', '00000000-0000-0000-0000-0000000000a1', false, 'atual', 'tv')$$,
                 '22023', 'invalid_input', 'a surface outside the list is refused');
select throws_ok($$select count(*) from private.journey_events$$, '42501', null, 'a visitor cannot read the events');
select tests.clear_authentication();
select is((select count(*)::int from private.journey_events), 1, 'the repeated step is stored once');

-- A journey finished 90 seconds later, another left without finishing two hours ago
insert into private.journey_events (journey, step, phase, attempt_id, has_account, ui_version, surface, occurred_at)
values ('pedido', 'jornada', 'done', '00000000-0000-0000-0000-0000000000a1', true, 'atual', 'web', now() + interval '90 seconds'),
       ('pedido', 'jornada', 'start', '00000000-0000-0000-0000-0000000000a2', false, 'atual', 'web', now() - interval '2 hours');

select tests.authenticate_as('client_a');
select throws_ok($$select * from public.admin_journey_funnel(current_date - 1, current_date + 1)$$,
                 'P0001', 'not_allowed', 'an account that is not admin cannot read the funnel');
select tests.clear_authentication();

select tests.authenticate_as('admin');
select results_eq(
  $$select starts, finishes, abandons, median_seconds from public.admin_journey_funnel(current_date - 1, current_date + 1)
     where journey = 'pedido' and step = 'jornada'$$,
  $$values (2::bigint, 1::bigint, 1::bigint, 90.0::numeric)$$,
  'the funnel counts starts, finishes, abandons after 30 minutes and the median time');
select tests.clear_authentication();

-- Cap: past 5000 events in an hour the call is dropped, counted and still answers without error
insert into private.journey_events (journey, step, phase, attempt_id, has_account, ui_version, surface)
select 'corrida', 'jornada', 'start', gen_random_uuid(), false, 'atual', 'web' from generate_series(1, 5000);
select tests.authenticate_anon();
select lives_ok($$select public.track_journey_step('corrida', 'preco', 'start', gen_random_uuid(), false, 'atual', 'web')$$,
                'past the cap the call still answers');
select tests.clear_authentication();
select is((select sum(dropped)::int from private.journey_events_dropped), 1, 'the dropped event is counted');

-- Retention: events older than 90 days go away
update private.journey_events set occurred_at = now() - interval '91 days' where journey = 'corrida';
select private.purge_journey_events();
select is((select count(*)::int from private.journey_events where journey = 'corrida'), 0, 'events older than 90 days are deleted');

select * from finish();
rollback;
