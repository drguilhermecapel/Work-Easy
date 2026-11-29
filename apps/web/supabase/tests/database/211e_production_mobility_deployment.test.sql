begin;
select no_plan();
select tests.setup_fixture();

select is(private.prepare_ride_live_deployment(),
  '{"environment":"live","changed":true}'::jsonb,
  'a fresh closed deployment can select production explicitly');
select is((select environment from private.ride_deployment where singleton), 'live',
  'the canonical server environment is live');
select is((select count(*)::int from private.ride_network
  where module_enabled or quote_enabled or dispatch_enabled or monetization_enabled), 0,
  'selecting production does not enable quoting, dispatch or payments');
select is(private.prepare_ride_live_deployment(),
  '{"environment":"live","changed":false}'::jsonb,
  'a repeated deployment preserves the existing environment');

select tests.authenticate_as('admin');
select throws_ok($$select private.prepare_ride_live_deployment()$$, '42501', null,
  'an application administrator cannot change the deployment environment');
select tests.authenticate_service();
select throws_ok($$select private.prepare_ride_live_deployment()$$, '42501', null,
  'an Edge Function credential cannot change the deployment environment');
select tests.clear_authentication();

update private.ride_deployment set environment='simulation' where singleton;
update private.ride_network set module_enabled=true where environment='simulation';
select throws_ok($$select private.prepare_ride_live_deployment()$$,
  'P0001', 'ride_network_must_be_closed', 'an active rehearsal is never repurposed as production');
select is((select environment from private.ride_deployment where singleton), 'simulation',
  'a refused transition leaves the original environment intact');
update private.ride_network set module_enabled=false where environment='simulation';
insert into public.ride_drivers(id, environment, vehicle, status)
  values(tests.uid('client_a'), 'simulation', 'sedan', 'pending');
select throws_ok($$select private.prepare_ride_live_deployment()$$,
  'P0001', 'ride_environment_in_use', 'rehearsal driver records are never relabelled as production');
select is((select environment from public.ride_drivers where id=tests.uid('client_a')), 'simulation',
  'a refused transition preserves the rehearsal data');

select * from finish();
rollback;
