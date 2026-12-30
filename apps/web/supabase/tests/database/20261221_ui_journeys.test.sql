-- The switches of what the site shows: surface_* and the minimum native build. ui_journeys, which chose between the
-- screens from before DD237 and the simple ones, left with them (DD250). The switches are public, so the app reads them
-- without a session.
begin;
select plan(9);

select is((select count(*)::int from public.platform_settings where key = 'ui_journeys'), 0,
          'no switch chooses between two versions of a screen');
select is((select data - 'via' from public.audit_log
            where action = 'setting.changed' and entity_id = 'ui_journeys' and data ->> 'decision' = 'DD250'),
          '{"from": {"cliente": "on", "trabalho": "on", "corrida": "on", "motorista": "on"}, "to": null, "decision": "DD250"}'::jsonb,
          'its end is in the audit log, with what it said');
select is((select count(*)::int from pg_constraint where conname = 'ui_journeys_modes'), 0,
          'and so is the end of the check of its modes');
select is((select count(*)::int from public.platform_settings
            where key in ('surface_staffing', 'surface_ride_extras', 'surface_ensaio', 'surface_prototypes')
              and value = 'false'::jsonb), 4,
          'the extras are out of the menu');
select is((select value from public.platform_settings where key = 'min_client_build'), '0'::jsonb,
          'no native build is blocked');
select is((select count(*)::int from public.audit_log
            where action = 'setting.changed' and entity = 'platform_setting' and data ->> 'decision' = 'DD237'), 5,
          'the change of each switch by DD237 is still in the audit log');

select tests.authenticate_anon();
select is((select count(*)::int from public.platform_settings
            where key in ('surface_staffing', 'surface_ride_extras', 'surface_ensaio', 'surface_prototypes',
                          'min_client_build')), 5,
          'a visitor reads the five switches');
select tests.clear_authentication();

select tests.setup_fixture();
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_set_setting('surface_ride_extras', 'true')$$,
                'an administrator puts a part back in the menu');
select is((select value from public.platform_settings where key = 'surface_ride_extras'), 'true'::jsonb,
          'and the choice is what the site reads');
select tests.clear_authentication();

select * from finish();
rollback;
