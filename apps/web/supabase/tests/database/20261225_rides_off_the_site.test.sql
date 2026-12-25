-- The switch that takes the rides out of the site (DD238): off, public, audited, and the administrator brings them back.
begin;
select plan(5);

select is((select value from public.platform_settings where key = 'surface_rides'), 'false'::jsonb,
          'the site does not mention the rides');
select is((select count(*)::int from public.audit_log
            where action = 'setting.changed' and entity_id = 'surface_rides' and data ->> 'decision' = 'DD238'), 1,
          'the choice is in the audit log, with the decision');

select tests.authenticate_anon();
select is((select value from public.platform_settings where key = 'surface_rides'), 'false'::jsonb,
          'a visitor reads the switch');
select tests.clear_authentication();

select tests.setup_fixture();
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_set_setting('surface_rides', 'true')$$, 'an administrator brings them back');
select is((select value from public.platform_settings where key = 'surface_rides'), 'true'::jsonb,
          'and the choice is what the site reads');
select tests.clear_authentication();

select * from finish();
rollback;
