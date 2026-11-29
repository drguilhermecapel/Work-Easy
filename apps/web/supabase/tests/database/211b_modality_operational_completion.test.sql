-- PAR-604: the van calendar conflicts in both directions with rides, services and care.
-- All identities and commitments are synthetic and rolled back; no real operation is opened.
begin;
select no_plan();
select tests.setup_fixture();
create function pg_temp.id(k text) returns uuid language sql immutable as $$select md5('211b:'||k)::uuid$$;
create function pg_temp.at(n int) returns timestamptz language sql stable as $$select now()+make_interval(days=>n)$$;
create function pg_temp.v(p_sql text) returns text language plpgsql security definer as $$declare r text; begin execute p_sql into r; return r; end $$;
grant execute on function pg_temp.id(text),pg_temp.at(int),pg_temp.v(text) to authenticated,anon;
create function pg_temp.busy(p_driver uuid,p_from timestamptz,p_minutes int) returns uuid language plpgsql as $$
declare q private.ride_quotes; r uuid; l uuid;
begin
 insert into private.ride_quotes(environment,actor_id,request_key,passenger_id,request_legs,legs,required_users,tariff_id,expires_at,status,total_cents)
 select 'simulation',tests.uid('client_b'),gen_random_uuid(),tests.uid('client_b'),'[]','[]',array[tests.uid('client_b')],x.id,
   now()+interval '10 minutes','requested',3000 from private.ride_tariffs x where x.environment='simulation' limit 1 returning * into q;
 insert into public.rides(quote_id,environment,passenger_id) values(q.id,'simulation',tests.uid('client_b')) returning id into r;
 insert into public.ride_legs(ride_id,seq,origin,destination,pickup_at,duration_minutes,slot,fare_cents,fee_cents,extras_cents,driver_cents,
   payer_id,driver_id,tariff_id,status,environment)
 values(r,1,'Saúde','Jabaquara',p_from,p_minutes,tstzrange(p_from,p_from+make_interval(mins=>p_minutes),'[)'),3000,300,0,2700,
   tests.uid('client_b'),p_driver,q.tariff_id,'accepted','simulation') returning id into l;
 return l;
end $$;

select ok(not exists(select from private.ride_network where environment='live' and
 (module_enabled or quote_enabled or dispatch_enabled or monetization_enabled)), 'the migration enables no live network gate');
select ok(not exists(select from pg_proc p where p.pronamespace='private'::regnamespace and
 p.proname in ('ride_shuttle_overlaps','guard_ride_shuttle_schedule','guard_ride_shuttle_line_duration','guard_ride_leg_shuttle_conflict')
 and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
   or has_function_privilege('service_role',p.oid,'execute'))), 'calendar helpers are private and not callable by API roles');
select ok(exists(select from pg_constraint where conname='ride_shuttle_driver_no_overlap' and contype='x'),
 'overlapping van assignments also have a database exclusion constraint');

insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by,online)
 select tests.uid(u),'simulation','van','approved',private.sp_date(now())+60,tests.uid('admin'),true
 from unnest(array['provider_c','provider_d']) u;
insert into private.ride_vehicle_capacity(driver_id,vehicle,document_ref,seats,valid_until)
 select tests.uid(u),'van','ficticio-211b',12,now()+interval '60 days' from unnest(array['provider_c','provider_d']) u;
insert into public.provider_occupations(provider_id,occupation_slug,approved) values(tests.uid('provider_c'),'t-cuidado',true);
insert into public.neighborhoods(id,name,slug) values(pg_temp.id('area'),'Saúde','t-211b-saude');
insert into public.households(id,owner_id,name,neighborhood_id) values(pg_temp.id('house'),tests.uid('client_a'),'Família fictícia 211b',pg_temp.id('area'));
insert into private.ride_shuttle_lines(id,environment,origin_area,destination_area,operator_ref,seat_cents,minutes,evidence_ref,valid_until,enabled)
 values(pg_temp.id('line'),'simulation','Saúde','Jabaquara','ficticio-211b',1500,40,'ficticio-211b',now()+interval '60 days',true);
insert into private.ride_shuttle_departures(id,line_id,departs_at,seats_total) values
 (pg_temp.id('one'),pg_temp.id('line'),pg_temp.at(2),10),
 (pg_temp.id('overlap'),pg_temp.id('line'),pg_temp.at(2)+interval '20 minutes',10),
 (pg_temp.id('adjacent'),pg_temp.id('line'),pg_temp.at(2)+interval '40 minutes',10),
 (pg_temp.id('ride-first'),pg_temp.id('line'),pg_temp.at(3),10),
 (pg_temp.id('service-first'),pg_temp.id('line'),pg_temp.at(4),10),
 (pg_temp.id('care-first'),pg_temp.id('line'),pg_temp.at(5),10);

select tests.authenticate_as('admin');
select lives_ok($$select public.admin_designate_shuttle_driver(pg_temp.id('one'),tests.uid('provider_c'))$$,
 'a free van driver is designated');
select throws_ok($$select public.admin_designate_shuttle_driver(pg_temp.id('overlap'),tests.uid('provider_c'))$$,
 'P0001','driver_unavailable','the same driver cannot take an overlapping departure');
select lives_ok($$select public.admin_designate_shuttle_driver(pg_temp.id('overlap'),tests.uid('provider_d'))$$,
 'another eligible driver can take the overlapping departure');
select throws_ok($$select public.admin_designate_shuttle_driver(pg_temp.id('adjacent'),tests.uid('provider_c'))$$,
 'P0001','driver_unavailable','adjacent intervals still need travel to the next departure origin');
select lives_ok($$select public.admin_save_ride_shuttle_departure(pg_temp.id('adjacent'),pg_temp.id('line'),pg_temp.at(2)+interval '58 minutes',10)$$,
 'operation can allow the calibrated eighteen-minute approach');
select lives_ok($$select public.admin_designate_shuttle_driver(pg_temp.id('adjacent'),tests.uid('provider_c'))$$,
 'the next departure is feasible with its calibrated approach');
select tests.clear_authentication();
select is((select driver_slot from private.ride_shuttle_departures where id=pg_temp.id('one')),
 tstzrange(pg_temp.at(2),pg_temp.at(2)+interval '40 minutes','[)'), 'the driver calendar covers the complete line duration');
update private.ride_shuttle_departures set driver_slot=tstzrange(pg_temp.at(2),pg_temp.at(2)+interval '1 minute','[)')
 where id=pg_temp.id('one');
select is((select upper(driver_slot)-lower(driver_slot) from private.ride_shuttle_departures where id=pg_temp.id('one')),
 interval '40 minutes','a raw writer cannot shorten the derived commitment');
select throws_ok($$update private.ride_shuttle_lines set minutes=10 where id=pg_temp.id('line')$$,
 'P0001','ride_registry_frozen','changing line duration cannot invalidate an active designation');
select throws_ok($$update private.ride_shuttle_departures set departs_at=pg_temp.at(2)+interval '10 minutes' where id=pg_temp.id('adjacent')$$,
 'P0001','driver_unavailable','moving an assigned departure also checks overlap');

-- Both directions against every existing form of commitment.
select throws_ok($$select pg_temp.busy(tests.uid('provider_c'),pg_temp.at(2)+interval '5 minutes',10)$$,
 'P0001','driver_unavailable','a new ride cannot overlap the van departure');
select throws_ok($$select tests.make_booking('provider_c','client_a','t-reparo',tstzrange(pg_temp.at(2)+interval '5 minutes',pg_temp.at(2)+interval '20 minutes','[)'))$$,
 'P0001','slot_unavailable','a new service cannot overlap the van departure');
select throws_ok($$insert into public.shifts(household_id,provider_id,period,rate_cents,status)
 values(pg_temp.id('house'),tests.uid('provider_c'),tstzrange(pg_temp.at(2)+interval '5 minutes',pg_temp.at(2)+interval '20 minutes','[)'),10000,'assigned')$$,
 'P0001','slot_unavailable','a new care shift cannot overlap the van departure');
select lives_ok($$select pg_temp.busy(tests.uid('provider_c'),pg_temp.at(3),20)$$,'a free-time ride can be accepted');
select lives_ok($$insert into public.bookings(provider_id,client_id,occupation_slug,household_id,period,price_cents,status,origin)
 values(tests.uid('provider_c'),tests.uid('client_a'),'t-reparo',pg_temp.id('house'),tstzrange(pg_temp.at(4),pg_temp.at(4)+interval '20 minutes','[)'),10000,'accepted','platform')$$,
 'a free-time service can be accepted');
select lives_ok($$insert into public.shifts(household_id,provider_id,period,rate_cents,status)
 values(pg_temp.id('house'),tests.uid('provider_c'),tstzrange(pg_temp.at(5),pg_temp.at(5)+interval '20 minutes','[)'),10000,'assigned')$$,
 'a free-time care shift can be assigned');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_designate_shuttle_driver(pg_temp.id('ride-first'),tests.uid('provider_c'))$$,
 'P0001','driver_unavailable','van designation honors an accepted ride');
select throws_ok($$select public.admin_designate_shuttle_driver(pg_temp.id('service-first'),tests.uid('provider_c'))$$,
 'P0001','driver_unavailable','van designation honors an accepted service');
select throws_ok($$select public.admin_designate_shuttle_driver(pg_temp.id('care-first'),tests.uid('provider_c'))$$,
 'P0001','driver_unavailable','van designation honors an assigned care shift');
select tests.clear_authentication();

-- Releasing a designation removes the calendar hold; a departed van keeps its whole interval.
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_designate_shuttle_driver(pg_temp.id('one'),null)$$,'operation can withdraw the designation');
select tests.clear_authentication();
select is((select driver_slot from private.ride_shuttle_departures where id=pg_temp.id('one')),null::tstzrange,
 'withdrawn designation releases the calendar');
select lives_ok($$select pg_temp.busy(tests.uid('provider_c'),pg_temp.at(2)+interval '5 minutes',10)$$,
 'the released interval is available to a ride');
insert into private.ride_shuttle_departures(id,line_id,departs_at,seats_total,driver_id)
 values(pg_temp.id('departed'),pg_temp.id('line'),now()-interval '5 minutes',10,tests.uid('provider_c'));
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_mark_shuttle_departed(pg_temp.id('departed'))$$,'the van can depart in its scheduled interval');
select tests.clear_authentication();
select throws_ok($$select pg_temp.busy(tests.uid('provider_c'),now()+interval '5 minutes',10)$$,
 'P0001','driver_unavailable','marking the van departed does not release the remaining journey time');

select * from finish();
rollback;
