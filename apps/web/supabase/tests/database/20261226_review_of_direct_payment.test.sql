-- DD245: the review of a service paid straight to the professional, opened by the client's confirmation. Fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
create temp table ids (name text primary key, id uuid not null);
grant select on ids to anon, authenticated, service_role;
insert into ids values
  ('direct', tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2029-06-04 09:00'), 'completed')),
  ('open_pix', tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2029-06-05 09:00'), 'completed')),
  ('refunded', tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2029-06-06 09:00'), 'completed')),
  ('by_admin', tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2029-06-07 09:00'), 'completed')),
  ('med', tests.make_booking('provider_b', 'client_a', 't-medico', tests.sp_period('2029-06-08 09:00'), 'completed'));
insert into public.payments (booking_id, provider_id, payer_id, amount_cents, status) values
  ((select id from ids where name = 'open_pix'), tests.uid('provider_c'), tests.uid('client_a'), 10000, 'pending'),
  ((select id from ids where name = 'refunded'), tests.uid('provider_c'), tests.uid('client_a'), 10000, 'refunded');

select tests.authenticate_as('client_a');
select throws_ok($$insert into public.reviews (booking_id, rating) values ((select id from ids where name = 'direct'), 5)$$,
                 'P0001', 'review_not_allowed', 'the word of the professional alone does not open the review');
select is(public.transition_booking((select id from ids where name = 'direct'), 'released')::text, 'released', 'the client confirms the job');
select throws_ok($$insert into public.booking_events (booking_id, to_status, actor_id)
                   values ((select id from ids where name = 'by_admin'), 'released', tests.uid('client_a'))$$,
                 '42501', null, 'the client cannot write the confirmation by hand');

select tests.authenticate_as('provider_c');
select throws_ok(format($$insert into public.reviews (booking_id, client_id, rating) values ((select id from ids where name = 'direct'), %L, 5)$$,
                        tests.uid('client_a')),
                 '42501', null, 'the professional does not review in the name of the client');

select tests.authenticate_as('client_b');
select throws_ok($$insert into public.reviews (booking_id, rating) values ((select id from ids where name = 'direct'), 1)$$,
                 'P0001', 'review_not_allowed', 'another person does not review');

select tests.authenticate_as('client_a');
select lives_ok($$insert into public.reviews (booking_id, rating, comment) values ((select id from ids where name = 'direct'), 5, 'Ótimo')$$,
                'with the confirmation of the client, a service paid directly is reviewed');
select is((select published from public.reviews where booking_id = (select id from ids where name = 'direct')), true,
          'and published where the occupation allows');
select throws_ok($$insert into public.reviews (booking_id, rating) values ((select id from ids where name = 'direct'), 4)$$,
                 '23505', null, 'still one review per booking');

select is(public.transition_booking((select id from ids where name = 'open_pix'), 'released')::text, 'released', 'confirmed with a Pix never paid');
select lives_ok($$insert into public.reviews (booking_id, rating) values ((select id from ids where name = 'open_pix'), 4)$$,
                'a Pix that was opened and not paid does not close the review');

select is(public.transition_booking((select id from ids where name = 'refunded'), 'released')::text, 'released', 'confirmed after a refund');
select throws_ok($$insert into public.reviews (booking_id, rating) values ((select id from ids where name = 'refunded'), 5)$$,
                 'P0001', 'review_not_allowed', 'a refunded payment still does not allow a review');

select is(public.transition_booking((select id from ids where name = 'med'), 'released')::text, 'released', 'confirmed in an occupation without ranking');
select lives_ok($$insert into public.reviews (booking_id, rating, published) values ((select id from ids where name = 'med'), 5, true)$$,
                'it is reviewed too');
select is((select published from public.reviews where booking_id = (select id from ids where name = 'med')), false,
          'and never published');

select tests.authenticate_as('admin');
select is(public.transition_booking((select id from ids where name = 'by_admin'), 'released', 'encerrado pela equipe')::text, 'released',
          'the administrator closes a booking');
select tests.authenticate_as('client_a');
select throws_ok($$insert into public.reviews (booking_id, rating) values ((select id from ids where name = 'by_admin'), 5)$$,
                 'P0001', 'review_not_allowed', 'closed by the team, without payment, it is not reviewed');

select tests.clear_authentication();
select * from finish();
rollback;
