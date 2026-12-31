-- Read-only production control regression for WorkEasy.
-- Reads PostgreSQL catalogs and effective privileges only.
-- Run with a catalog-reading role. Does not invoke application routines.
-- A REVIEW on a baseline count calls for inventory review after an intentional migration.
-- FAIL checks express contracts already documented in the repository.
-- No result from this query proves complete runtime authorization.
-- Two queries. The dashboard's SQL Editor shows the result of the last one only, so the checks come last.

-- Static identity-marker classification. This is not an authorization proof.
-- Traversal ignores overloaded callees, dynamic SQL and runtime branch conditions.
WITH RECURSIVE routines AS MATERIALIZED (
SELECT p.oid,n.nspname,p.proname,p.prosecdef,p.proconfig,
count(*) OVER (PARTITION BY n.nspname,p.proname) AS overloads,
regexp_replace(regexp_replace(p.prosrc,'--[^\n]*','','g'),'/\*.*?\*/','','gs') AS body,
has_function_privilege('anon',p.oid,'execute') AS anon_ok,
has_function_privilege('authenticated',p.oid,'execute') AS user_ok,
has_function_privilege('service_role',p.oid,'execute') AS svc_ok
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname IN ('public','private') AND p.prokind='f'
), edges AS MATERIALIZED (
SELECT DISTINCT r.oid caller,h.oid callee FROM routines r
CROSS JOIN LATERAL regexp_matches(r.body,'\m(private|public)\.([[:alnum:]_]+)\s*\(','gi') m
JOIN routines h ON h.nspname=lower(m[1]) AND h.proname=lower(m[2]) AND h.overloads=1
), uid_reference(id) AS (
SELECT oid FROM routines WHERE body ~* 'auth\.uid\s*\('
UNION SELECT e.caller FROM edges e JOIN uid_reference w ON w.id=e.callee
)
SELECT CASE WHEN r.anon_ok THEN 'public_intentional' WHEN r.svc_ok THEN 'dual_service' WHEN r.body ~* 'auth\.uid\s*\(' THEN 'direct_uid' WHEN w.id IS NOT NULL THEN 'delegated_uid' ELSE 'no_uid_marker' END AS category,
count(*) AS function_count
FROM routines r LEFT JOIN uid_reference w ON w.id=r.oid
WHERE r.nspname='public' AND r.prosecdef AND r.user_ok
GROUP BY 1 ORDER BY 1;

-- The checks: every line says PASS.
WITH
relations AS MATERIALIZED (
  SELECT c.oid,n.nspname,c.relname,c.relrowsecurity,
    EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid) AS has_policy,
    has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
      OR has_table_privilege('anon',c.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
      OR has_any_column_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
      OR has_table_privilege('authenticated',c.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
      AS client_privilege
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE c.relkind IN ('r','p') AND n.nspname IN ('public','private')
),
routines AS MATERIALIZED (
  SELECT p.oid,n.nspname,p.proname,p.prosecdef,p.proconfig,
    has_function_privilege('anon',p.oid,'execute') AS anon_ok,
    has_function_privilege('authenticated',p.oid,'execute') AS user_ok,
    has_function_privilege('service_role',p.oid,'execute') AS service_ok
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE p.prokind='f' AND n.nspname IN ('public','private')
),
anon_expected AS (
  SELECT to_regprocedure(signature)::oid AS oid FROM (VALUES
    ('public.available_slots(uuid,date,integer)'),
    ('public.call_now_range(text,uuid)'),
    ('public.driver_waitlist_open()'),
    ('public.get_provider_page(text)'),
    ('public.get_quote_by_token(uuid)'),
    ('public.instant_options(text,uuid,date,text)'),
    ('public.is_admin()'),
    ('public.is_provider_approved(uuid)'),
    ('public.log_search_miss(text)'),
    ('public.register_city_interest(text,text)'),
    ('public.report_client_error(text,text,text,text,text)'),
    ('public.respond_quote(uuid,boolean,integer,text)'),
    ('public.ride_external_direct_public()'),
    ('public.ride_guest_price_open()'),
    ('public.ride_network_open()'),
    ('public.ride_public_progress(text)'),
    ('public.search_providers(text,uuid,integer,integer,text,integer)'),
    ('public.slug_available(text)'),
    ('public.track_journey_step(text,text,text,uuid,boolean,text,text)')
  ) f(signature)
),
anon_actual AS (
  SELECT oid FROM routines WHERE nspname='public' AND anon_ok
),
dual_expected AS (
  SELECT to_regprocedure(signature)::oid AS oid FROM (VALUES
    ('public.compute_platform_fee(uuid)'),
    ('public.service_commission_options()'),
    ('public.service_pro_sales_allowed(uuid)'),
    ('public.transition_booking(uuid,public.booking_status,text)')
  ) f(signature)
),
dual_actual AS (
  SELECT oid FROM routines
  WHERE nspname='public' AND prosecdef AND user_ok AND service_ok AND NOT anon_ok
),
session_expected AS (
  SELECT signature,to_regprocedure(signature)::oid AS oid FROM (VALUES
    ('public.driver_save_preferences(text,timestamp with time zone,integer)'),
    ('public.driver_airport_queue(uuid,boolean,double precision,double precision,double precision)'),
    ('public.driver_preferences()'),
    ('public.driver_release_reservation(uuid,uuid,boolean)'),
    ('public.accept_proposal(uuid,tstzrange)'),
    ('public.book_direct(uuid,uuid,tstzrange,text,uuid)'),
    ('public.book_instant(uuid,uuid,tstzrange,integer,uuid,text)'),
    ('public.accept_request_offer(uuid,integer)'),
    ('public.call_now(uuid,integer)'),
    ('public.decline_request_offer(uuid)'),
    ('public.my_request_offers()'),
    ('public.create_own_booking(uuid,text,tstzrange,integer,text)'),
    ('public.mark_quote_completed(uuid,boolean)'),
    ('public.open_requests_for_me()'),
    ('public.become_provider(text,text,text,text,text)'),
    ('public.submit_provider_for_review()'),
    ('public.withdraw_background_check(text)'),
    ('public.accept_service_commission(text,text)'),
    ('public.care_access()'),
    ('public.admin_seed_ride_position(uuid,double precision,double precision)'),
    ('public.admin_set_market_dispatch(text,text,integer,integer,integer)'),
    ('public.booking_address(uuid)'),
    ('public.my_devices()'),
    ('public.my_private_records()'),
    ('public.my_receiving_key()'),
    ('public.notification_opened(uuid)'),
    ('public.register_device(text,text,jsonb,boolean)'),
    ('public.renotify_request(uuid)'),
    ('public.request_live_status(uuid)'),
    ('public.request_responders(uuid)'),
    ('public.set_booking_address(uuid,text,text,text,text)'),
    ('public.set_weekly_hours(smallint[],time without time zone,time without time zone)')
  ) f(signature)
),
checks AS (
  SELECT 'public_tables_have_rls' AS check_name,
    count(*) FILTER (WHERE NOT relrowsecurity)=0 AS passed,
    '0' AS expected,
    (count(*) FILTER (WHERE NOT relrowsecurity))::text AS actual
  FROM relations WHERE nspname='public'
  UNION ALL
  SELECT 'private_tables_have_no_client_grants',count(*) FILTER(WHERE client_privilege)=0,
    '0',(count(*) FILTER(WHERE client_privilege))::text
  FROM relations WHERE nspname='private'
  UNION ALL
  SELECT 'rls_tables_without_policies_have_no_client_grants',
    count(*) FILTER(WHERE client_privilege)=0,
    '0',(count(*) FILTER(WHERE client_privilege))::text
  FROM relations WHERE relrowsecurity AND NOT has_policy
  UNION ALL
  SELECT 'security_definers_have_pinned_search_path',
    count(*) FILTER(WHERE NOT coalesce(proconfig && ARRAY['search_path=""','search_path=pg_catalog, public'],false))=0,
    '0',(count(*) FILTER(WHERE NOT coalesce(proconfig && ARRAY['search_path=""','search_path=pg_catalog, public'],false)))::text
  FROM routines WHERE prosecdef
  UNION ALL
  SELECT 'public_anon_execute_matches_declared_list',
    NOT EXISTS(SELECT oid FROM anon_expected WHERE oid IS NULL)
      AND NOT EXISTS(SELECT oid FROM anon_expected EXCEPT SELECT oid FROM anon_actual)
      AND NOT EXISTS(SELECT oid FROM anon_actual EXCEPT SELECT oid FROM anon_expected),
    '19 exact signatures',(SELECT count(*)::text FROM anon_actual)
  UNION ALL
  SELECT 'authenticated_service_overlap_matches_declared_four',
    NOT EXISTS(SELECT oid FROM dual_expected WHERE oid IS NULL)
      AND NOT EXISTS(SELECT oid FROM dual_expected EXCEPT SELECT oid FROM dual_actual)
      AND NOT EXISTS(SELECT oid FROM dual_actual EXCEPT SELECT oid FROM dual_expected),
    '4 exact signatures',(SELECT count(*)::text FROM dual_actual)
  UNION ALL
  SELECT 'session_grants_match_test_219',
    count(*) FILTER(WHERE r.oid IS NULL OR NOT r.user_ok OR r.anon_ok OR r.service_ok)=0,
    '0',(count(*) FILTER(WHERE r.oid IS NULL OR NOT r.user_ok OR r.anon_ok OR r.service_ok))::text
  FROM session_expected e LEFT JOIN routines r ON r.oid=e.oid
  UNION ALL
  SELECT 'protected_service_routines_unavailable_to_clients',
    count(*) FILTER(WHERE anon_ok OR user_ok)=0,
    '0',(count(*) FILTER(WHERE anon_ok OR user_ok))::text
  FROM routines WHERE nspname='public' AND proname IN (
    'claim_notifications','anonymize_user','store_provider_payment_secret',
    'get_provider_payment_secret','take_assist_quota','claim_charge','release_charge',
    'payout_context', 'payout_save_key', 'payout_start', 'payout_record', 'held_charge_terms', 'held_payout_queue', 'held_payout_open', 'held_money_of_user')
  UNION ALL
  SELECT 'four_public_internal_tables_match_declared_isolation',
    count(*)=4 AND bool_and(relrowsecurity AND NOT has_policy AND NOT client_privilege),
    '4 isolated tables',count(*)::text
  FROM relations WHERE nspname='public' AND relname IN (
    'assist_usage','assist_usage_events','trial_claims','user_blocks')
  UNION ALL
  SELECT 'quota_and_blocks_have_no_direct_service_grants',
    count(*)=3 AND bool_and(
      NOT has_any_column_privilege('service_role',oid,'SELECT,INSERT,UPDATE,REFERENCES')
      AND NOT has_table_privilege('service_role',oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')),
    '3 without grants',count(*)::text
  FROM relations WHERE nspname='public' AND relname IN (
    'assist_usage','assist_usage_events','user_blocks')
  UNION ALL
  SELECT 'trial_claims_service_grants_remain_select_insert_delete',
    array_agg(privilege ORDER BY privilege) FILTER(WHERE granted)
      = ARRAY['DELETE','INSERT','SELECT'],
    'DELETE,INSERT,SELECT',
    array_to_string(array_agg(privilege ORDER BY privilege) FILTER(WHERE granted),',')
  FROM (
    SELECT privilege,has_table_privilege('service_role','public.trial_claims',privilege) AS granted
    FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) privilege
  ) grants
),
baseline AS (
  SELECT 'baseline_rls_without_policy_count' AS check_name,
    count(*)=198 AS passed,'198' AS expected,count(*)::text AS actual
  FROM relations WHERE relrowsecurity AND NOT has_policy
  UNION ALL
  SELECT 'baseline_public_authenticated_definer_count',
    count(*)=456,'456',count(*)::text
  FROM routines WHERE nspname='public' AND prosecdef AND user_ok
  UNION ALL
  SELECT 'baseline_public_definer_count',
    count(*)=543,'543',count(*)::text
  FROM routines WHERE nspname='public' AND prosecdef
)
SELECT check_name,CASE WHEN passed THEN 'PASS' ELSE 'FAIL' END AS status,expected,actual
FROM checks
UNION ALL
SELECT check_name,CASE WHEN passed THEN 'PASS' ELSE 'REVIEW' END,expected,actual
FROM baseline
ORDER BY check_name;
