-- DD224: canceling an agreed booking tells the party that did not cancel.
begin;
select plan(15);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');
select tests.setup_fixture();
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, anon, service_role;
create function pg_temp.told(p_name text) returns text language sql security definer as $$
  select coalesce(string_agg(case n.user_id when b.client_id then 'client' when b.provider_id then 'provider' end, ',' order by n.user_id = b.provider_id), '')
    from public.notifications n join ids i on i.name = p_name join public.bookings b on b.id = i.id
   where n.template = 'atendimento_cancelado' and n.params ->> 'booking_id' = i.id::text;
$$;
insert into ids values
  ('client', tests.make_booking('provider_a', 'client_b', 't-reparo', tests.sp_period('2030-07-01 09:00'))),
  ('provider', tests.make_booking('provider_a', 'client_b', 't-reparo', tests.sp_period('2030-07-02 09:00'))),
  ('team', tests.make_booking('provider_a', 'client_b', 't-reparo', tests.sp_period('2030-07-03 09:00'))),
  ('asked', tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2030-07-04 09:00'), 'requested')),
  ('past', tests.make_booking('provider_a', 'client_b', 't-reparo', tests.sp_period('2020-07-01 09:00'))),
  ('typed', tests.make_booking('provider_a', 'client_b', 't-reparo', tests.sp_period('2030-07-05 09:00'))),
  ('deleted', tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2030-07-06 09:00')));

select tests.authenticate_as('client_b');
select public.transition_booking((select id from ids where name = 'client'), 'canceled', 'Meu telefone é 11 90000-0000');
select tests.clear_authentication();
select is(pg_temp.told('client'), 'provider', 'the client cancels: only the provider is told');
select is((select params - 'booking_id' from public.notifications where template = 'atendimento_cancelado' limit 1),
          jsonb_build_object('occupation_slug', 't-reparo', 'starts_at', lower(tests.sp_period('2030-07-01 09:00'))),
          'the notice carries the occupation and the hour, never the reason');
select ok((select scheduled_for <= now() from public.notifications where template = 'atendimento_cancelado' limit 1), 'it goes at once');
select is((select count(*)::int from public.notifications where params ->> 'booking_id' = (select id::text from ids where name = 'client')
            and template <> 'atendimento_cancelado' and status = 'queued'), 0, 'the confirmation and the reminder still queued are dropped');

select tests.authenticate_as('provider_a');
select public.transition_booking((select id from ids where name = 'provider'), 'canceled');
select tests.clear_authentication();
select is(pg_temp.told('provider'), 'client', 'the provider cancels: only the client is told');

select tests.authenticate_service();
select public.transition_booking((select id from ids where name = 'team'), 'paid');
select public.transition_booking((select id from ids where name = 'team'), 'canceled');
select tests.clear_authentication();
select is(pg_temp.told('team'), 'client,provider', 'paid and then refunded, neither of them canceled: both are told');

select tests.authenticate_as('client_a');
select public.transition_booking((select id from ids where name = 'asked'), 'canceled');
select tests.clear_authentication();
select is(pg_temp.told('asked'), '', 'a request not answered yet has no cancellation notice');
select is((select status::text from public.notifications where template = 'agendamento_solicitado'
            and params ->> 'booking_id' = (select id::text from ids where name = 'asked')), 'skipped', 'and its request notice leaves the queue');

select tests.authenticate_as('client_b');
select public.transition_booking((select id from ids where name = 'past'), 'canceled');
select public.transition_booking((select id from ids where name = 'typed'), 'canceled', 'cancelada pela exclusão da conta');
select tests.clear_authentication();
select is(pg_temp.told('past'), '', 'a booking already over tells no one');
select is(pg_temp.told('typed'), 'provider', 'typing the reason of an account deletion does not silence the notice');

select tests.authenticate_service();
select public.cancel_unpaid_accepted_bookings_for_user(tests.uid('client_a'));
select tests.clear_authentication();
select is(pg_temp.told('deleted'), '', 'an account deletion keeps its own notice');
select is((select count(*)::int from public.notifications where template = 'booking_canceled_by_deletion'
            and user_id = tests.uid('provider_c')), 1, 'sent once');

select is(private.notification_route('atendimento_cancelado', jsonb_build_object('booking_id', md5('x')::uuid)),
          '/atendimentos/' || md5('x')::uuid, 'the notice opens the booking');
select ok(not has_function_privilege('authenticated', 'private.notify_booking_status()', 'execute'), 'nobody calls the trigger function');
select * from finish();
rollback;
