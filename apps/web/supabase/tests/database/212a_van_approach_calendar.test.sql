-- PAR-604: reaching the next commitment, not just avoiding overlapping intervals.
-- All people, measurements and operating evidence here are transaction-local fixtures.
begin;
select no_plan();
select tests.setup_fixture();
create function pg_temp.id(k text) returns uuid language sql immutable as $$select md5('212a:'||k)::uuid$$;
create function pg_temp.at(n int default 0) returns timestamptz language sql stable as $$select now()+interval '2 days'+make_interval(mins=>n)$$;
grant execute on function pg_temp.id(text),pg_temp.at(int) to authenticated;
insert into public.neighborhoods(id,name,slug) values
 (pg_temp.id('area'),'Saúde','t-212a-saude'),(pg_temp.id('far-area'),'Jabaquara','t-212a-jabaquara');
insert into public.households(id,owner_id,name,neighborhood_id) values
 (pg_temp.id('house'),tests.uid('client_a'),'Família fictícia 212a',pg_temp.id('area')),
 (pg_temp.id('unknown-house'),tests.uid('client_a'),'Local ainda não informado',null),
 (pg_temp.id('history-house'),tests.uid('client_a'),'Família do histórico',pg_temp.id('area'));
insert into private.ride_shuttle_lines(id,environment,origin_area,destination_area,operator_ref,seat_cents,minutes,evidence_ref,valid_until,enabled)
 values(pg_temp.id('line'),'simulation','Saúde','Jabaquara','ficticio-212a',1500,40,'ficticio-212a',now()+interval '60 days',true);
update private.ride_approach_routes set minutes=18,meters=9000 where environment='simulation'
 and (origin_area,destination_area) in (('Saúde','Jabaquara'),('Jabaquara','Saúde'));
update private.ride_approach_routes set minutes=5,meters=1200 where environment='simulation' and origin_area=destination_area;
-- A complete simulation route backs every ride fixture below. Its measured trip is
-- twenty minutes; the separate area-to-area approach samples stay eighteen/five.
update private.ride_routes set minutes=20,meters=5000,
 origin_point='{"label":"Embarque fictício 212a Saúde","lat":-23.60,"lng":-46.63}',
 destination_point='{"label":"Desembarque fictício 212a Jabaquara","lat":-23.61,"lng":-46.64}',
 verified_ref='ficticio-212a-pontos',verified_until=pg_temp.at(180)
 where environment='simulation' and origin='Saúde' and destination='Jabaquara';

create function pg_temp.driver(k text) returns uuid language plpgsql as $$
declare d uuid;
begin
 d:=tests.create_user('van212a_'||k,'Condutor fictício 212a');
 update public.profiles set role='provider' where id=d;
 insert into public.providers(id,display_name,slug,status) values(d,'Condutor fictício 212a','t-van212a-'||k,'approved');
 insert into public.provider_occupations(provider_id,occupation_slug,is_primary,approved)
  values(d,'t-reparo',true,true),(d,'t-cuidado',false,true);
 insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by,online)
  values(d,'simulation','van','approved',private.sp_date(now())+60,tests.uid('admin'),true);
 insert into private.ride_vehicle_capacity(driver_id,vehicle,document_ref,seats,valid_until)
  values(d,'van','ficticio-212a',12,now()+interval '60 days');
 return d;
end $$;
create function pg_temp.van(k text,d uuid,t timestamptz) returns uuid language plpgsql as $$
begin
 -- Different scenarios deliberately share their clock/areas. Give each commitment
 -- its own line/operator so line+departure uniqueness cannot mask calendar behavior.
 insert into private.ride_shuttle_lines(id,environment,origin_area,destination_area,operator_ref,seat_cents,minutes,evidence_ref,valid_until,enabled)
  select pg_temp.id('line:'||k),environment,origin_area,destination_area,operator_ref||':'||k,seat_cents,minutes,evidence_ref,valid_until,enabled
  from private.ride_shuttle_lines where id=pg_temp.id('line');
 insert into private.ride_shuttle_departures(id,line_id,departs_at,seats_total,driver_id)
  values(pg_temp.id(k),pg_temp.id('line:'||k),t,10,d);
 return pg_temp.id(k);
end $$;
create function pg_temp.leg(k text,d uuid,t timestamptz,p_origin text default 'Saúde',p_destination text default 'Jabaquara')
returns uuid language plpgsql as $$
declare q private.ride_quotes;r uuid;rt private.ride_routes;tar private.ride_tariffs;
 request_leg jsonb;quoted_leg jsonb;fare int;fee int;
begin
 select * into strict rt from private.ride_routes where environment='simulation' and origin=p_origin and destination=p_destination;
 select * into strict tar from private.ride_tariffs where environment='simulation' and valid_from<=now() order by valid_from desc limit 1;
 fare:=greatest(tar.minimum_cents,tar.base_cents+round(rt.meters::numeric*tar.km_cents/1000)::int+rt.minutes*tar.minute_cents);
 fee:=(fare::bigint*tar.commission_bps/10000)::int;
 request_leg:=jsonb_build_object('origin',rt.origin,'destination',rt.destination,'pickup_at',t,'payer','passenger','extras','[]'::jsonb);
 quoted_leg:=jsonb_build_object('seq',1,'origin',rt.origin,'destination',rt.destination,'pickup_at',t,
  'duration_minutes',rt.minutes,'meters',rt.meters,'route_id',null,'service_endpoint',null,'next_booking_id',null,
  'payer','passenger','payer_id',tests.uid('client_b'),'fare_cents',fare,'limit_cents',fare,'extras','[]'::jsonb,
  'extras_cents',0,'replaces',null,'fee_cents',fee,'driver_cents',fare-fee);
 insert into private.ride_quotes(environment,actor_id,request_key,passenger_id,request_legs,legs,required_users,tariff_id,expires_at,status,total_cents,scheduled_at)
 values('simulation',tests.uid('client_b'),gen_random_uuid(),tests.uid('client_b'),jsonb_build_array(request_leg),jsonb_build_array(quoted_leg),
  array[tests.uid('client_b')],tar.id,now()+interval '10 minutes','requested',fare,t) returning * into q;
 insert into private.ride_consents(quote_id,actor_id,accepted) values(q.id,tests.uid('client_b'),true);
 quoted_leg:=q.legs->0;
 insert into public.rides(quote_id,environment,passenger_id,scheduled_at) values(q.id,'simulation',tests.uid('client_b'),t) returning id into r;
 insert into public.ride_legs(id,ride_id,seq,origin,destination,pickup_at,duration_minutes,slot,fare_cents,fee_cents,extras_cents,driver_cents,
  payer_id,driver_id,tariff_id,status,environment,source_quote_id,quote_seq)
 values(pg_temp.id(k),r,1,rt.origin,rt.destination,t,(quoted_leg->>'duration_minutes')::int,
  tstzrange(t,t+make_interval(mins=>(quoted_leg->>'duration_minutes')::int),'[)'),
  (quoted_leg->>'fare_cents')::int,(quoted_leg->>'fee_cents')::int,(quoted_leg->>'extras_cents')::int,(quoted_leg->>'driver_cents')::int,
  (quoted_leg->>'payer_id')::uuid,d,q.tariff_id,case when d is null then 'requested' else 'accepted' end,'simulation',q.id,1);
 return pg_temp.id(k);
end $$;
create function pg_temp.work(k text,p_kind text,d uuid,t timestamptz,p_house uuid default pg_temp.id('house')) returns uuid
language plpgsql as $$
begin
 if p_kind='ride' then return pg_temp.leg(k,d,t); end if;
 if p_kind='booking' then
  insert into public.bookings(id,provider_id,client_id,occupation_slug,household_id,period,price_cents,status,origin)
   values(pg_temp.id(k),d,tests.uid('client_a'),'t-reparo',p_house,tstzrange(t,t+interval '20 minutes','[)'),10000,'accepted','platform');
 else
  insert into public.shifts(id,household_id,provider_id,period,rate_cents,status)
   values(pg_temp.id(k),p_house,d,tstzrange(t,t+interval '20 minutes','[)'),10000,'assigned');
 end if;
 return pg_temp.id(k);
end $$;

select ok(not exists(select from private.ride_network where environment='live' and
 (module_enabled or quote_enabled or dispatch_enabled or monetization_enabled)), 'approach engineering enables no live operation');
select ok(not exists(select from pg_proc p where p.pronamespace='private'::regnamespace and p.proname in
 ('ride_calendar_work_area','ride_driver_calendar','ride_shuttle_calendar_fits','ride_dispatch_calendar','ride_calendar_transfer_minutes',
  'lock_ride_calendar_work_areas','remember_ride_calendar_work','freeze_ride_work_calendar_location','guard_ride_work_area_change','purge_ride_work_calendar_locations')
 and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
  or has_function_privilege('service_role',p.oid,'execute'))), 'calendar locations and planning helpers are unavailable to API roles');
select ok(not has_table_privilege('authenticated','private.ride_work_calendar_locations','select')
 and not has_table_privilege('service_role','private.ride_work_calendar_locations','select'), 'the frozen work area has no direct API access');

select pg_temp.driver('quote-fixture');
select lives_ok($$select pg_temp.leg('quote-fixture-leg',tests.uid('van212a_quote-fixture'),pg_temp.at())$$,
 'the ride fixture traverses quote, consent, meeting-point and leg triggers with complete terms');
select is(private.ride_receipt_endpoints(pg_temp.id('quote-fixture-leg'))#>>'{origin,label}',
 'Embarque fictício 212a Saúde','the fixture quote freezes the valid origin used by receipts');
select is(private.ride_receipt_endpoints(pg_temp.id('quote-fixture-leg'))#>>'{destination,label}',
 'Desembarque fictício 212a Jabaquara','the fixture quote freezes the valid destination used by receipts');

-- A service can predate the provider's driver registration. Its first active
-- transition after registration must acquire/freeze the area instead of skipping it.
insert into public.bookings(id,provider_id,client_id,occupation_slug,household_id,period,price_cents,status,origin)
 values(pg_temp.id('before-driver'),tests.uid('provider_c'),tests.uid('client_a'),'t-reparo',pg_temp.id('house'),
  tstzrange(pg_temp.at(),pg_temp.at(20),'[)'),10000,'requested','platform');
select ok(not exists(select from private.ride_work_calendar_locations where booking_id=pg_temp.id('before-driver')),
 'an ordinary provider has no mobility location copy');
insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by)
 values(tests.uid('provider_c'),'simulation','van','approved',private.sp_date(now())+60,tests.uid('admin'));
update public.bookings set status='accepted' where id=pg_temp.id('before-driver');
select is((select area from private.ride_work_calendar_locations where booking_id=pg_temp.id('before-driver')),'Saúde',
 'the first acceptance after driver registration freezes the existing linked area');

-- Three other forms of commitment, both chronological directions and both insert orders.
create temp table matrix(k text,kind text,van_first boolean,before_van boolean,d uuid);
insert into matrix
 select kind||'-'||v||'-'||b,kind,v,b,pg_temp.driver(kind||'-'||v||'-'||b)
 from unnest(array['ride','booking','shift']) kind cross join unnest(array[true,false]) v cross join unnest(array[true,false]) b;
select case when van_first then pg_temp.van('van-'||k,d,pg_temp.at())
 else pg_temp.work('work-'||k,kind,d,pg_temp.at(case when before_van then -21 else 41 end)) end from matrix;
select throws_ok(
 case when van_first then format('select pg_temp.work(%L,%L,%L,%L)', 'work-'||k,kind,d,pg_temp.at(case when before_van then -21 else 41 end))
 else format('select pg_temp.van(%L,%L,%L)','van-'||k,d,pg_temp.at()) end,
 'P0001',case when van_first and kind<>'ride' then 'slot_unavailable' else 'driver_unavailable' end,
 k||': the one-minute gap is refused even though neither interval overlaps') from matrix;

select pg_temp.driver('boundary');
select pg_temp.van('boundary-first',tests.uid('van212a_boundary'),pg_temp.at());
select throws_ok($$select pg_temp.van('boundary-near',tests.uid('van212a_boundary'),pg_temp.at(57))$$,
 'P0001','driver_unavailable','seventeen minutes cannot satisfy the calibrated eighteen-minute return to the next origin');
select lives_ok($$select pg_temp.van('boundary-exact',tests.uid('van212a_boundary'),pg_temp.at(58))$$,
 'the exact calibrated boundary permits the next van');
select throws_ok($$update private.ride_shuttle_departures set departs_at=pg_temp.at(57) where id=pg_temp.id('boundary-exact')$$,
 'P0001','driver_unavailable','rescheduling an assigned van rechecks its approach');
select is((select departs_at from private.ride_shuttle_departures where id=pg_temp.id('boundary-exact')),pg_temp.at(58),
 'a refused reschedule preserves the accepted departure');
select pg_temp.driver('batch');
select throws_ok($$insert into private.ride_shuttle_departures(id,line_id,departs_at,seats_total,driver_id) values
 (pg_temp.id('batch-one'),pg_temp.id('line'),pg_temp.at(),10,tests.uid('van212a_batch')),
 (pg_temp.id('batch-two'),pg_temp.id('line'),pg_temp.at(41),10,tests.uid('van212a_batch'))$$,
 'P0001','driver_unavailable','a multirow writer cannot bypass the gap between its own new commitments');

select pg_temp.driver('same-area');
select pg_temp.work('same-area-work','booking',tests.uid('van212a_same-area'),pg_temp.at(-25));
select lives_ok($$select pg_temp.van('same-area-van',tests.uid('van212a_same-area'),pg_temp.at())$$,
 'five calibrated minutes in the same area suffice; travel is not silently zero');
delete from private.ride_approach_routes where environment='simulation' and origin_area='Saúde' and destination_area='Saúde';
select pg_temp.driver('missing');
select pg_temp.work('missing-work','booking',tests.uid('van212a_missing'),pg_temp.at(-25));
select throws_ok($$select pg_temp.van('missing-van',tests.uid('van212a_missing'),pg_temp.at())$$,
 'P0001','driver_unavailable','a missing intra-area calibration refuses the new van');
insert into private.ride_approach_routes(environment,origin_area,destination_area,minutes,meters,reference,valid_until)
 values('simulation','Saúde','Saúde',5,1200,'ficticio-212a',pg_temp.at(-1));
select throws_ok($$select pg_temp.van('expired-van',tests.uid('van212a_missing'),pg_temp.at())$$,
 'P0001','driver_unavailable','the calibration must remain valid at the required arrival');
update private.ride_approach_routes set valid_until='infinity' where environment='simulation' and origin_area='Saúde' and destination_area='Saúde';
select lives_ok($$select pg_temp.van('renewed-van',tests.uid('van212a_missing'),pg_temp.at())$$,'a renewed simulation calibration restores the valid assignment');

-- The forward and reverse calibration are independent.
update private.ride_approach_routes set minutes=30 where environment='simulation' and origin_area='Saúde' and destination_area='Jabaquara';
select pg_temp.driver('direction');
select pg_temp.van('direction-van',tests.uid('van212a_direction'),pg_temp.at());
select lives_ok($$select pg_temp.work('direction-work','booking',tests.uid('van212a_direction'),pg_temp.at(58))$$,
 'van destination Jabaquara to service Saúde uses eighteen minutes, not the reverse thirty');
update private.ride_approach_routes set minutes=18 where environment='simulation' and origin_area='Saúde' and destination_area='Jabaquara';

select pg_temp.driver('unknown');
select pg_temp.work('unknown-work','booking',tests.uid('van212a_unknown'),pg_temp.at(-60),pg_temp.id('unknown-house'));
select throws_ok($$select pg_temp.van('unknown-van',tests.uid('van212a_unknown'),pg_temp.at())$$,
 'P0001','driver_unavailable','a linked household without a registered area is not guessed');

-- Frozen work locations and an actual owner edit, including after completion.
select pg_temp.driver('snapshot');
select pg_temp.work('snapshot-work','shift',tests.uid('van212a_snapshot'),now()-interval '30 minutes',pg_temp.id('history-house'));
select tests.authenticate_as('client_a');
select throws_ok($$update public.households set neighborhood_id=pg_temp.id('far-area') where id=pg_temp.id('history-house')$$,
 'P0001','ride_work_area_frozen','a household owner cannot move the location of an assumed driver commitment');
select lives_ok($$update public.households set name='Nome alterado sem mudar o local' where id=pg_temp.id('history-house')$$,
 'the geographic guard does not block ordinary household name edits');
select tests.clear_authentication();
update public.shifts set status='completed' where id=pg_temp.id('snapshot-work');
select tests.authenticate_as('client_a');
select lives_ok($$update public.households set neighborhood_id=pg_temp.id('far-area') where id=pg_temp.id('history-house')$$,
 'after completion the household can move');
select tests.clear_authentication();
select is((select area from private.ride_work_calendar_locations where shift_id=pg_temp.id('snapshot-work')),'Saúde',
 'changing the household after completion does not rewrite the previous drop-off');
select lives_ok($$select pg_temp.van('snapshot-van',tests.uid('van212a_snapshot'),now()+interval '1 minute')$$,
 'the next van uses the frozen historical area, not the relocated household');
select tests.authenticate_as('van212a_snapshot');
select is((public.ride_export_my_data()->'work_calendar_locations'->0->>'area'),'Saúde',
 'the driver exports the retained historical area rather than the current household');
select is((select count(*)::int from jsonb_object_keys(public.ride_export_my_data()->'work_calendar_locations'->0)),6,
 'the area export contains only kind, own commitment id, environment, area and period');
select tests.authenticate_as('client_a');
select ok(exists(select from jsonb_array_elements(public.ride_export_my_data()->'work_calendar_locations') x
 where x->>'id'=pg_temp.id('snapshot-work')::text and x->>'area'='Saúde'),'the household owner also exports the historical area');
select tests.authenticate_as('client_b');
select is(public.ride_export_my_data()->'work_calendar_locations','[]'::jsonb,'an unrelated account cannot export another household or driver location');
select tests.clear_authentication();

-- A declared shift resets only completed history before its start. Active jobs still count.
select pg_temp.driver('history');
insert into public.bookings(id,provider_id,client_id,occupation_slug,period,price_cents,status,origin)
 values(pg_temp.id('old-work'),tests.uid('van212a_history'),tests.uid('client_a'),'t-reparo',tstzrange(now()-interval '20 days',now()-interval '20 days'+interval '20 minutes'),10000,'completed','platform');
select throws_ok($$select pg_temp.van('history-unanchored',tests.uid('van212a_history'),pg_temp.at())$$,
 'P0001','driver_unavailable','an old completed commitment without a frozen location is not treated as known');
insert into private.ride_driver_shifts(driver_id,area,period)
 values(tests.uid('van212a_history'),'Saúde',tstzrange(pg_temp.at(-60),pg_temp.at(180),'[)'));
select lives_ok($$select pg_temp.van('history-anchored',tests.uid('van212a_history'),pg_temp.at())$$,
 'a new declared shift and its calibrated origin replace old completed history');
select pg_temp.driver('active-anchor');
select pg_temp.work('active-anchor-work','booking',tests.uid('van212a_active-anchor'),pg_temp.at(-21));
insert into private.ride_driver_shifts(driver_id,area,period)
 values(tests.uid('van212a_active-anchor'),'Saúde',tstzrange(pg_temp.at(-1),pg_temp.at(180),'[)'));
select throws_ok($$select pg_temp.van('active-anchor-van',tests.uid('van212a_active-anchor'),pg_temp.at())$$,
 'P0001','driver_unavailable','declaring a new shift cannot erase an active adjacent service');

-- Offers, vehicle capacity and the displayed approach distance use the same preceding van.
select pg_temp.driver('offers');
insert into private.ride_driver_shifts(driver_id,area,period)
 values(tests.uid('van212a_offers'),'Saúde',tstzrange(pg_temp.at(-60),pg_temp.at(240),'[)'));
select pg_temp.van('offers-van',tests.uid('van212a_offers'),pg_temp.at());
select pg_temp.leg('offers-near',null,pg_temp.at(41));
select is((select count(*)::int from public.ride_legs l cross join lateral private.ride_approach_plan(tests.uid('van212a_offers'),l) p
 where l.id=pg_temp.id('offers-near')),0,'a van with an insufficient approach is not offered as available');
select pg_temp.leg('offers-fit',null,pg_temp.at(58));
select is((select minutes from public.ride_legs l cross join lateral private.ride_approach_plan(tests.uid('van212a_offers'),l) p
 where l.id=pg_temp.id('offers-fit')),18,'the offer plans the approach from the preceding van destination');
select is((select meters from public.ride_legs l cross join lateral private.driver_offer_metrics(tests.uid('van212a_offers'),l) p
 where l.id=pg_temp.id('offers-fit')),9000,'the offer distance uses the same directional calibration');
insert into private.ride_route_cases(id,environment,request_key,creator_id,passenger_id,origin_area,destination_area,status,meters,minutes,source_ref,valid_until)
 values(pg_temp.id('capacity'),'simulation',gen_random_uuid(),tests.uid('client_b'),tests.uid('client_b'),'Saúde','Jabaquara','verified',5000,20,'ficticio-212a',pg_temp.at(240));
select ok(not exists(select from private.ride_route_cases c cross join lateral private.ride_capacity_candidates(c,pg_temp.at(41)) x
 where c.id=pg_temp.id('capacity') and x.driver_id=tests.uid('van212a_offers')),'capacity refuses the same van-to-ride gap');
select ok(exists(select from private.ride_route_cases c cross join lateral private.ride_capacity_candidates(c,pg_temp.at(58)) x
 where c.id=pg_temp.id('capacity') and x.driver_id=tests.uid('van212a_offers') and x.minutes=18),'capacity admits the exact feasible boundary');

-- The frozen empty return ends at the original origin. It is already occupied time,
-- and the existing return trigger must extend the approach plan exactly once.
select pg_temp.driver('return');
select pg_temp.leg('return-leg',tests.uid('van212a_return'),pg_temp.at());
insert into private.ride_leg_blocks(leg_id,kind,minutes,return_minutes,quote_id)
 select id,'intercity',20,30,source_quote_id from public.ride_legs where id=pg_temp.id('return-leg');
update public.ride_legs set driver_slot=slot where id=pg_temp.id('return-leg');
select is((select upper(driver_slot) from public.ride_legs where id=pg_temp.id('return-leg')),pg_temp.at(50),
 'the calendar includes the intercity empty return');
select lives_ok($$select pg_temp.van('return-van',tests.uid('van212a_return'),pg_temp.at(55))$$,
 'the next van starts after the frozen return to Saúde plus five calibrated minutes');
select is((select upper(p.driver_slot) from public.ride_legs l cross join lateral private.ride_approach_plan(tests.uid('van212a_return'),l) p
 where l.id=pg_temp.id('return-leg')),pg_temp.at(20),'the approach plan leaves one return extension for the existing writer trigger');

-- A changed calibration never prevents progress or release of an existing obligation.
update private.ride_approach_routes set valid_until=now()-interval '1 second' where environment='simulation';
select lives_ok($$update public.ride_legs set status='arriving' where id=pg_temp.id('work-ride-false-true')$$,
 'unchanged ride progress does not try to create a new plan with expired evidence');
select lives_ok($$update private.ride_shuttle_departures set driver_id=null where id=pg_temp.id('return-van')$$,
 'expired approach evidence cannot prevent releasing a van designation');
update private.ride_approach_routes set valid_until='infinity' where environment='simulation';

-- Historical private locations are short-lived and participate in account erasure.
select pg_temp.driver('retention');
select pg_temp.work('retention-work','booking',tests.uid('van212a_retention'),now()-interval '13 hours');
update public.bookings set status='completed' where id=pg_temp.id('retention-work');
select ok(exists(select from private.ride_work_calendar_locations where booking_id=pg_temp.id('retention-work')),'completion preserves the frozen area before retention runs');
select private.purge_ride_work_calendar_locations();
select ok(not exists(select from private.ride_work_calendar_locations where booking_id=pg_temp.id('retention-work')),'completed location history older than a maximum driver shift is purged');
select private.purge_ride_work_calendar_locations(tests.uid('van212a_snapshot'));
select ok(not exists(select from private.ride_work_calendar_locations where shift_id=pg_temp.id('snapshot-work')),'erasure clears the driver-linked location without a financial copy');
select pg_temp.work('erase-work','booking',tests.uid('van212a_retention'),pg_temp.at());
select ok(exists(select from private.ride_work_calendar_locations where booking_id=pg_temp.id('erase-work')),'a current commitment has its own area snapshot');
update public.profiles set deleted_at=now() where id=tests.uid('van212a_retention');
select ok(not exists(select from private.ride_work_calendar_locations where booking_id=pg_temp.id('erase-work')),'the account-erasure trigger also removes the private area');

-- Live calibration rejects fictitious, timeless and expired evidence; no record is activated.
insert into private.ride_approach_routes(environment,origin_area,destination_area,minutes,reference,valid_until)
 values('live','Área A 212a','Área B 212a',18,'ficticio-212a',now()+interval '3 days');
select is(private.ride_calendar_transfer_minutes('live','Área A 212a','Área B 212a',pg_temp.at()),null::int,'live approach rejects rehearsal evidence');
update private.ride_approach_routes set reference='DOC-212a' where environment='live' and origin_area='Área A 212a';
select is(private.ride_calendar_transfer_minutes('live','Área A 212a','Área B 212a',pg_temp.at()),18,'finite reviewed evidence can supply minutes in a transaction-local live-rule test');
update private.ride_approach_routes set valid_until='infinity' where environment='live' and origin_area='Área A 212a';
select is(private.ride_calendar_transfer_minutes('live','Área A 212a','Área B 212a',pg_temp.at()),null::int,'live approach refuses evidence without finite validity');
update private.ride_approach_routes set valid_until=pg_temp.at(-1) where environment='live' and origin_area='Área A 212a';
select is(private.ride_calendar_transfer_minutes('live','Área A 212a','Área B 212a',pg_temp.at()),null::int,'live approach refuses evidence expiring before arrival');

select * from finish();
rollback;
