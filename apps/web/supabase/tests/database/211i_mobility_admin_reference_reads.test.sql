-- Administrative zone editing preserves its own switch when the partner is disabled.
-- An old operational reference remains readable independently of bounded registry lists.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
update private.ride_av_zones set open_from=null,open_until=null where environment='simulation';
create temp table t(k text primary key,id uuid not null);
grant all on t to authenticated,anon,service_role;
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('211i:'||p)::uuid$$;
create function pg_temp.id(p text) returns uuid language sql stable as $$select id from t where k=p$$;
create function pg_temp.zone() returns jsonb language sql stable as $$
 select z from jsonb_array_elements(public.admin_ride_av_registry()->'zones') z where z->>'id'=md5('ride_av:zone:ensaio')::uuid::text$$;
grant execute on function pg_temp.key(text),pg_temp.id(text),pg_temp.zone() to authenticated,anon,service_role;

select tests.authenticate_as('admin');
select public.admin_save_ride_rental_offer(pg_temp.key('offer'),md5('ride_rental:partner:ensaio')::uuid,'sedan','Saúde','Jabaquara',
 now()+interval '1 hour',now()+interval '1 day',2,30000,100000,'full_to_full','Cobertura fictícia',10,true);
select tests.authenticate_as('client_a');
insert into t values('rental',(public.ride_book_rental(pg_temp.key('offer'),5,pg_temp.key('rental'))->>'id')::uuid);
insert into t values('av',(public.ride_av_request('Saúde','Vila Mariana',null,pg_temp.key('av'))->>'id')::uuid);

-- The two zone switches are distinct. Saving another zone field must not latch the
-- partner's temporary disabled state into the zone's configured switch.
select tests.clear_authentication();
update private.ride_av_partners set enabled=false where id=md5('ride_av:partner:ensaio')::uuid;
select tests.authenticate_as('admin');
select is(pg_temp.zone()->>'enabled','false','administrative effective availability still includes the partner switch');
select is(pg_temp.zone()->>'configured_enabled','true','administration receives the zone own configured switch');
select is(public.admin_save_ride_av_zone(md5('ride_av:zone:ensaio')::uuid,md5('ride_av:partner:ensaio')::uuid,
 'Zona de ensaio',array['Saúde','Vila Mariana'],null,null,'Condições revistas sem alterar habilitação',null,2500,
 (pg_temp.zone()->>'configured_enabled')::boolean)->>'configured_enabled','true','save returns the independently configured zone switch');
select is(pg_temp.zone()->>'enabled','false','editing the zone does not enable a disabled partner');
select tests.authenticate_as('client_a');
select is(jsonb_array_length(public.ride_av_zones()->'zones'),0,'passengers still cannot select a disabled partner zone');
select tests.clear_authentication();
select is((select enabled from private.ride_av_zones where id=md5('ride_av:zone:ensaio')::uuid),true,'unrelated zone edit preserves its own enabled value');
update private.ride_av_partners set enabled=true where id=md5('ride_av:partner:ensaio')::uuid;
select tests.authenticate_as('client_a');
select is(public.ride_av_zones()->'zones'->0->>'enabled','true','passengers continue seeing effective availability');
select ok(not (public.ride_av_zones()->'zones'->0 ? 'configured_enabled'),'administrative configured switch is absent from the public projection');
select tests.authenticate_as('admin');
select is(pg_temp.zone()->>'enabled','true','reenabling the partner restores the unchanged enabled zone');
select is(public.admin_save_ride_av_zone(md5('ride_av:zone:ensaio')::uuid,md5('ride_av:partner:ensaio')::uuid,
 'Zona de ensaio',array['Saúde','Vila Mariana'],null,null,'Condições revistas',null,2500,false)->>'configured_enabled','false',
 'an explicit zone disable is still persisted');
select is(pg_temp.zone()->>'enabled','false','the own disabled switch also disables effective availability');

-- Synthetic newer rows exercise the actual list limits without creating hundreds of
-- business requests. Each copy has its own opaque id and idempotency key.
select tests.clear_authentication();
update private.ride_av_trips set created_at=now()-interval '2 days' where id=pg_temp.id('av');
update private.ride_rental_bookings set created_at=now()-interval '2 days' where id=pg_temp.id('rental');
insert into private.ride_av_trips
 select (jsonb_populate_record(null::private.ride_av_trips,to_jsonb(a)||jsonb_build_object(
   'id',pg_temp.key('new-av-'||n),'request_key',pg_temp.key('new-av-key-'||n),'created_at',now()+n*interval '1 second'))).*
 from private.ride_av_trips a cross join generate_series(1,101) n where a.id=pg_temp.id('av');
insert into private.ride_rental_bookings
 select (jsonb_populate_record(null::private.ride_rental_bookings,to_jsonb(b)||jsonb_build_object(
   'id',pg_temp.key('new-rental-'||n),'request_key',pg_temp.key('new-rental-key-'||n),'created_at',now()+n*interval '1 second'))).*
 from private.ride_rental_bookings b cross join generate_series(1,201) n where b.id=pg_temp.id('rental');
update private.ride_network set module_enabled=false where environment='simulation';
select tests.authenticate_as('admin');
select is(jsonb_array_length(public.admin_ride_av_registry()->'trips'),100,'AV list keeps its bounded page');
select is(jsonb_array_length(public.admin_ride_rentals()->'bookings'),200,'rental list keeps its bounded page');
select ok(not exists(select from jsonb_array_elements(public.admin_ride_av_registry()->'trips') a where a->>'id'=pg_temp.id('av')::text),
 'the older AV reference is outside the recent list');
select ok(not exists(select from jsonb_array_elements(public.admin_ride_rentals()->'bookings') b where b->>'id'=pg_temp.id('rental')::text),
 'the older rental reference is outside the recent list');
select is(public.admin_ride_av_trip(pg_temp.id('av'))->>'id',pg_temp.id('av')::text,'exact AV read finds the old reference even with the passenger module off');
select is(public.admin_ride_rental_booking(pg_temp.id('rental'))->>'id',pg_temp.id('rental')::text,'exact rental read finds the old reference even with the passenger module off');
select ok(not (public.admin_ride_av_trip(pg_temp.id('av')) ?| array['passenger_id','request_key','erasure_requested_at']),
 'exact AV read adds no identity or internal erasure fields');
select ok(not (public.admin_ride_rental_booking(pg_temp.id('rental')) ?| array['renter_id','request_key','erasure_requested_at']),
 'exact rental read adds no identity or internal erasure fields');
select throws_ok($$select public.admin_ride_av_trip(pg_temp.key('missing'))$$,'P0001','not_allowed','missing AV id has no distinguishable existence answer');
select throws_ok($$select public.admin_ride_rental_booking(pg_temp.key('missing'))$$,'P0001','not_allowed','missing rental id has no distinguishable existence answer');
select throws_ok($$select public.admin_ride_av_trip(null)$$,'P0001','not_allowed','null AV reference is refused');
select throws_ok($$select public.admin_ride_rental_booking(null)$$,'P0001','not_allowed','null rental reference is refused');

select tests.authenticate_anon();
select throws_ok($$select public.admin_ride_av_trip(pg_temp.id('av'))$$,'42501',null,'anonymous role cannot read exact AV references');
select throws_ok($$select public.admin_ride_rental_booking(pg_temp.id('rental'))$$,'42501',null,'anonymous role cannot read exact rental references');
select tests.authenticate_service();
select throws_ok($$select public.admin_ride_av_trip(pg_temp.id('av'))$$,'42501',null,'partner service role cannot use the admin AV read');
select throws_ok($$select public.admin_ride_rental_booking(pg_temp.id('rental'))$$,'42501',null,'partner service role cannot use the admin rental read');
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_av_trip(pg_temp.id('av'))$$,'P0001','not_allowed','even the passenger cannot use the administrative detail surface');
select throws_ok($$select public.admin_ride_rental_booking(pg_temp.id('rental'))$$,'P0001','not_allowed','even the renter cannot use the administrative detail surface');
select tests.clear_authentication();
update private.ride_av_trips set environment='live' where id=pg_temp.id('av');
update private.ride_rental_bookings set environment='live' where id=pg_temp.id('rental');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_av_trip(pg_temp.id('av'))$$,'P0001','not_allowed','known AV id cannot cross environments');
select throws_ok($$select public.admin_ride_rental_booking(pg_temp.id('rental'))$$,'P0001','not_allowed','known rental id cannot cross environments');

-- Exact reads reuse the existing projection after erasure; they do not reconstruct
-- private fields from actions or event history.
select tests.clear_authentication();
update private.ride_av_trips set environment='simulation',state='completed',confirmed_at=now(),erasure_requested_at=now() where id=pg_temp.id('av');
update private.ride_rental_bookings set environment='simulation',state='closed',unavailable=true,erasure_requested_at=now(),
 damage_note='INFORMAÇÃO A REMOVER' where id=pg_temp.id('rental');
select private.purge_ride_modality_erasure(tests.uid('client_a'));
select tests.authenticate_as('admin');
select is(public.admin_ride_av_trip(pg_temp.id('av'))->>'origin','[removido]','exact AV read respects erased origin');
select is(public.admin_ride_av_trip(pg_temp.id('av'))->>'destination','[removido]','exact AV read respects erased destination');
select is(public.admin_ride_rental_booking(pg_temp.id('rental'))->>'licence_years',null::text,'exact rental read respects erased licence declaration');
select is(public.admin_ride_rental_booking(pg_temp.id('rental'))->>'damage_note',null::text,'exact rental read respects erased dispute text');
select tests.clear_authentication();
select ok(not exists(select from pg_proc p cross join (values('anon'),('authenticated'),('service_role')) r(n)
 where p.oid='private.ride_av_save_zone_before_configured_view(uuid,uuid,text,text[],time,time,text,text,int,boolean)'::regprocedure
 and has_function_privilege(r.n,p.oid,'execute')),'the old zone mutation cannot bypass its public wrapper');
select is((select count(*)::int from pg_proc p where p.oid in ('public.admin_ride_av_trip(uuid)'::regprocedure,'public.admin_ride_rental_booking(uuid)'::regprocedure)
 and p.prosecdef and p.provolatile='s' and 'search_path=""'=any(p.proconfig)
 and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')
 and not has_function_privilege('service_role',p.oid,'execute')),2,'both exact reads are stable and restricted with a fixed search_path');
update public.profiles set deleted_at=now() where id=tests.uid('admin');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_av_trip(pg_temp.id('av'))$$,'P0001','not_allowed','deleted administrator cannot read an AV reference');
select throws_ok($$select public.admin_ride_rental_booking(pg_temp.id('rental'))$$,'P0001','not_allowed','deleted administrator cannot read a rental reference');
select * from finish();
rollback;
