-- Rides: an older invite does not undo a later decision, money counts when it is paid, and who took part in a trip leaves its
-- money to another administrator. Fictitious data.
begin;
select plan(158);
select tests.setup_fixture();
select tests.create_user('admin_b');
insert into public.admins(user_id) values (tests.uid('admin_b'));
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';

create temp table kept(k text primary key, v text);
grant select on kept to authenticated,service_role;
create function pg_temp.txt(p text) returns text language sql stable as $$select v from kept where k=p$$;
create function pg_temp.id(p text) returns uuid language sql stable as $$select case when v like '________-____-____-____-____________' then v::uuid end from kept where k=p$$;
create function pg_temp.sign_in(p_who text) returns void language plpgsql as $$
begin if p_who='service' then perform tests.authenticate_service(); else perform tests.authenticate_as(p_who); end if; end $$;
-- What the app answers to a person, or the code of the refusal. The answer counts and stays.
create function pg_temp.act(p_who text, p_call text) returns text language plpgsql as $$
declare r text;
begin
  perform pg_temp.sign_in(p_who);
  execute 'select ('||p_call||')::text' into r;
  perform tests.clear_authentication();
  return r;
exception when others then return sqlerrm; end $$;
-- The same question, and nothing of it stays.
create function pg_temp.would(p_who text, p_call text) returns text language plpgsql as $$
declare r text;
begin
  perform pg_temp.sign_in(p_who);
  execute 'select ('||p_call||')::text' into r;
  raise exception using errcode='T0001', message=coalesce(r,'null');
exception when others then return sqlerrm; end $$;
-- Acts, and keeps the answer (an id, a token) under a name.
create function pg_temp.keep(p_name text, p_who text, p_call text) returns void language sql as $$
  insert into kept values (p_name, pg_temp.act(p_who, p_call)) $$;
grant execute on function pg_temp.txt(text), pg_temp.id(text) to authenticated,service_role;

-- 1. Accounts: an invite gives what its author can still give, and not to who left after it ----------------------------------
select pg_temp.keep('family','client_a',$$public.ride_create_family('Casa A',20000,'pix',gen_random_uuid())$$);
select pg_temp.keep('family '||n,'client_a',$$public.ride_invite_member(pg_temp.id('family'),'client_b@test.local','member',10080,gen_random_uuid())->>'token'$$)
  from generate_series(1,3) n;
update private.ride_account_invites set created_at=now()-interval '3 hours' where account_id=pg_temp.id('family');
select is(pg_temp.act('client_b',$$public.ride_join_account(pg_temp.txt('family 1'),true)$$),'accepted','a person enters the family with one of the invites');
select pg_temp.act('client_a',$$public.ride_set_member_limit(pg_temp.id('family'),tests.uid('client_b'),1000)$$);
select is(pg_temp.act('client_a',$$public.ride_remove_member(pg_temp.id('family'),tests.uid('client_b'),gen_random_uuid())$$),'true','and the owner takes them out');
select is(pg_temp.act('client_b',$$public.ride_join_account(pg_temp.txt('family 2'),true)$$),'ride_invite_unavailable',
  'an invite issued before the exit does not bring the person back');
select results_eq($$select m.status,(select count(*)::int from private.ride_payer_mandates d where d.account_id=m.account_id and d.rider_id=m.member_id and d.status='active')
    from private.ride_account_members m where m.account_id=pg_temp.id('family') and m.member_id=tests.uid('client_b')$$,
  $$values ('removed',0)$$,'the person stays out, and the family pays none of their trips');
select is(pg_temp.act('client_b',$$public.ride_join_account(pg_temp.txt('family 3'),false)$$),'declined','the older invite can still be declined');
update private.ride_account_members set removed_at=now()-interval '1 hour' where account_id=pg_temp.id('family') and member_id=tests.uid('client_b');
select pg_temp.keep('family again','client_a',$$public.ride_invite_member(pg_temp.id('family'),'client_b@test.local','member',60,gen_random_uuid())->>'token'$$);
select is(pg_temp.act('client_b',$$public.ride_join_account(pg_temp.txt('family again'),true)$$),'accepted','an invite issued after the exit brings the person back');
select is(pg_temp.act('client_b',$$public.ride_join_account(pg_temp.txt('family again'),true)$$),'accepted','and the repeated answer gets the same reply');
select pg_temp.keep('family d','client_a',$$public.ride_invite_member(pg_temp.id('family'),'provider_d@test.local','member',10080,gen_random_uuid())->>'token'$$);
update private.ride_account_invites set created_at=now()-interval '6 days' where token_hash=sha256(convert_to(pg_temp.txt('family d'),'UTF8'));
select is(pg_temp.act('provider_d',$$public.ride_join_account(pg_temp.txt('family d'),true)$$),'accepted','who never was a member uses an invite of six days ago');

select pg_temp.keep('org','client_a',$$public.ride_create_organization('Empresa A',gen_random_uuid())$$);
select pg_temp.keep('fleet','client_a',$$public.ride_create_fleet('Frota A',gen_random_uuid())$$);
select pg_temp.act('admin',format($$public.admin_verify_ride_account(pg_temp.id(%L),'contrato ficticio',now()+interval '30 days')$$,a)) from unnest('{org,fleet}'::text[]) a;
select pg_temp.keep(a||' b','client_a',format($$public.ride_invite_member(pg_temp.id(%L),'client_b@test.local','manager',10080,gen_random_uuid())->>'token'$$,a))
  from unnest('{org,fleet}'::text[]) a;
select pg_temp.act('client_b',format($$public.ride_join_account(pg_temp.txt(%L),true)$$,a||' b')) from unnest('{org,fleet}'::text[]) a;
select pg_temp.act('client_a',format($$public.ride_set_account_admin(pg_temp.id(%L),tests.uid('client_b'),true)$$,a)) from unnest('{org,fleet}'::text[]) a;
select pg_temp.keep(a||' '||r,'client_b',format($$public.ride_invite_member(pg_temp.id(%L),%L,%L,10080,gen_random_uuid())->>'token'$$,a,e||'@test.local',r))
  from (values ('org','provider_d','approver'),('org','provider_e','member'),('fleet','provider_d','manager'),('fleet','provider_e','fleet_driver')) x(a,e,r);
select pg_temp.act('client_a',$$public.ride_set_member_role(pg_temp.id('org'),tests.uid('client_b'),'manager',null)$$);
select pg_temp.act('client_a',$$public.ride_set_account_admin(pg_temp.id('fleet'),tests.uid('client_b'),false)$$);
select is(pg_temp.act('provider_d',$$public.ride_join_account(pg_temp.txt('org approver'),true)$$),'ride_invite_unavailable',
  'an invite for an approver needs its author to be an administrator when it is answered');
select is(pg_temp.act('provider_e',$$public.ride_join_account(pg_temp.txt('org member'),true)$$),'accepted','the invite for a member, which a manager also issues, goes on');
select is(pg_temp.act('provider_d',$$public.ride_join_account(pg_temp.txt('fleet manager'),true)$$),'ride_invite_unavailable','the same for the manager of a fleet');
select is(pg_temp.act('provider_e',$$public.ride_join_account(pg_temp.txt('fleet fleet_driver'),true)$$),'accepted','and for its drivers, whom a manager invites');

-- 2. Companions: the last decision of the person is the one in force ---------------------------------------------------------
create function pg_temp.invite(p_name text, p_owner text, p_companion text, p_notices text) returns void language sql as $$
  select pg_temp.keep(p_name,p_owner,format($q$public.ride_invite_companion(%L,%L::text[],false,10080,gen_random_uuid())->>'token'$q$,p_companion||'@test.local',p_notices)) $$;
create function pg_temp.answer(p_who text, p_name text, p_yes boolean default true) returns text language sql as $$
  select pg_temp.act(p_who,format($q$public.ride_answer_companion(pg_temp.txt(%L),%L::boolean)$q$,p_name,p_yes)) $$;
create function pg_temp.notices(p_owner text, p_companion text) returns text language sql as $$
  select status||': '||array_to_string(notices,',') from private.ride_companions where owner_id=tests.uid(p_owner) and companion_id=tests.uid(p_companion) $$;
create function pg_temp.age_invites(p_owner text, p_age interval) returns void language sql as $$
  update private.ride_companion_invites set created_at=now()-p_age where owner_id=tests.uid(p_owner) and created_at=now() $$;
select pg_temp.invite('link 1','client_a','client_b','{requested,accepted,boarded,completed}');
select pg_temp.invite('link 2','client_a','client_b','{requested,accepted,boarded,completed}');
select pg_temp.invite('link 3','client_a','provider_d','{requested,accepted}');
select pg_temp.age_invites('client_a','2 days');
select is(pg_temp.answer('client_b','link 1'),'accepted','a companion accepts one of the invites');
select is(pg_temp.act('client_a',$$public.ride_revoke_companion(tests.uid('client_b'))$$),'true','and the person ends the link');
select is(pg_temp.answer('client_b','link 2'),'ride_invite_unavailable','an invite older than the end does not make the link again');
update private.ride_companions set revoked_at=now()-interval '25 hours' where owner_id=tests.uid('client_a') and companion_id=tests.uid('client_b');
select private.purge_ride_parties();
select is(pg_temp.answer('client_b','link 2'),'ride_invite_unavailable','nor after the daily cleaning, while that invite is open');
select is(pg_temp.answer('provider_d','link 3'),'accepted','the invite of another companion goes on');
select pg_temp.invite('link 4','client_a','client_b','{requested,accepted}');
select is(pg_temp.answer('client_b','link 4'),'accepted','an invite written after the end makes the link again');
select is(pg_temp.act('client_b',$$public.ride_revoke_companion(tests.uid('client_a'))$$),'true','the companion may leave too');
update private.ride_companions set revoked_at=now()-interval '25 hours' where owner_id=tests.uid('client_a') and companion_id=tests.uid('client_b');
update private.ride_companion_invites set expires_at=now()-interval '1 minute' where owner_id=tests.uid('client_a') and status='pending';
select pg_temp.invite('link 5','client_a','provider_e','{requested}');
select pg_temp.invite('link of another','provider_c','provider_e','{requested}');
select pg_temp.age_invites('provider_c','2 days');
select private.purge_ride_parties();
select is((select count(*)::int from private.ride_companions where owner_id=tests.uid('client_a') and companion_id=tests.uid('client_b')),0,
  'without an older invite of that person open, the ended link leaves in 24 hours');

select pg_temp.invite('terms 0','provider_a','provider_b','{requested}');
select pg_temp.age_invites('provider_a','4 hours');
select pg_temp.invite('terms 1','provider_a','provider_b','{completed}');
select pg_temp.age_invites('provider_a','3 hours');
select pg_temp.invite('terms between','provider_a','provider_b','{requested}');
select pg_temp.age_invites('provider_a','150 minutes');
select pg_temp.invite('terms 2','provider_a','provider_b','{requested,accepted,boarded,completed}');
select pg_temp.invite('terms 3','provider_a','provider_b','{requested,accepted,boarded,completed}');
select pg_temp.age_invites('provider_a','2 hours');
select is(pg_temp.answer('provider_b','terms 1')||' '||pg_temp.answer('provider_b','terms 0'),'accepted ride_invite_unavailable','an invite older than the one accepted does not take its place');
select is(pg_temp.answer('provider_b','terms 1')||' '||pg_temp.answer('provider_b','terms 2'),'accepted accepted','a second invite, answered later, corrects the first');
select is(pg_temp.answer('provider_b','terms between'),'ride_invite_unavailable','and one older than the second does not take the place of it');
select is(pg_temp.notices('provider_a','provider_b'),'active: accepted,boarded,completed,requested','and its notices are the ones in force');
select is(pg_temp.act('provider_a',$$public.ride_set_companion(tests.uid('provider_b'),'{completed}',false)$$),'true','the person reduces the notices');
select is(pg_temp.answer('provider_b','terms 3'),'ride_invite_unavailable','an invite older than the change does not bring them back');
select is(pg_temp.notices('provider_a','provider_b'),'active: completed','the companion goes on with what the person left');
select pg_temp.invite('terms 4','provider_a','provider_b','{accepted,completed}');
select is(pg_temp.answer('provider_b','terms 4')||' '||pg_temp.notices('provider_a','provider_b'),'accepted active: accepted,completed','a new invite of the person changes them again');
-- Two sessions at the same time do not fit in this file, so this keeps the definition itself, without its comments
select ok(regexp_replace(pg_get_functiondef('public.ride_answer_companion(text,boolean)'::regprocedure),'--[^\n]*','','g')
  ~ 'from private\.ride_companions where owner_id=i\.owner_id and companion_id=me for update;\s*if not private\.ride_party_allowed','the link is locked before its end and its terms are read');

-- 3. Fleets: what the fleet had until the exit, or ceded, stays with it ------------------------------------------------------
insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by,online)
  values (tests.uid('provider_c'),'simulation','sedan','approved',private.sp_date(now())+30,tests.uid('admin'),true);
insert into private.ride_vehicle_capacity(driver_id,vehicle,document_ref,seats,tools,accessible,valid_until)
  values (tests.uid('provider_c'),'sedan','CARRO-PROPRIO',4,false,false,now()+interval '60 days');
select pg_temp.keep('ride','client_b',$$public.ride_consent((public.ride_quote(gen_random_uuid(),null,null,'[{"origin":"Saúde","destination":"Jabaquara","payer":"passenger"}]')->>'id')::uuid,true)->>'ride_id'$$);
create function pg_temp.may_serve() returns boolean language sql as $$
  select private.ride_offer_eligible(tests.uid('provider_c'),l) from public.ride_legs l where l.ride_id=pg_temp.id('ride') $$;
create function pg_temp.drives(p_car text) returns void language sql as $$
  update private.ride_vehicle_capacity set document_ref=p_car where driver_id=tests.uid('provider_c') $$;
create function pg_temp.register_car(p_name text, p_car text) returns void language sql as $$
  select pg_temp.keep(p_name,'client_a',format($q$public.ride_fleet_save_vehicle(pg_temp.id('fleet'),%L,'sedan','x','x','x',current_date+60,current_date+60,current_date+60)$q$,p_car)) $$;
select ok(pg_temp.may_serve(),'a driver with their own car receives the trip');
select pg_temp.register_car('fleet car','CARRO-DA-FROTA');
select pg_temp.keep('fleet c','client_a',$$public.ride_invite_member(pg_temp.id('fleet'),'provider_c@test.local','fleet_driver',60,gen_random_uuid())->>'token'$$);
select is(pg_temp.act('provider_c',$$public.ride_join_account(pg_temp.txt('fleet c'),true)$$),'accepted','the driver enters a fleet');
select ok(not pg_temp.may_serve(),'and there only drives what it cedes');
select is(pg_temp.act('provider_c',$$public.ride_remove_member(pg_temp.id('fleet'),tests.uid('provider_c'),gen_random_uuid())$$),'true','then leaves');
update private.ride_fleet_vehicles set created_at=now()-interval '10 days' where account_id=pg_temp.id('fleet');
update private.ride_account_members set joined_at=now()-interval '9 days',removed_at=now()-interval '2 days' where account_id=pg_temp.id('fleet') and member_id=tests.uid('provider_c');
select ok(pg_temp.may_serve(),'with their own car the driver works alone again');
select pg_temp.register_car('late car','CARRO-PROPRIO');
select ok(pg_temp.may_serve(),'a car the fleet registers after the exit says nothing about who left');
select pg_temp.drives('CARRO-DA-FROTA');
select ok(not pg_temp.may_serve(),'a car the fleet already had stays with the fleet');
delete from private.ride_account_members where account_id=pg_temp.id('fleet') and member_id=tests.uid('provider_c');
insert into private.ride_fleet_assignments(id,account_id,vehicle_id,driver_id,cession_ref,beneficiary,period,created_by,request_hash,status,created_at,ended_at)
  values (gen_random_uuid(),pg_temp.id('fleet'),pg_temp.id('fleet car'),tests.uid('provider_c'),'cessao ficticia','fleet',
    tstzrange(now()-interval '9 days',now()-interval '3 days','[)'),tests.uid('client_a'),'\x00','ended',now()-interval '9 days',now()-interval '3 days');
select ok(not pg_temp.may_serve(),'and so does a car ceded once, when the register of the member is gone');
select pg_temp.register_car('other car','CARRO-DOIS');
update private.ride_fleet_vehicles set created_at=now()-interval '5 days' where id=pg_temp.id('other car');
select pg_temp.drives('CARRO-DOIS');
select ok(not pg_temp.may_serve(),'and another car the fleet already had when that cession ended');
update private.ride_fleet_assignments set status='approved',ended_at=null,reviewed_by=tests.uid('admin'),review_ref='TESTE',reviewed_at=now()-interval '4 days' where driver_id=tests.uid('provider_c');
select ok(not pg_temp.may_serve(),'or, when nobody ended it, when it was approved');
select pg_temp.drives('CARRO-PROPRIO');
select ok(pg_temp.may_serve(),'while the car registered after the end of that cession is still the driver''s');

-- 4. Shared trips: a block keeps two people apart, and a restriction counts for a car without a driver and a rental too -----
create function pg_temp.at(n int, h text) returns timestamptz language sql stable as $$
  select ((now() at time zone 'America/Sao_Paulo')::date+n+h::time) at time zone 'America/Sao_Paulo' $$;
grant execute on function pg_temp.at(int,text) to authenticated;
create function pg_temp.share(p_name text, p_who text, p_from text, n int, h text) returns void language sql as $$
  select pg_temp.keep(p_name,p_who,format($q$public.ride_pool_request('shared',%L,'Jabaquara',pg_temp.at(%s,%L),1,10,null,3000,gen_random_uuid())->>'id'$q$,p_from,n,h)) $$;
create function pg_temp.reply(p_who text, p_name text, p_yes boolean default true) returns text language sql as $$
  select pg_temp.act(p_who,format($q$public.ride_pool_answer(pg_temp.id(%L),%L::boolean,gen_random_uuid())->>'state'$q$,p_name,p_yes)) $$;
create function pg_temp.leave(p_who text, p_name text) returns text language sql as $$
  select pg_temp.act(p_who,format($q$public.ride_pool_withdraw(pg_temp.id(%L),gen_random_uuid())->>'state'$q$,p_name)) $$;
create function pg_temp.together(a text, b text) returns boolean language sql as $$
  select count(trip_id)=2 and count(distinct trip_id)=1 from private.ride_pool_requests where id in (pg_temp.id(a),pg_temp.id(b)) $$;
insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by,online)
  values (tests.uid('provider_b'),'simulation','sedan','approved',private.sp_date(now())+30,tests.uid('admin'),true);
select pg_temp.keep('met','client_a',$$public.ride_consent((public.ride_quote(gen_random_uuid(),null,null,'[{"origin":"Saúde","destination":"Jabaquara","payer":"passenger"}]')->>'id')::uuid,true)->>'ride_id'$$);
insert into kept select 'met leg',id::text from public.ride_legs where ride_id=pg_temp.id('met');
select is(pg_temp.act('provider_b',$$public.ride_accept_offer(pg_temp.id('met leg'),gen_random_uuid()) is not null$$),'true','two people meet in a trip');
select pg_temp.share('early a','client_a','Vila Mariana',3,'10:00');
select pg_temp.share('early b','provider_b','Saúde',3,'10:15');
select ok(pg_temp.together('early a','early b'),'without a block they are offered the same shared trip');
select is(pg_temp.act('client_a',$$public.ride_block_pair(pg_temp.id('met leg'),true)$$),'true','one of them blocks the other before answering');
select is(pg_temp.would('client_a',$$public.ride_pool_answer(pg_temp.id('early a'),true,gen_random_uuid())->>'state'$$),'ride_pool_closed','the offer with the blocked person is not accepted any more');
select is(pg_temp.reply('client_a','early a',false),'declined','it can be declined');
select is(pg_temp.reply('provider_b','early b'),'accepted','and the other one follows, alone in the trip');
select pg_temp.leave('provider_b','early b');
select pg_temp.share('late a','client_a','Vila Mariana',2,'10:00');
select pg_temp.share('late b','provider_b','Saúde',2,'10:15');
select ok(not pg_temp.together('late a','late b'),'a new request does not put the pair in the same trip');
select is(pg_temp.would('provider_b',$$(select r->>'state'||' '||(r->>'reason') from jsonb_array_elements(public.ride_pool_board()->'my_requests') r where r->>'id'=pg_temp.txt('late b'))$$),
  'waiting no_match','the person reads the ordinary answer, which does not speak of a block');
select pg_temp.leave('provider_b','late b');
select pg_temp.share('late d','provider_d','Saúde',2,'10:15');
select ok(pg_temp.together('late a','late d'),'a third person, without a block, is grouped as always');
select is(pg_temp.reply('client_a','late a'),'accepted','and the first one accepts');
select pg_temp.leave('provider_d','late d');
select pg_temp.share('last b','provider_b','Saúde',2,'10:15');
select ok(not pg_temp.together('late a','last b'),'who asks later does not enter a trip where the other one already is');
select pg_temp.leave('provider_b','last b');
select pg_temp.share('last d','provider_d','Saúde',2,'10:15');
select ok(pg_temp.together('late a','last d'),'while the third person does');
select pg_temp.leave('provider_d','last d');
select pg_temp.leave('client_a','late a');
select pg_temp.share('gone b','provider_b','Vila Mariana',6,'10:00');
select pg_temp.share('stay d','provider_d','Saúde',6,'10:15');
select pg_temp.reply('provider_d','stay d');
select pg_temp.leave('provider_b','gone b');
select pg_temp.share('new a','client_a','Vila Mariana',6,'10:00');
select ok(pg_temp.together('new a','stay d'),'and a blocked person who already left the trip does not keep the other one out');
select pg_temp.leave('client_a','new a'), pg_temp.leave('provider_d','stay d');
-- a restriction, decided by the operation in a case of that trip
select pg_temp.share('next b','provider_b','Vila Mariana',4,'10:00');
select pg_temp.share('next d','provider_d','Saúde',4,'10:15');
select ok(pg_temp.together('next b','next d'),'two people are offered a shared trip');
insert into private.ride_pilot(id,period,approved_ref,budget_cents) values (md5('pilot')::uuid,tstzrange(now()-interval '1 hour',now()+interval '1 day'),'TESTE',10000);
insert into private.ride_coverage(id,pilot,period,lead_id,backup_id)
  values (md5('coverage')::uuid,md5('pilot')::uuid,tstzrange(now()-interval '1 hour',now()+interval '1 day'),tests.uid('admin'),tests.uid('admin_b'));
insert into private.ride_support_channels values (md5('coverage')::uuid,'email','equipe@example.test','Equipe ficticia','TESTE');
update private.ride_av_zones set open_from=null,open_until=null where environment='simulation';
insert into private.ride_rental_offers(id,environment,partner_id,vehicle_class,pickup_area,return_area,period,min_licence_years,price_cents,deposit_cents,fuel_rule,coverage,units,enabled)
  select md5('offer')::uuid,'simulation',p.id,'compact','Saúde','Saúde',tstzrange(now()+interval '1 day',now()+interval '3 days','[)'),2,20000,50000,'full_to_full','basic',4,true
    from private.ride_rental_partners p where p.environment='simulation' limit 1;
insert into private.ride_rental_offers(id,environment,partner_id,vehicle_class,pickup_area,return_area,period,min_licence_years,price_cents,deposit_cents,fuel_rule,coverage,units,enabled)
  select md5('offer today')::uuid,environment,partner_id,'compact','Saúde','Saúde',tstzrange(now()+interval '1 hour',now()+interval '9 hours','[)'),2,20000,50000,'full_to_full','basic',2,true
    from private.ride_rental_offers where id=md5('offer')::uuid;
-- What each of the two asked for before the restriction
select pg_temp.keep(p||' car',p,$$public.ride_av_request('Saúde','Vila Mariana',null,gen_random_uuid())->>'id'$$),
  pg_temp.keep(p||' rental',p,$$public.ride_book_rental(md5('offer')::uuid,5,gen_random_uuid())->>'id'$$),
  pg_temp.keep(p||' rental today',p,$$public.ride_book_rental(md5('offer today')::uuid,5,gen_random_uuid())->>'id'$$) from unnest('{provider_b,provider_e}'::text[]) p;
select pg_temp.act('admin',format($$public.admin_advance_ride_rental(pg_temp.id(%L),'confirm',gen_random_uuid())$$,p||' rental today')) from unnest('{provider_b,provider_e}'::text[]) p;
create function pg_temp.asked_before(p text) returns text language sql as $$
  select concat_ws(' ',pg_temp.would(p,format($q$public.ride_av_confirm(pg_temp.id(%L),true,gen_random_uuid())->>'state'$q$,p||' car')),
    pg_temp.would('admin',format($q$public.admin_advance_ride_rental(pg_temp.id(%L),'confirm',gen_random_uuid())->>'state'$q$,p||' rental')),
    pg_temp.would('admin',format($q$public.admin_advance_ride_rental(pg_temp.id(%L),'pickup',gen_random_uuid(),null,null,true)->>'state'$q$,p||' rental today'))) $$;
select is(pg_temp.asked_before('provider_b'),'confirmed confirmed picked_up','without a restriction, what a person asked for goes on');
select pg_temp.keep('case','client_a',$$public.ride_safety_case(pg_temp.id('met leg'),'harassment',gen_random_uuid())$$);
select pg_temp.act('admin',$$public.admin_ride_support_action(pg_temp.id('case'),'claim',null)$$);
select pg_temp.act('admin',$$public.admin_ride_restrict(pg_temp.id('case'),'driver','conduct','EVID-0001',10)$$);
select ok(private.ride_person_restricted(tests.uid('provider_b'),'simulation'),'the operation restricts one of them for ten days');
select is(pg_temp.reply('provider_b','next b'),'ride_pair_unavailable','an offer received before is not accepted during the restriction');
select is(pg_temp.leave('provider_b','next b'),'withdrawn','it can be withdrawn');
create temp table asks(ask text, call text, answer text);
insert into asks values
  ('a shared trip',$$public.ride_pool_request('shared','Vila Mariana','Saúde',pg_temp.at(5,'15:00'),1,10,null,3000,gen_random_uuid())->>'state'$$,'waiting'),
  ('a trip in a car without a driver',$$public.ride_av_request('Saúde','Vila Mariana',null,gen_random_uuid())->>'state'$$,'awaiting_confirmation'),
  ('a rental',$$public.ride_book_rental(md5('offer')::uuid,5,gen_random_uuid())->>'state'$$,'requested');
select is(pg_temp.would('provider_b',call),'ride_pair_unavailable',ask||' is not for a person under a restriction') from asks;
select is(pg_temp.would('provider_e',call),answer,ask||' goes on for the others') from asks;
select is(pg_temp.asked_before('provider_b'),'ride_pair_unavailable ride_pair_unavailable ride_pair_unavailable','and what the person asked for before does not go on');
select is(pg_temp.asked_before('provider_e'),'confirmed confirmed picked_up','as it does for another person');
select is(pg_temp.would('provider_b',$$public.ride_av_decline(pg_temp.id('provider_b car'),null,gen_random_uuid())->>'state'$$)||' '||
  pg_temp.would('admin',$$public.admin_advance_ride_rental(pg_temp.id('provider_b rental today'),'unavailable',gen_random_uuid())->>'state'$$),'declined unavailable_at_pickup','it can be closed');

-- 5. The wallet: money counts when it is paid, and a dispute keeps what is in dispute ----------------------------------------
insert into private.ride_method_releases(environment,origin,destination,method,evidence_ref,validity,card_brands,acquirer_profile_ref)
  select 'simulation','Saúde','Jabaquara',m,'teste',tstzrange(now()-interval '1 day',now()+interval '1 day'),case when m='card' then array['VISA'] else '{}' end,
    case when m='card' then 'TESTE' end from unnest(array['card','pix','cash','tips','benefit','withdrawal']) m;
update private.ride_sandbox_psp set enabled=true;
select tests.create_user('guest');
insert into private.ride_sandbox_customers select tests.uid(p),'cus_'||p from unnest('{client_a,client_b,guest}'::text[]) p;
-- A driver with a wallet to withdraw from.
create function pg_temp.driver(p text) returns void language plpgsql as $$
begin
  perform tests.create_user(p);
  insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by) values (tests.uid(p),'simulation','sedan','approved',private.sp_date(now())+30,tests.uid('admin'));
  insert into private.ride_order_test_wallets values (tests.uid(p),md5('wallet '||p)::uuid,md5('platform')::uuid,'TESTE',now()+interval '1 day');
  insert into private.ride_withdrawal_terms(driver_id,environment,wallet,bank_ref,evidence_ref,fee_cents,limit_cents,valid_until,pix_key_type,bank_pix_key,settlement_time)
    values (tests.uid(p),'simulation',md5('wallet '||p)::uuid,'conta ficticia','TESTE',0,100000,now()+interval '1 day','EVP','example.test','No mesmo dia');
end $$;
-- A trip of R$ 33,09, accepted: R$ 3,00 of commission, R$ 30,09 for the driver. Without a driver, it is still looking for one.
create function pg_temp.trip(p_name text, p_driver text, p_payer text default 'client_a', p_passenger text default null) returns void language sql as $$
  with q as (
    insert into private.ride_quotes(environment,actor_id,request_key,passenger_id,request_legs,legs,required_users,tariff_id,expires_at,status,total_cents)
    select 'simulation',tests.uid(p_payer),gen_random_uuid(),tests.uid(coalesce(p_passenger,p_payer)),'[]','[]',array[tests.uid(p_payer)],t.id,now()+interval '10 min','requested',3309
      from private.ride_tariffs t where t.environment='simulation' limit 1 returning id,tariff_id,passenger_id
  ), r as (
    insert into public.rides(quote_id,environment,passenger_id) select id,'simulation',passenger_id from q returning id,quote_id
  ), h as (select make_interval(hours=>1+count(*)::int) as h from public.ride_legs
  ), l as (
    insert into public.ride_legs(ride_id,seq,origin,destination,pickup_at,duration_minutes,slot,fare_cents,fee_cents,extras_cents,driver_cents,payer_id,driver_id,tariff_id,status,environment,source_quote_id,quote_seq)
    select r.id,1,'Saúde','Jabaquara',now()+h,18,tstzrange(now()+h,now()+h+interval '18 min'),3309,300,300,3009,tests.uid(p_payer),tests.uid(p_driver),q.tariff_id,
        case when p_driver is null then 'requested' else 'accepted' end,'simulation',q.id,1
      from q join r on q.id=r.quote_id cross join h returning id
  ) insert into kept select p_name,id::text from l $$;
create function pg_temp.done(p_name text) returns void language sql as $$ update public.ride_legs set status='completed' where id=pg_temp.id(p_name) $$;
create function pg_temp.order_by(p_name text, p_who text, p_trip text, p_method text) returns void language sql as $$
  select pg_temp.keep(p_name,p_who,format('public.ride_open_payment_order(pg_temp.id(%L),%L)',p_trip,p_method)) $$;
create function pg_temp.tip(p_name text, p_who text, p_trip text, p_cents int) returns void language sql as $$
  select pg_temp.keep(p_name,p_who,format($q$public.ride_add_order_component(pg_temp.id(%L),'tip',%s,'pix',gen_random_uuid())$q$,p_trip,p_cents)) $$;
-- The provider says that an order was paid, with the part of who drives.
create function pg_temp.paid(p_name text, p_who text) returns text language plpgsql as $$
declare j jsonb; o uuid:=pg_temp.id(p_name); r text;
begin
  perform tests.authenticate_service();
  j:=public.ride_prepare_order_payment(o,tests.uid(p_who),'simulation');
  perform public.ride_claim_order_send(o,'simulation');
  r:=public.ride_observe_order_payment(o,'simulation',jsonb_build_object('status','paid','payment','pay_'||o,'customer','cus_'||p_who,'amount',(j->>'amount_cents')::int,
    'splitCents',(j->>'driver_cents')::int,'pspFee',0,'paidToDriver',(j->>'driver_cents')::int,'returnedByDriver',0,'refunded',0));
  perform tests.clear_authentication();
  return r;
end $$;
-- The card issuer opens a review of a paid order.
create function pg_temp.issuer_review(p_name text, p_who text) returns text language sql as $$
  select pg_temp.act('service',format($q$public.ride_observe_order_payment(pg_temp.id(%L),'simulation',jsonb_build_object('payment','pay_'||pg_temp.id(%L),'reason','card_chargeback',
    'customer',%L,'amount',(select amount_cents from pg_temp.amounts where id=pg_temp.id(%L))))$q$,p_name,p_name,'cus_'||p_who,p_name)) $$;
create temp view amounts as select id,amount_cents from private.ride_payment_orders;
grant select on amounts to service_role;
create function pg_temp.cash(p_name text, p_driver text, p_order text, p_cents int default 3309) returns void language sql as $$
  select pg_temp.keep(p_name,p_driver,format('public.ride_cash_report(pg_temp.id(%L),%s,0,gen_random_uuid())',p_order,p_cents)) $$;
create function pg_temp.confirm(p_name text, p_who text, p_yes boolean) returns text language sql as $$
  select pg_temp.act(p_who,format('public.ride_cash_confirm(pg_temp.id(%L),%L::boolean)',p_name,p_yes)) $$;
create function pg_temp.dispute(p_name text, p_who text, p_order text, p_cents int) returns void language sql as $$
  select pg_temp.keep(p_name,p_who,format($q$public.ride_request_order_review(pg_temp.id(%L),%s,'Pedido de teste',gen_random_uuid())$q$,p_order,p_cents)) $$;
-- What the driver reads in the wallet: what can be withdrawn now, and what waits for a decision.
create function pg_temp.wallet(p_driver text) returns text language sql as $$
  select concat_ws(' ',d->>'available',coalesce(d->>'disputed','0')) from (select pg_temp.would(p_driver,$q$public.ride_order_desk(null)->'wallet'$q$)::jsonb d) x $$;
create function pg_temp.withdraw(p_driver text, p_cents int) returns text language sql as $$
  select pg_temp.would(p_driver,format('public.ride_request_withdrawal(gen_random_uuid(),%s,0) is not null',p_cents)) $$;

-- 5a. a part that nobody paid yet settles no debt
select pg_temp.driver('driver_a');
select pg_temp.trip('a1','driver_a'), pg_temp.trip('a2','driver_a');
select pg_temp.order_by('a1 cash','client_a','a1','cash'), pg_temp.order_by('a2 card','client_a','a2','card');
select pg_temp.done('a1'), pg_temp.done('a2');
select pg_temp.cash('a1 note','driver_a','a1 cash');
select pg_temp.confirm('a1 note','client_a',true);
select is(pg_temp.paid('a2 card','client_a'),'paid','a trip in cash, which leaves R$ 3,00 of commission to pay, and one by card');
select is(pg_temp.wallet('driver_a'),'2709 0','the wallet has the card less the commission');
select pg_temp.tip('a1 tip','client_a','a1',300);
select is(pg_temp.wallet('driver_a'),'2709 0','a tip that nobody paid yet does not settle the commission');
create function pg_temp.debt(p_trip text) returns text language sql as $$
  select pg_temp.would('admin',format('public.ride_order_statement(pg_temp.id(%L))->>''driver_debt''',p_trip)) $$;
select is(pg_temp.debt('a1')||' '||pg_temp.debt('a2'),'300 0','and the operation reads that the driver owes it, in that trip only');
select is(pg_temp.withdraw('driver_a',3009)||' '||pg_temp.withdraw('driver_a',2709),'ride_financial_state true','what can be withdrawn is what is there');
select is(pg_temp.act('admin',$$public.admin_settle_ride_cash_commission(pg_temp.id('a1'),301,'comprovante a1',gen_random_uuid())$$),'ride_financial_state','nobody receives more commission than what is owed');
select is(pg_temp.act('admin',$$public.admin_settle_ride_cash_commission(pg_temp.id('a1'),300,'comprovante a1',md5('a1 commission')::uuid)$$),md5('a1 commission')::uuid::text,
  'the commission the driver paid is received, with the tip still open');
select is(pg_temp.debt('a1'),'0','and the driver owes nothing');
select is(pg_temp.wallet('driver_a'),'3009 0','and the card is all theirs');
select pg_temp.paid('a1 tip','client_a');
select is(pg_temp.wallet('driver_a'),'3309 0','the tip enters when it is paid');

-- 5b. the same for a debt left by the card issuer, and with a friend who did not pay
select pg_temp.driver('driver_b');
select pg_temp.trip('b1','driver_b'), pg_temp.trip('b2 other','driver_b');
select pg_temp.order_by('b1 card','client_a','b1','card'), pg_temp.order_by('b2 card','client_a','b2 other','card');
create function pg_temp.split(p_order text, p_friend_order text, p_cents int) returns void language plpgsql as $$
begin
  perform pg_temp.keep(p_order||' code','client_b','public.ride_make_share_code()');
  perform pg_temp.keep(p_order||' ask','client_a',format('public.ride_invite_fare_code(pg_temp.id(%L),pg_temp.id(%L),%s,gen_random_uuid())',p_order,p_order||' code',p_cents));
  perform pg_temp.act('client_b',format('public.ride_answer_fare_share(pg_temp.id(%L),true)',p_order||' ask'));
  insert into kept select p_friend_order,f.id::text from private.ride_payment_orders o join private.ride_payment_orders f on f.leg_id=o.leg_id and f.payer=tests.uid('client_b')
    where o.id=pg_temp.id(p_order);
end $$;
select pg_temp.split('b1 card','b1 friend',1655);
select pg_temp.done('b1'), pg_temp.done('b2 other');
select is(pg_temp.paid('b1 card','client_a')||' '||pg_temp.paid('b2 card','client_a'),'paid paid','two trips by card, and in one of them a friend has not paid their part');
select is(pg_temp.wallet('driver_b'),'4513 0','the wallet has what was paid');
select pg_temp.act('driver_b',$$public.ride_request_withdrawal(md5('b withdrawal')::uuid,1,0)$$);
select is(pg_temp.issuer_review('b1 card','client_a'),'review','the card issuer opens a review of the paid part');
select is(pg_temp.withdraw('driver_b',1),'ride_financial_state','until it is decided nothing is withdrawn');
select is(pg_temp.would('service',$$public.ride_claim_withdrawal_send(md5('b withdrawal')::uuid,'simulation')$$),'false','and what was asked before does not go to the bank');
delete from private.ride_withdrawals where id=md5('b withdrawal')::uuid;
select is(pg_temp.act('admin',$$public.admin_resolve_ride_issuer(pg_temp.id('b1 card'),true,1654,150,'decisao b1')$$),'debited','the platform loses it');
select is(pg_temp.wallet('driver_b'),'3009 0','the part the friend did not pay does not cover what the driver has to return');
select is(pg_temp.act('admin',$$public.admin_record_issuer_split_return(pg_temp.id('b1 card'),1504,'extrato b1',md5('b1 return')::uuid)$$),md5('b1 return')::uuid::text,'the driver returns it');
select is(pg_temp.paid('b1 friend','client_b')||' '||pg_temp.wallet('driver_b'),'paid 4514 0','and the part of the friend enters when it is paid');

-- 5c. a dispute keeps the amount in dispute, and the rest follows
select pg_temp.driver('driver_c');
select pg_temp.trip('c1','driver_c'), pg_temp.trip('c2','driver_c'), pg_temp.trip('c3','driver_c','client_b');
select pg_temp.order_by('c1 card','client_a','c1','card'), pg_temp.order_by('c2 card','client_a','c2','card'), pg_temp.order_by('c3 cash','client_b','c3','cash');
select pg_temp.done('c1'), pg_temp.done('c2'), pg_temp.done('c3');
select pg_temp.paid('c1 card','client_a'), pg_temp.paid('c2 card','client_a');
select pg_temp.keep('c withdrawal','driver_c',$$public.ride_request_withdrawal(md5('c withdrawal')::uuid,1000,0)$$);
select is(pg_temp.wallet('driver_c'),'5018 0','two trips paid, less a withdrawal already asked');
select pg_temp.dispute('c1 case','client_a','c1 card',1);
select is(pg_temp.wallet('driver_c'),'5017 1','one cent in dispute keeps one cent');
select is(pg_temp.wallet('driver_a'),'3309 0','and nothing of another driver');
select is(pg_temp.withdraw('driver_c',5017)||' '||pg_temp.withdraw('driver_c',5018),'true ride_financial_state','the rest can be withdrawn, and the cent cannot');
select is(pg_temp.would('service',$$public.ride_claim_withdrawal_send(pg_temp.id('c withdrawal'),'simulation')$$),'true','the withdrawal asked before goes to the bank');
select pg_temp.act('driver_c',$$public.ride_request_withdrawal(md5('c rest')::uuid,5017,0)$$);
select is(pg_temp.would('service',$$public.ride_claim_withdrawal_send(md5('c rest')::uuid,'simulation')$$),'true','and so does the rest, when what is left is exactly what is in dispute');
select pg_temp.act('admin',$$public.ride_decide_order_review(pg_temp.id('c1 case'),false,'Sem motivo')$$);
select pg_temp.dispute('c1 again','client_a','c1 card',2);
select is(pg_temp.would('service',$$public.ride_claim_withdrawal_send(md5('c rest')::uuid,'simulation')$$),'false','a withdrawal waits when what is left does not cover the dispute');
select is(pg_temp.wallet('driver_c'),'0 2','and the screen never shows less than zero');
delete from private.ride_withdrawals where id=md5('c rest')::uuid;
select pg_temp.act('admin',$$public.ride_decide_order_review(pg_temp.id('c1 again'),false,'Sem motivo')$$);
select pg_temp.dispute('c1 whole','client_a','c1 card',3309);
select is(pg_temp.act('admin',$$public.ride_decide_order_review(pg_temp.id('c1 whole'),true,'Procede')$$)||' '||pg_temp.wallet('driver_c'),'approved 1709 3309',
  'a refund approved and not sent yet is still kept');
select is(pg_temp.act('admin',$$public.ride_decide_order_review(pg_temp.id('c1 whole'),false,'Reavaliado')$$)||' '||pg_temp.wallet('driver_c'),'declined 5018 0','and goes back to the wallet when it is refused');
select pg_temp.cash('c3 note','driver_c','c3 cash');
select is(pg_temp.confirm('c3 note','client_b',false)||' '||pg_temp.wallet('driver_c'),'contested 1709 3309','cash that the payer does not confirm keeps the value of that trip');
select is(pg_temp.withdraw('driver_c',1709)||' '||pg_temp.withdraw('driver_c',1710),'true ride_financial_state','and only that value');
select is(pg_temp.would('service',$$public.ride_claim_withdrawal_send(pg_temp.id('c withdrawal'),'simulation')$$),'true','so a withdrawal that the rest covers goes to the bank');
select is(pg_temp.act('admin',$$public.admin_void_ride_cash_report(pg_temp.id('c3 note'),'extrato c3')$$)||' '||pg_temp.wallet('driver_c'),'voided 5018 0','until the operation closes the report');

-- 5d. what is still to be paid is not a debt of the driver
select pg_temp.driver('driver_f');
select pg_temp.trip('f1','driver_f'), pg_temp.trip('f2','driver_f'), pg_temp.trip('f3','driver_f');
select pg_temp.order_by('f1 cash','client_a','f1','cash'), pg_temp.order_by('f2 card','client_a','f2','card'), pg_temp.order_by('f3 card','client_a','f3','card');
select pg_temp.done('f1'), pg_temp.done('f2'), pg_temp.done('f3');
select pg_temp.cash('f1 note','driver_f','f1 cash',2000);
select is(pg_temp.confirm('f1 note','client_a',true)||' '||pg_temp.paid('f2 card','client_a')||' '||pg_temp.wallet('driver_f'),'confirmed paid 3009 0',
  'a trip paid only in part, in cash, takes nothing from the other one');
select is(pg_temp.act('client_a',$$public.ride_cash_balance_pix(pg_temp.id('f1 cash'))$$)||' '||pg_temp.wallet('driver_f'),'1309 3009 0','the same while the rest waits for a Pix');
select is(pg_temp.paid('f1 cash','client_a')||' '||pg_temp.wallet('driver_f'),'paid 4018 0','which then enters less the whole commission');
insert into private.ride_benefits(id,owner_id,environment,source,funding_ref,awarded_cents,available_cents,valid_until)
  values (md5('benefit')::uuid,tests.uid('client_a'),'simulation','remediation','TESTE',1000,1000,now()+interval '1 day');
select is(pg_temp.act('client_a',$$public.ride_apply_order_benefit(pg_temp.id('f3 card'),md5('benefit')::uuid,1000)$$)||' '||pg_temp.wallet('driver_f'),'1000 4018 0',
  'a benefit that pays a part of a trip changes nothing yet');
select is(private.ride_unpaid_driver_share(pg_temp.id('f3')),2099::bigint,'what is still to enter is the part of the driver in the rest of the price');
select is(pg_temp.paid('f3 card','client_a')||' '||pg_temp.wallet('driver_f'),'paid 6117 0','and the rest enters when it is paid');

-- 5e. the fare a fleet receives never was in the wallet of the driver
select pg_temp.driver('driver_d');
insert into private.ride_vehicle_capacity(driver_id,vehicle,document_ref,seats,tools,accessible,valid_until)
  values (tests.uid('driver_d'),'sedan','CARRO-DA-FROTA',4,false,false,now()+interval '60 days');
select pg_temp.keep('fleet d','client_a',$$public.ride_invite_member(pg_temp.id('fleet'),'driver_d@test.local','fleet_driver',60,gen_random_uuid())->>'token'$$);
select pg_temp.act('driver_d',$$public.ride_join_account(pg_temp.txt('fleet d'),true)$$);
select pg_temp.keep('cession','client_a',$$public.ride_fleet_assign(pg_temp.id('fleet car'),tests.uid('driver_d'),'CESSAO-TESTE','fleet',now()-interval '1 hour',now()+interval '20 days',gen_random_uuid())$$);
select pg_temp.act('admin',$$public.admin_review_fleet_assignment(pg_temp.id('cession'),true,'TESTE')$$);
insert into private.ride_fleet_receiving_authorizations(id,environment,account_id,wallet_id,contract_ref,ownership_ref,psp_ref,fiscal_ref,evidence_ref,valid_until)
  values (md5('receiving')::uuid,'simulation',pg_temp.id('fleet'),md5('wallet fleet')::uuid,'TESTE','TESTE','TESTE','TESTE','TESTE',now()+interval '30 days');
update public.ride_drivers set online=(id=tests.uid('driver_d'));
select pg_temp.trip('d1',null,'guest');
select private.dispatch_ride_leg(pg_temp.id('d1'));
update public.ride_legs set driver_id=tests.uid('driver_d'),status='accepted' where id=pg_temp.id('d1');
select is((select beneficiary from private.ride_leg_receiving where leg_id=pg_temp.id('d1')),'fleet','a trip whose fare goes to the fleet');
select pg_temp.order_by('d1 card','guest','d1','card');
select pg_temp.done('d1');
select pg_temp.tip('d1 tip','guest','d1',500);
select is(private.ride_unpaid_driver_share(pg_temp.id('d1'))||' '||private.ride_unpaid_driver_share(pg_temp.id('d1'),true),'500 3509','of what is still to be paid, the driver waits for the tip, and the trip for the fare too');
select is(pg_temp.paid('d1 card','guest')||' '||pg_temp.paid('d1 tip','guest')||' '||pg_temp.wallet('driver_d'),'paid paid 500 0','the driver has only the tip');
select pg_temp.dispute('d1 case','guest','d1 card',3309);
select is(pg_temp.wallet('driver_d')||' '||pg_temp.withdraw('driver_d',500),'500 0 true','a dispute of the fare does not keep the tip');
select pg_temp.dispute('d1 tip case','guest','d1 tip',200);
select is(pg_temp.wallet('driver_d')||' '||pg_temp.withdraw('driver_d',500),'300 200 ride_financial_state','a dispute of the tip does');
-- Another trip of the fleet, with R$ 10,00 of credit, R$ 13,09 by card and R$ 10,00 that a friend has not paid
create function pg_temp.credit(p_name text, p_order text, p_cents int) returns text language plpgsql as $$
begin
  insert into private.ride_benefits(id,owner_id,environment,source,funding_ref,awarded_cents,available_cents,valid_until)
    values (md5(p_name)::uuid,tests.uid('client_a'),'simulation','remediation','TESTE',p_cents,p_cents,now()+interval '1 day');
  return pg_temp.act('client_a',format('public.ride_apply_order_benefit(pg_temp.id(%L),md5(%L)::uuid,%s)',p_order,p_name,p_cents));
end $$;
select pg_temp.trip('d2',null);
select private.dispatch_ride_leg(pg_temp.id('d2'));
update public.ride_legs set driver_id=tests.uid('driver_d'),status='accepted' where id=pg_temp.id('d2');
select pg_temp.order_by('d2 card','client_a','d2','card');
select pg_temp.split('d2 card','d2 friend',1000);
select pg_temp.done('d2');
select pg_temp.credit('d2 credit','d2 card',1000), pg_temp.paid('d2 card','client_a'), pg_temp.issuer_review('d2 card','client_a');
select is(pg_temp.act('admin',$$public.admin_resolve_ride_issuer(pg_temp.id('d2 card'),true,1309,0,'decisao d2')$$)||' '||pg_temp.debt('d2'),'debited 269',
  'the issuer takes the card, and the fleet owes a part of it');
select is(pg_temp.would('admin',$$public.admin_record_order_funding_payout(pg_temp.id('d2 card'),500,'pix d2',gen_random_uuid())$$),'ride_financial_state',
  'the credit is not transferred on account of what the friend has not paid');

-- 5f. a review of the provider stops the withdrawals, and what the issuer already took is not kept twice
select pg_temp.driver('driver_g');
select pg_temp.trip('g1','driver_g'), pg_temp.trip('g2','driver_g','client_b');
select pg_temp.order_by('g1 card','client_a','g1','card'), pg_temp.order_by('g2 card','client_b','g2','card');
select pg_temp.done('g1'), pg_temp.done('g2');
select pg_temp.paid('g1 card','client_a'), pg_temp.paid('g2 card','client_b');
create function pg_temp.review(p_driver text) returns text language sql as $$
  select pg_temp.would(p_driver,$q$public.ride_order_desk(null)->'wallet'->>'review'$q$) $$;
select is(pg_temp.wallet('driver_g')||' '||pg_temp.review('driver_g'),'6018 0 false','two trips paid by card');
select pg_temp.dispute('g1 case','client_a','g1 card',3309);
select pg_temp.act('admin',$$public.ride_decide_order_review(pg_temp.id('g1 case'),true,'Procede')$$);
select is(pg_temp.wallet('driver_g'),'2709 3309','a refund approved for the whole of one of them');
select pg_temp.issuer_review('g1 card','client_a');
select is(pg_temp.wallet('driver_g')||' '||pg_temp.review('driver_g')||' '||pg_temp.withdraw('driver_g',1),'0 3309 true ride_financial_state','while the card issuer reviews it nothing can be withdrawn, and the screen says so');
select is(pg_temp.act('admin',$$public.admin_resolve_ride_issuer(pg_temp.id('g1 card'),true,2000,200,'decisao g1')$$),'debited','the issuer takes a part');
select is(pg_temp.wallet('driver_g')||' '||pg_temp.review('driver_g'),'2889 1309 false','and what stays kept is what can still be refunded');

-- 6. Who travelled, drove or paid leaves the money of the trip to another administrator --------------------------------------
select pg_temp.driver('driver_e');
select pg_temp.trip(t,'driver_e','client_a','guest') from unnest('{e review,e lost,e cash,e contested,e stopped,e provider,e returned,e sent,e approved,e credit,e cost}'::text[]) t;
select pg_temp.order_by('e review card','client_a','e review','card'), pg_temp.order_by('e lost card','client_a','e lost','card'),
  pg_temp.order_by('e cash order','client_a','e cash','cash'), pg_temp.order_by('e contested order','client_a','e contested','cash'),
  pg_temp.order_by('e provider card','client_a','e provider','card'), pg_temp.order_by('e returned cash','client_a','e returned','cash'),
  pg_temp.order_by('e sent card','client_a','e sent','card'), pg_temp.order_by('e approved card','client_a','e approved','card'), pg_temp.order_by('e credit card','client_a','e credit','card');
select pg_temp.split('e review card','e review friend',1000), pg_temp.split('e lost card','e lost friend',1000);
select pg_temp.done(t) from unnest('{e review,e lost,e cash,e contested,e provider,e returned,e sent,e approved,e credit}'::text[]) t;
update public.ride_legs set status='unknown' where id in (pg_temp.id('e stopped'),pg_temp.id('e cost'));
update public.ride_legs set status='cancelled' where id in (pg_temp.id('e stopped'),pg_temp.id('e cost'));
select pg_temp.paid('e review card','client_a'), pg_temp.paid('e review friend','client_b'), pg_temp.paid('e lost card','client_a'), pg_temp.paid('e lost friend','client_b');
select pg_temp.issuer_review('e review card','client_a'), pg_temp.issuer_review('e lost card','client_a');
select is(pg_temp.act('admin',$$public.admin_resolve_ride_issuer(pg_temp.id('e lost card'),true,2309,210,'decisao e lost')$$),'debited','a trip lost at the card issuer');
select pg_temp.dispute('e case','client_b','e review friend',1000);
select pg_temp.cash('e note','driver_e','e cash order'), pg_temp.cash('e contested note','driver_e','e contested order');
select is(pg_temp.confirm('e note','client_a',true)||' '||pg_temp.confirm('e contested note','client_a',false),'confirmed contested','one trip in cash confirmed, and one not');
-- A payment that the provider gave back by itself, cash to hand back, a refund already sent, one approved, and a part paid with a credit
select pg_temp.paid(o,'client_a') from unnest('{e provider card,e sent card,e approved card}'::text[]) o;
create function pg_temp.given_back(p_name text, p_who text) returns text language sql as $$
  select pg_temp.act('service',format($q$public.ride_observe_order_payment(%L,'simulation',%L)$q$,s.order_id,jsonb_build_object('status','paid','payment','pay_'||s.order_id,'customer','cus_'||p_who,
    'amount',s.amount_cents,'splitCents',s.split_cents,'pspFee',0,'paidToDriver',s.split_cents,'returnedByDriver',0,'refunded',s.amount_cents))) from private.ride_order_psp s where s.order_id=pg_temp.id(p_name) $$;
select is(pg_temp.given_back('e provider card','client_a'),'review','a payment the provider gave back waits for the operation');
select pg_temp.cash('e returned note','driver_e','e returned cash');
select pg_temp.confirm('e returned note','client_a',true);
select pg_temp.dispute('e returned case','client_a','e returned cash',3309), pg_temp.dispute('e sent case','client_a','e sent card',3309), pg_temp.dispute('e approved case','client_a','e approved card',3309);
select pg_temp.act('admin',format($$public.ride_decide_order_review(pg_temp.id(%L),true,'Procede')$$,c)) from unnest('{e returned case,e sent case,e approved case}'::text[]) c;
create function pg_temp.prepare(p_case text, p_who text) returns text language sql as $$
  select format($q$public.ride_prepare_order_refund(pg_temp.id(%L),tests.uid(%L),'simulation',300,'extrato')->>'create'$q$,p_case,p_who) $$;
select is(pg_temp.act('service',pg_temp.prepare('e sent case','admin'))||' '||pg_temp.act('service',$$public.ride_claim_order_refund(pg_temp.id('e sent case'),'simulation')$$),'true true','a refund goes to the provider');
select is(pg_temp.credit('e credit','e credit card',1000)||' '||pg_temp.paid('e credit card','client_a'),'1000 paid','a trip paid in part with a credit');
select pg_temp.act('admin',$$public.admin_confirm_simulated_ride_cost(pg_temp.id('e cost'),md5('e cost')::uuid,600,'recibo ficticio')$$);
create temp table decisions(decision text, call text, answer text, part text[]);
insert into decisions values
  ('a refund',$$public.ride_decide_order_review(pg_temp.id('e case'),true,'Procede')$$,'approved','{client_a,client_b,driver_e,guest}'),
  ('a refund refused',$$public.ride_decide_order_review(pg_temp.id('e case'),false,'Nao procede')$$,'declined','{client_a,client_b,driver_e,guest}'),
  ('the review of the card issuer',$$public.admin_resolve_ride_issuer(pg_temp.id('e review card'),false,0,0,'decisao e review')$$,'released','{client_a,client_b,driver_e,guest}'),
  ('the return of a lost review',$$public.admin_record_issuer_split_return(pg_temp.id('e lost card'),100,'extrato e lost',md5('e')::uuid)$$,md5('e')::uuid::text,'{client_a,client_b,driver_e,guest}'),
  ('the commission of a trip in cash',$$public.admin_settle_ride_cash_commission(pg_temp.id('e cash'),300,'comprovante e cash',md5('e')::uuid)$$,md5('e')::uuid::text,'{client_a,driver_e,guest}'),
  ('cash that was not confirmed',$$public.admin_void_ride_cash_report(pg_temp.id('e contested note'),'extrato e contested')$$,'voided','{client_a,driver_e,guest}'),
  ('the cost of a trip that stopped',$$public.admin_confirm_simulated_ride_cost(pg_temp.id('e stopped'),md5('e')::uuid,600,'recibo ficticio') is not null$$,'true','{client_a,driver_e,guest}'),
  ('the payment of that cost',$$public.admin_record_ride_cost_disbursement(pg_temp.id('e cost'),md5('e')::uuid,600,'extrato ficticio') is not null$$,'true','{client_a,driver_e,guest}'),
  ('a refund the provider made',$$public.admin_accept_provider_refund(pg_temp.id('e provider card'),3309,300,'extrato e provider') is not null$$,'true','{client_a,driver_e,guest}'),
  ('a refund in cash',$$public.ride_refund_order_source(pg_temp.id('e returned case'),'cash',300,'recibo e returned')$$,'settled','{client_a,driver_e,guest}'),
  ('a refund that did not arrive',$$public.admin_void_order_refund(pg_temp.id('e sent case'),'extrato e sent')$$,'voided','{client_a,driver_e,guest}'),
  ('the transfer of the part paid with a credit',$$public.admin_record_order_funding_payout(pg_temp.id('e credit card'),900,'pix e credit',md5('e')::uuid)$$,md5('e')::uuid::text,'{client_a,driver_e,guest}'),
  ('a rental',$$public.admin_advance_ride_rental(pg_temp.id('provider_e rental'),'confirm',gen_random_uuid())->>'state'$$,'confirmed','{provider_e}');
insert into public.admins(user_id) select tests.uid(p) from unnest('{client_a,client_b,driver_e,guest,provider_e}'::text[]) p;
select is((select array_agg(p||' '||pg_temp.would(p,d.call)) from unnest(d.part) p),(select array_agg(p||' not_allowed') from unnest(d.part) p),
  d.decision||': who took part leaves it to another administrator') from decisions d;
select is(pg_temp.would('admin_b',d.call),d.answer,d.decision||': another administrator decides') from decisions d;
select is((select array_agg(p||' '||pg_temp.would('service',pg_temp.prepare('e approved case',p))) from unnest('{client_a,driver_e,guest,admin_b}'::text[]) p),
  '{client_a not_allowed,driver_e not_allowed,guest not_allowed,admin_b true}','a refund approved: who sends it to the provider is another administrator too');
delete from public.admins where user_id in (select tests.uid(p) from unnest('{client_a,client_b,driver_e,guest,provider_e}'::text[]) p);

-- 7. What was decided, and by whom -------------------------------------------------------------------------------------------
create temp table seen as select coalesce(max(id),0) as id from public.audit_log;
create function pg_temp.audited() returns table(who text, action text, entity text, amount text) language sql as $$
  select u.email,a.action,a.entity_id,coalesce(a.data->>'cents',a.data->>'margin_cents')
    from public.audit_log a left join auth.users u on u.id=a.actor_id where a.id>(select s.id from seen s) order by a.id $$;
select pg_temp.act(w,$$public.ride_decide_order_review(pg_temp.id('e case'),true,'Procede')$$) from unnest('{admin_b,admin}'::text[]) w;
select pg_temp.act('admin',$$public.ride_decide_order_review(pg_temp.id('e case'),false,'Reavaliado')$$);
select pg_temp.act('admin_b',$$public.admin_confirm_simulated_ride_cost(pg_temp.id('e stopped'),md5('cost')::uuid,600,'recibo ficticio')$$) from generate_series(1,2);
select pg_temp.act('admin',$$public.admin_record_ride_cost_disbursement(pg_temp.id('e stopped'),md5('bank')::uuid,400,'extrato ficticio')$$) from generate_series(1,2);
insert into private.ride_pilot_entries(id,environment,market,stratum,arm,recorded_by) values (md5('entry')::uuid,'simulation','services','teste','offer',tests.uid('admin'));
select pg_temp.act('admin_b',$$public.ride_close_observation(md5('entry')::uuid,true,1500,12)$$);
select pg_temp.act('admin',$$public.ride_close_observation(md5('entry')::uuid,true,1500,12)$$);
select results_eq('select * from pg_temp.audited()',$$values ('admin_b@test.local','ride.refund_approved',pg_temp.txt('e case'),'1000'),
    ('admin@test.local','ride.refund_declined',pg_temp.txt('e case'),'1000'),('admin_b@test.local','ride.cost_confirmed',pg_temp.txt('e stopped'),'600'),
    ('admin@test.local','ride.cost_paid',pg_temp.txt('e stopped'),'400'),('admin_b@test.local','ride.observation_closed',md5('entry')::uuid::text,'1500')$$,
  'each decision leaves one line with its author, and the same act repeated leaves none');
select is((select to_jsonb(e)->>'closed_by' from private.ride_pilot_entries e where e.id=md5('entry')::uuid),tests.uid('admin_b')::text,'the observation keeps who closed it');
select is(pg_temp.act('admin',$$public.ride_close_observation(md5('entry')::uuid,false,1500,12)$$),'observation_already_closed','and what was closed does not change');

-- A refund prepared, given up before it left, and prepared again by somebody else, whose call is repeated
create function pg_temp.prepare_by(p_who text, p_evidence text) returns text language sql as $$
  select pg_temp.act('service',format($q$public.ride_prepare_order_refund(pg_temp.id('e approved case'),tests.uid(%L),'simulation',300,%L)->>'create'$q$,p_who,p_evidence)) $$;
select pg_temp.prepare_by('admin','extrato 1');
select pg_temp.act('admin',$$public.admin_void_order_refund(pg_temp.id('e approved case'),'nao foi enviado')$$);
select pg_temp.prepare_by('admin_b','extrato 2') from generate_series(1,2);
select is((select array_agg(concat_ws(' ',u.email,v.data->>'evidence',v.data->>'target',v.data->>'extras',v.data->>'case'=pg_temp.txt('e approved case')) order by v.id)
    from private.ride_order_events v join auth.users u on u.id=v.actor where v.order_id=pg_temp.id('e approved card') and v.action='refund_prepared'),
  '{admin@test.local extrato 1 3309 300 t,admin_b@test.local extrato 2 3309 300 t}','a refund prepared again keeps who prepared each attempt, once each');

-- What the server reads before it talks to the payment provider: one operation, and only in its own environment
select pg_temp.trip('old charge','driver_c');
insert into private.ride_sandbox_charges(leg_id,payer_id,customer_ref,amount_cents,extras_cents,external_id) values (pg_temp.id('old charge'),tests.uid('client_a'),'cus_client_a',3309,300,'pay_old');
select is(pg_temp.act('service',$$public.ride_sandbox_find_charge(pg_temp.id('old charge'))$$)::jsonb,
  jsonb_build_object('leg_id',pg_temp.id('old charge'),'customer','cus_client_a','amount_cents',3309,'payment_id','pay_old','create',false),'a charge that exists is read, and not made again');
select is((select array_agg(concat_ws(' ',i->>'amount_cents',i->>'driver_cents',i->>'payment_id'='pay_'||pg_temp.txt('c1 card'),i->>'create') order by e)
    from unnest('{live,simulation}'::text[]) e, lateral (select nullif(pg_temp.act('service',format($q$public.ride_order_provider_intent(pg_temp.id('c1 card'),%L)$q$,e)),'null')::jsonb as i) x),
  array['','3309 3009 t false'],'the same for the payment of a trip');
select is((select array_agg(coalesce(pg_temp.act('service',format($q$public.ride_withdrawal_provider_view(pg_temp.id('c withdrawal'),%L,%s)->>'net'$q$,e,a)),'-') order by n)
    from (values (1,'simulation','null'),(2,'simulation',$$tests.uid('driver_c')$$),(3,'simulation',$$tests.uid('driver_a')$$),(4,'live','null')) x(n,e,a)),
  '{1000,1000,-,-}','and a withdrawal, for the server or for the driver who asked for it');

-- The new functions belong to the server
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace
    and p.proname in ('ride_unpaid_driver_share','ride_wallet_disputed','refuse_own_ride','guard_ride_suspended_person','guard_ride_pool_pairing')
    and not exists(select from unnest('{anon,authenticated,service_role}'::name[]) r where has_function_privilege(r,p.oid,'execute'))),5,'no role of the API calls them');
select * from finish();
rollback;
