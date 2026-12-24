-- Plan FD-03: one interface switch per journey (ui_journeys), surface_* switches and the minimum
-- native build. They start with today's behaviour (every journey off, every surface shown) and are
-- public, so the app reads them without a session. Writes stay admin-only (02_catalog, 20261109400001).
begin;
select plan(4);

select is((select value from public.platform_settings where key = 'ui_journeys'),
          '{"cliente": "off", "trabalho": "off", "corrida": "off", "motorista": "off"}'::jsonb,
          'every journey starts on the old screen');
select is((select count(*)::int from public.platform_settings
            where key in ('surface_staffing', 'surface_ride_extras', 'surface_ensaio', 'surface_prototypes')
              and value = 'true'::jsonb), 4,
          'every surface starts shown, as today');
select is((select value from public.platform_settings where key = 'min_client_build'), '0'::jsonb,
          'no native build is blocked');

select tests.authenticate_anon();
select is((select count(*)::int from public.platform_settings
            where key in ('ui_journeys', 'surface_staffing', 'surface_ride_extras', 'surface_ensaio',
                          'surface_prototypes', 'min_client_build')), 6,
          'a visitor reads the six switches');
select tests.clear_authentication();

select * from finish();
rollback;
