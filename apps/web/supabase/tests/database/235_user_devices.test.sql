-- Plan FD-10: the devices that receive notices. Who registers and turns off, the limit of 5, that the API never reads
-- the address, and the device channel first in private.notify.
begin;
select no_plan();
select tests.setup_fixture();

create function pg_temp.address(p_name text) returns text language sql as $$
  select 'https://fcm.googleapis.com/fcm/send/' || p_name || '-0123456789';
$$;
create function pg_temp.keys() returns jsonb language sql as $$
  select jsonb_build_object('p256dh', 'B' || repeat('A', 86), 'auth', repeat('A', 22));
$$;
grant execute on function pg_temp.address(text), pg_temp.keys() to public;

-- ---------------------------------------------------------------- switch and grants
select is((select value from public.platform_settings where key = 'device_push_enabled'), 'false'::jsonb, 'the switch starts off');
select ok((select bool_and(not internal) from public.platform_settings where key in ('device_push_enabled', 'web_push_public_key')),
          'the app reads the switch and the public key');
select throws_ok($$update public.platform_settings set value = '"sim"' where key = 'device_push_enabled'$$, '23514', null, 'the switch is a boolean');
select throws_ok($$update public.platform_settings set value = '"abc"' where key = 'web_push_public_key'$$, '23514', null,
                 'the public key has the shape of a P-256 point');
select ok(not has_table_privilege('authenticated', 'private.user_devices', 'select')
          and not has_table_privilege('service_role', 'private.user_devices', 'select'), 'nobody reads the table through the API');
select ok(not has_function_privilege('anon', 'public.register_device(text,text,jsonb,boolean)', 'execute')
          and has_function_privilege('authenticated', 'public.register_device(text,text,jsonb,boolean)', 'execute'),
          'only a signed-in person registers a device');
select ok(not has_function_privilege('authenticated', 'public.notification_devices(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'public.forget_device(uuid,text)', 'execute')
          and has_function_privilege('service_role', 'public.notification_devices(uuid)', 'execute')
          and has_function_privilege('service_role', 'public.forget_device(uuid,text)', 'execute'),
          'only the dispatcher reads the addresses');

select tests.authenticate_as('client_a');
select throws_ok($$select public.register_device('web', pg_temp.address('a'), pg_temp.keys())$$, 'P0001', 'not_allowed',
                 'switch off: no device registers');
select is(public.register_device('web', pg_temp.address('a'), null, false), false, 'switch off: turning off still answers');
reset role;
update public.platform_settings set value = 'true' where key = 'device_push_enabled';

-- ---------------------------------------------------------------- register
select tests.authenticate_as('client_a');
select is(public.register_device('web', pg_temp.address('a'), pg_temp.keys()), true, 'a browser registers');
select throws_ok($$select public.register_device('web', 'https://evil.example/fcm/send/0123456789', pg_temp.keys())$$, '23514', 'invalid_input',
                 'an address outside the push services is refused');
select throws_ok($$select public.register_device('web', 'https://fcm.googleapis.com@evil.example/0123456789', pg_temp.keys())$$, '23514', 'invalid_input',
                 'a host hidden behind a user name is refused');
select throws_ok($$select public.register_device('web', pg_temp.address('b'), '{"p256dh":"x","auth":"y"}')$$, '23514', 'invalid_input',
                 'keys of another shape are refused');
select throws_ok($$select public.register_device('web', pg_temp.address('b'))$$, '23514', 'invalid_input', 'a browser without keys is refused');
select throws_ok($$select public.register_device('ios', 'not-a-token-of-apple-at-all')$$, '23514', 'invalid_input', 'a token of another shape is refused');
select throws_ok($$select public.register_device('fax', repeat('a', 64))$$, '23514', 'invalid_input', 'another transport is refused');
select is(public.register_device('android', repeat('t', 40)), true, 'an app registers with its token only');
select is((select jsonb_array_length(devices) from public.my_devices_export), 2, 'the copy of the data counts the devices');
select ok((select devices::text !~ 'fcm|ttttt|p256dh' from public.my_devices_export), 'the copy carries no address and no key');
reset role;
select is((select count(*)::int from private.user_devices where user_id = tests.uid('client_a')), 2, 'both devices are of the person');

select tests.authenticate_as('client_b');
select is((select devices from public.my_devices_export), '[]'::jsonb, 'another person sees none of them');
select is(public.register_device('web', pg_temp.address('a'), null, false), false, 'turning off the address of another person answers the same');
reset role;
select ok(exists (select 1 from private.user_devices where token = pg_temp.address('a') and user_id = tests.uid('client_a')),
          'and does not turn it off');

-- The browser of a shared computer has one address: the last person who turned it on owns it
select tests.authenticate_as('client_b');
select is(public.register_device('web', pg_temp.address('a'), pg_temp.keys()), true, 'the next person of the same browser turns it on');
reset role;
select is((select array_agg(user_id) from private.user_devices where token = pg_temp.address('a')), array[tests.uid('client_b')],
          'the notices of the previous person stop on that device');

-- ---------------------------------------------------------------- limit, age, refusal of the push service
select tests.authenticate_as('client_b');
select public.register_device('web', pg_temp.address('n' || n), pg_temp.keys()) from generate_series(1, 4) n;
reset role;
update private.user_devices set last_seen_at = now() - interval '3 days' where token = pg_temp.address('n2');
select tests.authenticate_as('client_b');
select is(public.register_device('web', pg_temp.address('n5'), pg_temp.keys()), true, 'a sixth device registers');
reset role;
select is((select count(*)::int from private.user_devices where user_id = tests.uid('client_b')), 5, 'five devices stay');
select ok(not exists (select 1 from private.user_devices where token = pg_temp.address('n2')), 'the one not seen for longest left');

update private.user_devices set last_seen_at = now() - interval '61 days' where token = pg_temp.address('n1');
select ok(not exists (select 1 from public.notification_devices(tests.uid('client_b')) d where d.token = pg_temp.address('n1')),
          'a device not seen for 60 days gets nothing');
select private.purge_user_devices();
select is((select count(*)::int from private.user_devices where user_id = tests.uid('client_b')), 4, 'and the daily job deletes it');

select public.forget_device(id, 'another-token') from private.user_devices where token = pg_temp.address('n3');
select ok(exists (select 1 from private.user_devices where token = pg_temp.address('n3')), 'an answer about an older address deletes nothing');
select public.forget_device(id, token) from private.user_devices where token = pg_temp.address('n3');
select ok(not exists (select 1 from private.user_devices where token = pg_temp.address('n3')), 'an address the push service refused leaves');

-- ---------------------------------------------------------------- the device first
delete from public.notifications;
delete from private.notification_daily_counts;
select private.notify(tests.uid('client_a'), 'pedido_expirado', jsonb_build_object('request_id', md5('s235')::uuid));
select is((select channel::text || ' > ' || next_channels::text || ' ' || route from public.notifications where user_id = tests.uid('client_a')),
          'push > {whatsapp,email} /pedidos/' || md5('s235')::uuid, 'with a device: the device first, then the confirmed contacts, with the direct link');
select ok(exists (select 1 from private.notification_daily_counts
                   where recipient_key = encode(sha256(convert_to('push:' || tests.uid('client_a')::text, 'UTF8')), 'hex')),
          'the daily count names the person, not a phone');
select private.notify(tests.uid('provider_c'), 'pedido_expirado', '{}');
select is((select next_channels::text || coalesce(route, '-') from public.notifications where user_id = tests.uid('provider_c')), '{}-',
          'without a device: as before');
update public.platform_settings set value = 'false' where key = 'device_push_enabled';
delete from public.notifications;
select private.notify(tests.uid('client_a'), 'pedido_expirado', '{}');
select ok((select channel <> 'push' from public.notifications where user_id = tests.uid('client_a')), 'switch off: no notice starts on a device');
select is((select count(*)::int from public.notification_devices(tests.uid('client_a'))), 0, 'switch off: the dispatcher gets no address');
update public.platform_settings set value = 'true' where key = 'device_push_enabled';

-- ---------------------------------------------------------------- leaving
select tests.authenticate_as('client_b');
select is(public.register_device('web', pg_temp.address('n4'), null, false), false, 'the person turns one device off');
reset role;
select ok(not exists (select 1 from private.user_devices where token = pg_temp.address('n4')), 'and its address is deleted');
update public.profiles set deleted_at = now() where id = tests.uid('client_a');
select is((select count(*)::int from private.user_devices where user_id = tests.uid('client_a')), 0, 'deleting the account deletes the devices');
select tests.authenticate_as('client_a');
select throws_ok($$select public.register_device('android', repeat('t', 40))$$, 'P0001', 'not_allowed', 'a deleted account registers nothing');
reset role;

-- ---------------------------------------------------------------- the phone of a driver (public.ride_device, fixed here)
create or replace function public.ride_push_ready() returns boolean language sql as 'select true';
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_device('android', 'short', true)$$, 'P0001', 'invalid_token', 'a short token is refused');
select throws_ok($$select public.ride_device('ios', repeat('t', 64), true)$$, 'P0001', 'invalid_token', 'a token of Apple is hexadecimal');
select throws_ok($$select public.ride_device('android', repeat('t', 300), true)$$, '23503', null,
                 'a good token passes the check of its shape (it failed on every token) and stops only at who is not a driver');
reset role;

select * from finish();
rollback;
