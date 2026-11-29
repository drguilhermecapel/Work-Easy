-- PAR-501: a bounded invitation can carry measured points without giving the payer
-- the recipient's route. All users, measurements and releases below are transaction fixtures.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('backup_211a');
insert into public.admins(user_id) values(tests.uid('backup_211a'));
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
create temp table t(k text primary key,data jsonb);
grant all on t to authenticated;
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('211a:'||p)::uuid$$;
create function pg_temp.data(p text) returns jsonb language sql stable as $$select data from t where k=p$$;
create function pg_temp.id(p text) returns uuid language sql stable as $$select (data->>'id')::uuid from t where k=p$$;
create function pg_temp.token(p text) returns text language sql stable as $$select data->>'token' from t where k=p$$;
create function pg_temp.trip(p text) returns jsonb language sql immutable as $$
 select jsonb_build_array(jsonb_build_object('origin','Saúde','destination','Jabaquara','payer','passenger','route_id',pg_temp.key(p)))$$;
grant execute on function pg_temp.key(text),pg_temp.data(text),pg_temp.id(text),pg_temp.token(text),pg_temp.trip(text) to authenticated;
insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by,online)
 values(tests.uid('provider_c'),'simulation','sedan','approved',private.sp_date(now())+3,tests.uid('admin'),true);
insert into private.ride_driver_credentials(driver_id,vehicle_identifier,vehicle_category,driver_document_ref,vehicle_document_ref,insurance_ref,
 driver_until,vehicle_until,insurance_until,inspected_by)
 values(tests.uid('provider_c'),'TEST-211A','sedan','DOC-211A','VEI-211A','SEG-211A',current_date+3,current_date+3,current_date+3,tests.uid('admin'));
insert into private.ride_vehicle_capacity(driver_id,vehicle,document_ref,seats,valid_until)
 values(tests.uid('provider_c'),'sedan','TEST-211A',3,now()+interval '1 day');
insert into private.ride_driver_shifts(driver_id,area,period)
 values(tests.uid('provider_c'),'Saúde',tstzrange(now()-interval '5 minutes',now()+interval '3 hours'));
insert into private.ride_assist_capabilities values(tests.uid('provider_c'),'TEST-211A','boarding','CURSO-211A','VIST-211A',now()+interval '1 day');
insert into private.ride_class_policies(environment,area,code,label,surcharge_cents,seats,valid_until,evidence_ref)
 values('simulation','Saúde','ordinary','Automóvel de ensaio',0,3,now()+interval '1 day','TEST-211A');
insert into private.ride_pilot(id,period,approved_ref,budget_cents)
 values(pg_temp.key('pilot'),tstzrange(now()-interval '1 hour',now()+interval '1 day'),'TEST-211A',1000000);
insert into private.ride_coverage(id,pilot,period,lead_id,backup_id)
 values(pg_temp.key('roster'),pg_temp.key('pilot'),tstzrange(now()-interval '1 hour',now()+interval '1 day'),tests.uid('admin'),tests.uid('backup_211a'));
insert into private.ride_support_channels values(pg_temp.key('roster'),'email','plantao@example.test','Equipe fictícia','TEST-211A');
insert into private.ride_method_releases(environment,origin,destination,method,evidence_ref,validity)
 values('simulation','Saúde','Jabaquara','pix','TEST-211A',tstzrange(now()-interval '1 day',now()+interval '1 day'));
-- Source geometry is already authenticated by a reviewer. Delegation must not extend its lifetime.
insert into private.ride_route_cases(id,environment,request_key,creator_id,passenger_id,origin_area,destination_area,status,reviewer_id,meters,minutes,source_ref,valid_until)
 select pg_temp.key(k),'simulation',pg_temp.key(k),tests.uid('client_a'),tests.uid('client_a'),'Saúde','Jabaquara','verified',tests.uid('admin'),2000,12,'TEST-211A',now()+interval '20 minutes'
 from unnest(array['route','route_reprice','route_expired','route_gate','route_assist']) k;
insert into private.ride_route_points(route_id,origin,destination,initial_digest,delete_by,stops,instruction,geometry)
 select pg_temp.key(k),'{"label":"Embarque 211A, 21","lat":-23.60,"lng":-46.64}',
 '{"label":"Destino 211A, 35","lat":-23.61,"lng":-46.65}',sha256(convert_to(k,'UTF8')),now()+interval '1 day',
 '[{"label":"Parada 211A","lat":-23.605,"lng":-46.645}]','Entrada lateral',
 '{"type":"LineString","coordinates":[[-46.64,-23.60],[-46.645,-23.605],[-46.65,-23.61]]}'
 from unnest(array['route','route_reprice','route_expired','route_gate','route_assist']) k;
select tests.authenticate_as('client_a');
select public.ride_choose_class(pg_temp.key(k),'ordinary',null)
 from unnest(array['route','route_reprice','route_expired','route_gate','route_assist']) k;
insert into t values('q',public.ride_quote(pg_temp.key('q'),null,null,pg_temp.trip('route')));
insert into t values('invite',public.ride_invite_rider(pg_temp.id('q'),'client_b@test.local',60,'Portão azul',pg_temp.key('invite')));
select is(public.ride_rider_invite(pg_temp.token('invite')),null::jsonb,'payer cannot read the recipient preview');
select tests.clear_authentication();
select is((pg_temp.data('invite')->>'expires_at')::timestamptz,(select valid_until from private.ride_route_cases where id=pg_temp.key('route')),
 'invitation is bounded by the measurement, not its requested 60-minute lifetime');
select is((select count(*) from private.ride_rider_invite_routes where invite_id=pg_temp.key('invite')),1::bigint,'one private source reference per measured leg');
update private.ride_route_preferences set label='Changed after invitation' where route_id=pg_temp.key('route');
select tests.authenticate_as('provider_b');
select is(public.ride_rider_invite(pg_temp.token('invite')),null::jsonb,'wrong confirmed account sees no precise point');
select throws_ok($$select public.ride_answer_rider_invite(pg_temp.token('invite'),true,gen_random_uuid())$$,'P0001','ride_invite_unavailable','wrong account cannot accept');
select tests.authenticate_as('client_b');
select is(public.ride_rider_invite(pg_temp.token('invite'))#>>'{legs,0,route,origin,label}','Embarque 211A, 21','recipient previews exact pickup');
select is(public.ride_rider_invite(pg_temp.token('invite'))#>>'{legs,0,route,destination,label}','Destino 211A, 35','recipient previews exact destination');
select is(public.ride_rider_invite(pg_temp.token('invite'))#>>'{legs,0,route,stops,0,label}','Parada 211A','recipient previews ordered stops');
select ok(not(public.ride_rider_invite(pg_temp.token('invite'))::text ~ 'cents|sponsor|client_a|route_id'),'preview omits price, payer identity and source identifiers');
select throws_ok($$select * from private.ride_rider_invite_routes$$,'42501',null,'no direct source mapping reads');
select throws_ok($$select private.ride_copy_invited_routes(pg_temp.key('invite'))$$,'42501',null,'copy capability is not a public RPC');
insert into t values('accepted',public.ride_answer_rider_invite(pg_temp.token('invite'),true,pg_temp.key('accept')));
select is(public.ride_answer_rider_invite(pg_temp.token('invite'),true,gen_random_uuid()),pg_temp.data('accepted'),'retry returns the same result without another route or ride');
select tests.clear_authentication();
insert into t select 'leg',jsonb_build_object('id',l.id,'route',l.route_case_id) from public.ride_legs l where l.ride_id=(pg_temp.data('accepted')->>'ride_id')::uuid;
select isnt((pg_temp.data('leg')->>'route')::uuid,pg_temp.key('route'),'recipient owns a different route identifier');
select is((select passenger_id from private.ride_route_cases where id=(pg_temp.data('leg')->>'route')::uuid),tests.uid('client_b'),'new route belongs to the rider');
select is((select passenger_id from private.ride_route_cases where id=pg_temp.key('route')),tests.uid('client_a'),'original measurement ownership is unchanged');
select is((select label from private.ride_route_preferences where route_id=(pg_temp.data('leg')->>'route')::uuid),'Automóvel de ensaio','class is the snapshot agreed at invitation');
select is((select geometry from private.ride_route_points where route_id=(pg_temp.data('leg')->>'route')::uuid),
 (select geometry from private.ride_route_points where route_id=pg_temp.key('route')),'measurement preserves the verified geometry');
select is((select payer_id from public.ride_legs where id=pg_temp.id('leg')),tests.uid('client_a'),'single-use mandate keeps original payer');
select is((select count(*) from private.ride_route_cases where passenger_id=tests.uid('client_b')),1::bigint,'accept retries created one copy');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_route_detail((pg_temp.data('leg')->>'route')::uuid)$$,'P0001','not_allowed','payer cannot read recipient route geometry');
select throws_ok($$select public.ride_navigation_data(pg_temp.id('leg'))$$,'P0001','not_allowed','payer cannot inspect navigation');
select tests.authenticate_as('client_b');
select is(public.ride_route_detail((pg_temp.data('leg')->>'route')::uuid)->>'instruction','Entrada lateral','rider retains authorized pickup instruction');

-- A price above the bounded authorization rolls back the copied route as well as quote and mandate.
select tests.authenticate_as('client_a');
insert into t values('q_reprice',public.ride_quote(pg_temp.key('q_reprice'),null,null,pg_temp.trip('route_reprice')));
insert into t values('reprice',public.ride_invite_rider(pg_temp.id('q_reprice'),'client_b@test.local',15,null,pg_temp.key('reprice')));
select tests.clear_authentication();
update private.ride_rider_invites set ceiling_cents=1 where id=pg_temp.key('reprice');
select tests.authenticate_as('client_b');
select is(public.ride_answer_rider_invite(pg_temp.token('reprice'),true,pg_temp.key('accept_reprice'))->>'status','reprice','changed price closes invitation without a charge');
select tests.clear_authentication();
select is((select count(*) from private.ride_route_cases where passenger_id=tests.uid('client_b')),1::bigint,'reprice leaves no copied route');
select is((select count(*) from private.ride_quotes where actor_id=tests.uid('client_b')),1::bigint,'reprice leaves no quote');
select is((select count(*) from private.ride_payer_mandates where rider_id=tests.uid('client_b')),1::bigint,'reprice leaves no mandate');

-- Source expiry and a closed region remain hard failures, including after preview.
select tests.authenticate_as('client_a');
insert into t values('q_expired',public.ride_quote(pg_temp.key('q_expired'),null,null,pg_temp.trip('route_expired')));
insert into t values('expired',public.ride_invite_rider(pg_temp.id('q_expired'),'client_b@test.local',15,null,pg_temp.key('expired')));
insert into t values('q_gate',public.ride_quote(pg_temp.key('q_gate'),null,null,pg_temp.trip('route_gate')));
insert into t values('gate',public.ride_invite_rider(pg_temp.id('q_gate'),'client_b@test.local',15,null,pg_temp.key('gate')));
select tests.clear_authentication();
update private.ride_route_points set delete_by=now()-interval '1 minute' where route_id=pg_temp.key('route_expired');
select tests.authenticate_as('client_b');
select is(public.ride_rider_invite(pg_temp.token('expired'))#>'{legs,0,route}','null'::jsonb,'expired precise data is not shown');
select throws_ok($$select public.ride_answer_rider_invite(pg_temp.token('expired'),true,pg_temp.key('accept_expired'))$$,'P0001','route_unavailable','expired source cannot become a trip');
select tests.clear_authentication();
update private.ride_party_rules set enabled=false where environment='simulation' and capability='delegated_ride' and area='Jabaquara';
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_answer_rider_invite(pg_temp.token('gate'),true,pg_temp.key('accept_gate'))$$,'P0001','ride_feature_disabled','delegation gate is rechecked at acceptance');
select tests.clear_authentication();
update private.ride_party_rules set enabled=true where environment='simulation' and capability='delegated_ride' and area='Jabaquara';
select is((select count(*) from private.ride_route_cases where passenger_id=tests.uid('client_b')),1::bigint,'failed gate leaves no cloned geometry');

-- Assistance is recotated for the rider through the same modality and equipment rules.
select tests.authenticate_as('client_a');
insert into t values('q_assist',public.ride_quote_accessible(pg_temp.key('q_assist'),null,null,pg_temp.trip('route_assist'),'boarding',false));
insert into t values('assist',public.ride_invite_rider(pg_temp.id('q_assist'),'client_b@test.local',15,null,pg_temp.key('assist')));
select tests.authenticate_as('client_b');
select is(public.ride_rider_invite(pg_temp.token('assist'))->>'assistance','boarding','recipient sees the requested functional assistance');
select tests.clear_authentication();
update private.ride_assist_capabilities set until_at=now()-interval '1 minute' where driver_id=tests.uid('provider_c');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_answer_rider_invite(pg_temp.token('assist'),true,pg_temp.key('accept_assist'))$$,'P0001','ride_assistance_unavailable','expired assistance never silently becomes an ordinary ride');
select tests.clear_authentication();
update private.ride_assist_capabilities set until_at=now()+interval '1 day' where driver_id=tests.uid('provider_c');
select tests.authenticate_as('client_b');
insert into t values('assisted',public.ride_answer_rider_invite(pg_temp.token('assist'),true,pg_temp.key('accept_assist')));
select tests.clear_authentication();
select is((select a.assistance from private.ride_access_quotes a where a.quote_id=(pg_temp.data('assisted')->>'quote_id')::uuid),'boarding','accepted quote preserves assistance');
select is((select a.owner_id from private.ride_access_quotes a where a.quote_id=(pg_temp.data('assisted')->>'quote_id')::uuid),tests.uid('client_b'),'assistance belongs to the actual rider');
select ok(exists(select from private.ride_leg_modes m join public.ride_legs l on l.id=m.leg_id where l.ride_id=(pg_temp.data('assisted')->>'ride_id')::uuid and m.modality='assist'),'accepted leg keeps the assistance modality guard');
select ok(not exists(select from private.ride_network where environment='live' and (module_enabled or quote_enabled or dispatch_enabled or monetization_enabled)),'no live authorization was created');
select ok((select relrowsecurity from pg_class where oid='private.ride_rider_invite_routes'::regclass),'new private table has RLS');
select ok(not has_function_privilege('anon','private.ride_copy_invited_routes(uuid)','execute') and
 not has_function_privilege('authenticated','private.ride_copy_invited_routes(uuid)','execute') and
 not has_function_privilege('service_role','private.ride_copy_invited_routes(uuid)','execute'),'private copying cannot be called through API roles');
select * from finish();
rollback;
