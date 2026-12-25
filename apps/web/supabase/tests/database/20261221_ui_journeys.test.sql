-- One interface switch per journey (ui_journeys, plan FD-03), the surface_* switches and the minimum native build.
-- Since DD237 the simple screens are the site: the four journeys are on and the parts that are not for who arrives are
-- out of the menu. The switches are public, so the app reads them without a session, and an administrator can go back.
begin;
select plan(9);

select is((select value from public.platform_settings where key = 'ui_journeys'),
          '{"cliente": "on", "trabalho": "on", "corrida": "on", "motorista": "on"}'::jsonb,
          'every journey shows the simple screen');
select is((select count(*)::int from public.platform_settings
            where key in ('surface_staffing', 'surface_ride_extras', 'surface_ensaio', 'surface_prototypes')
              and value = 'false'::jsonb), 4,
          'the extras are out of the menu');
select is((select value from public.platform_settings where key = 'min_client_build'), '0'::jsonb,
          'no native build is blocked');
select is((select count(*)::int from public.audit_log
            where action = 'setting.changed' and entity = 'platform_setting' and data ->> 'decision' = 'DD237'), 5,
          'the change of each switch is in the audit log, with the decision');
select is((select data -> 'from' from public.audit_log
            where action = 'setting.changed' and entity_id = 'ui_journeys' and data ->> 'decision' = 'DD237'),
          '{"cliente": "off", "trabalho": "off", "corrida": "off", "motorista": "off"}'::jsonb,
          'and it says what was there before');

select tests.authenticate_anon();
select is((select count(*)::int from public.platform_settings
            where key in ('ui_journeys', 'surface_staffing', 'surface_ride_extras', 'surface_ensaio',
                          'surface_prototypes', 'min_client_build')), 6,
          'a visitor reads the six switches');
select tests.clear_authentication();

-- Going back is one change of the administrator, journey by journey
select tests.setup_fixture();
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_set_setting('ui_journeys', '{"cliente":"on","trabalho":"on","corrida":"off","motorista":"opt_in"}')$$,
                'an administrator takes one journey back to the old screen');
select is((select value ->> 'corrida' from public.platform_settings where key = 'ui_journeys'), 'off',
          'and the choice is what the site reads');
select throws_ok($$select public.admin_set_setting('ui_journeys', '{"cliente":"ligado"}')$$, '23514', null,
                 'a mode that does not exist is refused');
select tests.clear_authentication();

select * from finish();
rollback;
