-- Plan SC-08: the address of a booking, asked once after the accept. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();

create temp table addr_ids (name text primary key, id uuid) on commit drop;
grant all on addr_ids to authenticated, anon;
insert into addr_ids values
  ('requested', tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2031-03-03 09:00'), 'requested')),
  ('accepted',  tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2031-03-04 09:00'), 'accepted')),
  ('canceled',  tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2031-03-05 09:00'), 'canceled')),
  ('started',   tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2031-03-06 09:00'), 'in_progress')),
  ('own',       tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2031-03-07 09:00'), 'accepted', 10000, 'own'));

-- Addresses left before the job was canceled or started (written directly: the statuses are already final)
insert into private.booking_addresses (booking_id, street, number)
select id, 'Rua de Teste', case name when 'canceled' then '30' else '40' end from addr_ids where name in ('canceled', 'started');

-- The client writes the address of each of their platform bookings
select tests.authenticate_as('client_a');
select lives_ok($$select public.set_booking_address((select id from addr_ids where name = 'requested'), 'Rua de Teste', '10', null, null)$$,
                'the client writes the address of a requested booking');
select lives_ok($$select public.set_booking_address((select id from addr_ids where name = 'accepted'), '  Rua de Teste  ', ' 20 ', 'Apto 1', 'Perto da praça')$$,
                'the client writes the address of an accepted booking');
select is(public.booking_address((select id from addr_ids where name = 'accepted')) ->> 'street', 'Rua de Teste',
          'the client reads it back, trimmed');
select is(public.booking_address((select id from addr_ids where name = 'accepted')) ->> 'editable', 'true',
          'the client may still change it');
select lives_ok($$select public.set_booking_address((select id from addr_ids where name = 'accepted'), 'Rua de Teste', '21', '', '')$$,
                'the client changes it before the job starts');
select is(public.booking_address((select id from addr_ids where name = 'accepted')) ->> 'number', '21', 'the change is kept');
select is(public.booking_address((select id from addr_ids where name = 'accepted')) ->> 'complement', null,
          'an empty complement is stored as nothing');
select throws_ok($$select public.set_booking_address((select id from addr_ids where name = 'accepted'), 'R', '1', null, null)$$,
                 'P0001', 'invalid_input', 'a street too short is refused');
select throws_ok($$select public.set_booking_address((select id from addr_ids where name = 'accepted'), 'Rua de Teste', '', null, null)$$,
                 'P0001', 'invalid_input', 'the number is required');
select throws_ok($$select public.set_booking_address((select id from addr_ids where name = 'own'), 'Rua de Teste', '1', null, null)$$,
                 'P0001', 'not_allowed', 'a booking the provider made for their own client is not the client''s to address');
select throws_ok($$select count(*) from private.booking_addresses$$, '42501', null, 'nobody reads the table directly');
select tests.clear_authentication();

-- The provider reads it only while the job is on
select tests.authenticate_as('provider_c');
select is(public.booking_address((select id from addr_ids where name = 'requested')), null,
          'the provider does not read the address of a booking only requested');
select is(public.booking_address((select id from addr_ids where name = 'accepted')) ->> 'number', '21',
          'the provider reads the address of an accepted booking');
select is(public.booking_address((select id from addr_ids where name = 'accepted')) ->> 'editable', 'false',
          'the provider cannot change it');
select is(public.booking_address((select id from addr_ids where name = 'canceled')), null,
          'the provider does not read the address of a canceled booking');
select is(public.booking_address((select id from addr_ids where name = 'started')) ->> 'number', '40',
          'the provider reads it while the job is in progress');
select throws_ok($$select public.set_booking_address((select id from addr_ids where name = 'accepted'), 'Rua de Teste', '1', null, null)$$,
                 'P0001', 'not_allowed', 'the provider does not write the address');
select tests.clear_authentication();

-- Someone else never reads it
select tests.authenticate_as('client_b');
select is(public.booking_address((select id from addr_ids where name = 'accepted')), null, 'a third person reads nothing');
select throws_ok($$select public.set_booking_address((select id from addr_ids where name = 'accepted'), 'Rua de Teste', '1', null, null)$$,
                 'P0001', 'not_allowed', 'a third person does not write it');
select tests.clear_authentication();

select tests.authenticate_as('provider_d');
select is(public.booking_address((select id from addr_ids where name = 'accepted')), null, 'another provider reads nothing');
select tests.clear_authentication();

-- Once the job has started, the address no longer changes
select tests.authenticate_as('client_a');
select throws_ok($$select public.set_booking_address((select id from addr_ids where name = 'started'), 'Rua de Teste', '41', null, null)$$,
                 'P0001', 'invalid_transition', 'the client does not change the address after the job starts');
select is(public.booking_address((select id from addr_ids where name = 'started')) ->> 'editable', 'false',
          'the screen is told it is locked');
select throws_ok($$select public.set_booking_address((select id from addr_ids where name = 'canceled'), 'Rua de Teste', '31', null, null)$$,
                 'P0001', 'invalid_transition', 'nor after a cancellation');
select tests.clear_authentication();

-- Visitors have no access at all
select tests.authenticate_anon();
select throws_ok($$select public.booking_address((select id from addr_ids where name = 'accepted'))$$, '42501', null,
                 'a visitor cannot call the reader');
select throws_ok($$select public.set_booking_address((select id from addr_ids where name = 'accepted'), 'Rua de Teste', '1', null, null)$$,
                 '42501', null, 'a visitor cannot call the writer');
select tests.clear_authentication();

-- A deleted client account leaves no address behind
update public.profiles set deleted_at = now() where id = tests.uid('client_a');
select is((select count(*)::int from private.booking_addresses a join addr_ids i on i.id = a.booking_id), 0,
          'deleting the account removes its addresses');

select * from finish();
rollback;
