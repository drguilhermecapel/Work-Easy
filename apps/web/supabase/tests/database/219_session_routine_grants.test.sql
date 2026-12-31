-- GUI-114 audit, catalog read of 11/12/2026: routines that read the person from the session are
-- executable by authenticated only, and the routines Edge Functions call with the service role keep it.
begin;
select plan(21);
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

-- The whole set, so a new function does not stay open to both roles without somebody saying why: a visitor reads the
-- first eight too, and the last four are the service routines above. By name, one entry for each signature.
select bag_eq($$select p.proname::text from pg_proc p
                 where p.pronamespace = 'public'::regnamespace and p.prosecdef
                   and has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute')$$,
              array['available_slots', 'get_provider_page', 'get_quote_by_token', 'is_admin', 'is_provider_approved', 'respond_quote',
                    'search_providers', 'slug_available',
                    'compute_platform_fee', 'service_commission_options', 'service_pro_sales_allowed', 'transition_booking'],
              'no other function of public with the rights of its owner is open to the session and to the service role at once');

select tests.authenticate_service();
select throws_ok($$select public.care_access()$$, '42501', null,
                 'the service role cannot call a session routine');
select tests.clear_authentication();

select * from finish();
rollback;
