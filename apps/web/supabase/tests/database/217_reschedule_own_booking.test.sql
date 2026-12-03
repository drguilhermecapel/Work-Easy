begin;
select plan(24);
select tests.setup_fixture();

create temp table scenario (key text primary key, id uuid, period tstzrange);
grant select, insert on scenario to authenticated;
insert into scenario values
  ('old', null, tests.sp_period(tests.at(9, 0, '09:00'))),
  ('new', null, tests.sp_period(tests.at(9, 1, '09:00'))),
  ('occupied', null, tests.sp_period(tests.at(9, 2, '09:00'))),
  ('off', null, tests.sp_period(tests.at(9, 3, '09:00')));
select tests.authenticate_as('provider_a');
with inserted as (
  insert into public.provider_clients (provider_id, name) values (auth.uid(), 'Cliente do ensaio') returning id
)
insert into scenario select 'crm', id, null from inserted;
insert into scenario
select 'booking', public.create_own_booking((select id from scenario where key = 'crm'), 't-reparo',
  (select period from scenario where key = 'old'), 12000, 'Escopo combinado'), null;
select tests.clear_authentication();

insert into scenario
select 'other', tests.make_booking('provider_a', 'client_a', 't-reparo', period), null
from scenario where key = 'occupied';
insert into public.time_off (provider_id, period)
select tests.uid('provider_a'), period from scenario where key = 'off';

create function pg_temp.reschedule(p_from text, p_to text, p_confirmed boolean default true)
returns uuid language sql as $$
  select public.reschedule_own_booking((select id from scenario where key = 'booking'),
    (select period from scenario where key = p_from), (select period from scenario where key = p_to), p_confirmed);
$$;

select ok(not has_function_privilege('anon', 'public.reschedule_own_booking(uuid,tstzrange,tstzrange,boolean)', 'execute'),
          'anonymous calls cannot execute the public operation');
select ok(not has_function_privilege('service_role', 'public.reschedule_own_booking(uuid,tstzrange,tstzrange,boolean)', 'execute'),
          'the operation uses a signed-in provider session');
select tests.authenticate_as('provider_c');
select throws_ok($$select pg_temp.reschedule('old', 'new')$$,
  'P0001', 'not_allowed', 'another provider cannot reschedule the booking');
select tests.authenticate_as('provider_a');
select throws_ok($$select pg_temp.reschedule('old', 'new', false)$$,
  'P0001', 'not_allowed', 'the provider must confirm the client agreed');
select throws_ok($$select public.reschedule_own_booking((select id from scenario where key = 'booking'),
  (select period from scenario where key = 'old'), 'empty'::tstzrange, true)$$,
  'P0001', 'invalid_input', 'an empty range is rejected');
select throws_ok($$select pg_temp.reschedule('off', 'new')$$,
  'P0001', 'booking_period_changed', 'a stale previous period cannot overwrite the booking');
select throws_ok($$select pg_temp.reschedule('old', 'occupied')$$,
  'P0001', 'slot_unavailable', 'an overlapping booking is refused');
select throws_ok($$select pg_temp.reschedule('old', 'off')$$,
  'P0001', 'slot_unavailable', 'a period of time off is refused');

select tests.clear_authentication();
select is((select period from public.bookings where id = (select id from scenario where key = 'booking')),
          (select period from scenario where key = 'old'), 'all refused attempts preserve the initial period');
select is((select count(*) from public.notifications n where n.params ->> 'booking_id' = (select id::text from scenario where key = 'booking')
  and n.status = 'queued'), 2::bigint, 'a conflict rolls back even the attempted reminder changes');

insert into scenario
select 'payment', tests.make_payment(id, 'pending', 12000), null from scenario where key = 'booking';
select tests.authenticate_as('provider_a');
select throws_ok($$select pg_temp.reschedule('old', 'new')$$,
  'P0001', 'booking_reschedule_linked', 'a linked charge keeps its original schedule');
select tests.clear_authentication();
delete from public.payments where id = (select id from scenario where key = 'payment');

with inserted as (
  insert into private.ride_quotes(
    environment, actor_id, request_key, booking_id, passenger_id, request_legs, legs, required_users, tariff_id, expires_at, status, total_cents
  )
  select 'simulation', tests.uid('provider_a'), gen_random_uuid(), s.id, tests.uid('provider_a'),
         '[]', '[]', array[tests.uid('provider_a')], (select id from private.ride_tariffs where environment = 'simulation' order by valid_from limit 1),
         now() + interval '1 hour', 'requested', 1000
  from scenario s where key = 'booking' returning id
)
insert into scenario select 'ride', id, null from inserted;
select tests.authenticate_as('provider_a');
select throws_ok($$select pg_temp.reschedule('old', 'new')$$,
  'P0001', 'booking_reschedule_linked', 'a linked transport quote must be reconciled separately');
select tests.clear_authentication();
delete from private.ride_quotes where id = (select id from scenario where key = 'ride');

update public.notifications set status = 'sending'
where template = 'atendimento_confirmado' and params ->> 'booking_id' = (select id::text from scenario where key = 'booking');
select tests.authenticate_as('provider_a');
select throws_ok($$select pg_temp.reschedule('old', 'new')$$,
  'P0001', 'booking_reschedule_busy', 'a notice being dispatched is not silently replaced');
select tests.clear_authentication();
update public.notifications set status = 'sent', sent_at = now()
where template = 'atendimento_confirmado' and params ->> 'booking_id' = (select id::text from scenario where key = 'booking');

select private.notify(tests.uid('provider_a'), 'lembrete_atendimento',
  jsonb_build_object('booking_id', b.id, 'starts_at', lower(b.period), 'reminder_hours', 2), lower(b.period) - interval '2 hours')
from public.bookings b where b.id = (select id from scenario where key = 'booking');
update public.notifications set status = 'sent', sent_at = now()
where template = 'lembrete_atendimento' and params ->> 'reminder_hours' = '2'
  and params ->> 'booking_id' = (select id::text from scenario where key = 'booking');

select tests.authenticate_as('provider_a');
select is(pg_temp.reschedule('old', 'new'), (select id from scenario where key = 'booking'),
          'an authorized confirmation updates the existing booking');
select is((select period from public.bookings where id = (select id from scenario where key = 'booking')),
          (select period from scenario where key = 'new'), 'the new period is visible on the provider calendar');
select is((select price_cents::text || '/' || status::text || '/' || notes from public.bookings
           where id = (select id from scenario where key = 'booking')),
          '12000/accepted/Escopo combinado', 'price, status and scope stay associated with the same booking');
select is(pg_temp.reschedule('old', 'new'), (select id from scenario where key = 'booking'),
          'retrying the same confirmed move returns the same booking');
select tests.clear_authentication();
select is((select count(*) from public.audit_log where action = 'booking.rescheduled' and entity_id = (select id::text from scenario where key = 'booking')),
          1::bigint, 'the confirmed change is audited once');
select is((select count(*) from public.notifications n where n.params ->> 'booking_id' = (select id::text from scenario where key = 'booking')
  and n.status = 'skipped' and n.error = 'booking rescheduled'), 1::bigint, 'the old queued reminder is skipped');
select is((select count(*) from public.notifications n where n.params ->> 'booking_id' = (select id::text from scenario where key = 'booking')
  and n.status = 'sent'), 2::bigint, 'already delivered messages remain in the history');
select is((select count(*) from public.notifications n where n.params ->> 'booking_id' = (select id::text from scenario where key = 'booking')
  and n.status = 'queued' and (n.params ->> 'starts_at')::timestamptz = (select lower(period) from scenario where key = 'new')),
          2::bigint, 'the new confirmation and 24-hour reminder have the new time');
select is(private.enqueue_booking_reminders((select lower(period) - interval '2 hours' from scenario where key = 'new')),
          1, 'a delivered reminder for the old schedule does not block the new 2-hour reminder');
select is(private.enqueue_booking_reminders((select lower(period) - interval '2 hours' from scenario where key = 'new')),
          0, 'the sweep does not duplicate the new reminder');
select is((select count(*) from public.payments where booking_id = (select id from scenario where key = 'booking')),
          0::bigint, 'moving the booking creates no charge');

select * from finish();
rollback;
