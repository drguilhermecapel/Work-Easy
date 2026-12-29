-- GUI-114 audit, catalog read of 11/12/2026: routines that read the person from the session are
-- executable by authenticated only, and the routines Edge Functions call with the service role keep it.
begin;
select plan(20);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');

select ok(has_function_privilege('authenticated', signature, 'execute')
          and not has_function_privilege('anon', signature, 'execute')
          and not has_function_privilege('service_role', signature, 'execute'),
          signature || ' requires an authenticated session')
  from (values ('public.driver_save_preferences(text,timestamp with time zone,integer)'),
               ('public.driver_airport_queue(uuid,boolean,double precision,double precision,double precision)'),
               ('public.driver_preferences()'),
               ('public.driver_release_reservation(uuid,uuid,boolean)'),
               ('public.accept_proposal(uuid,tstzrange)'),
               ('public.book_direct(uuid,uuid,tstzrange,text,uuid)'),
               ('public.create_own_booking(uuid,text,tstzrange,integer,text)'),
               ('public.mark_quote_completed(uuid,boolean)'),
               ('public.open_requests_for_me()'),
               ('public.become_provider(text,text,text,text,text)'),
               ('public.submit_provider_for_review()'),
               ('public.withdraw_background_check(text)'),
               ('public.accept_service_commission(text,text)'),
               ('public.care_access()')) as f(signature);

select ok(has_function_privilege('service_role', signature, 'execute'),
          signature || ' stays executable by the service role, which an Edge Function or a service path uses')
  from (values ('public.service_commission_options()'),
               ('public.service_pro_sales_allowed(uuid)'),
               ('public.transition_booking(uuid,public.booking_status,text)'),
               ('public.compute_platform_fee(uuid)')) as f(signature);

select tests.authenticate_service();
select throws_ok($$select public.care_access()$$, '42501', null,
                 'the service role cannot call a session routine');
select tests.clear_authentication();

select * from finish();
rollback;
