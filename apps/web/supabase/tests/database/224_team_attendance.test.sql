begin;
select no_plan();
select tests.setup_fixture();
select ok(not has_function_privilege('anon','public.team_attendance_action(text,jsonb)','execute')
  and not has_function_privilege('service_role','public.team_attendance_dashboard()','execute')
  and not has_table_privilege('authenticated','private.team_clock_files','select'),
  'Attendance and evidence may only be read through the signed-in participant API');

insert into private.shift_teams(id,manager_id,name,unit,sector,latitude,longitude)
  values('61a6296e-9788-42f1-9d29-2d5694d28543',tests.uid('client_a'),'Plantões','Unidade 1','Diurno',-23.55,-46.66);
insert into private.shift_members(team_id,user_id)
  select '61a6296e-9788-42f1-9d29-2d5694d28543',tests.uid(k) from unnest(array['client_a','provider_c','provider_d']) k;
update public.occupation_policies set price_units='{servico,plantao}' where occupation_slug='t-reparo';
create temp table cases(label text primary key,id uuid default gen_random_uuid(),code text,booking uuid);
grant select,update on cases to authenticated;
insert into cases(label) values ('app'),('own'),('late'),('absence');
insert into private.team_shifts(id,team_id,provider_id,occupation_slug,period,rate_cents,intermediated,status)
 select id,'61a6296e-9788-42f1-9d29-2d5694d28543',tests.uid('provider_c'),'t-reparo',
   tstzrange(now()-interval '3 days 1 hour',now()-interval '3 days'),33339,true,'confirmed' from cases where label='late';
insert into private.service_commission_releases(occupation_slug,version,terms_reference,starts_at)
  values ('t-reparo','r1','https://terms.example.test/r1',now()-interval '1 day');
update public.platform_settings set value='true' where key in ('commission_enabled','service_recurring_commission_enabled');
select tests.authenticate_as('provider_c');
select public.accept_service_commission('t-reparo','r1');
select tests.clear_authentication();
insert into private.team_shifts(id,team_id,provider_id,occupation_slug,period,rate_cents,intermediated,status)
 select id,'61a6296e-9788-42f1-9d29-2d5694d28543',tests.uid('provider_c'),'t-reparo',
   case label when 'app' then tstzrange(now()-interval '1 hour',now()+interval '10 minutes')
      when 'own' then tstzrange(now()-interval '1 day 1 hour',now()-interval '1 day')
      else tstzrange(now()-interval '2 days 1 hour',now()-interval '2 days') end,33339,label<>'own','confirmed'
 from cases where label<>'late';
select tests.authenticate_as('provider_d');
select is(public.team_attendance_dashboard()->'shifts','[]'::jsonb,'Another team member cannot see the clock or reports');
select throws_ok($$select public.team_attendance_action('code',jsonb_build_object('shift_id',id)) from cases where label='app'$$,
  'P0001','not_allowed','Only manager can show a code');
select tests.authenticate_as('client_a');
update cases set code=public.team_attendance_action('code',jsonb_build_object('shift_id',id,'kind','in'))->>'code' where label='app';
select lives_ok($$select public.team_attendance_action('no_show',jsonb_build_object('shift_id',id)) from cases where label='absence'$$,
  'Manager can close a past absence without a booking');
select tests.authenticate_as('provider_c');
select throws_ok($$select public.team_attendance_action('mark',jsonb_build_object('shift_id',id,'kind','in','method','qr','code','bad'))
  from cases where label='app'$$,'P0001','expired_qr','Wrong QR denied');
select throws_ok($$select public.team_attendance_action('mark',jsonb_build_object('shift_id',id,'kind','in','method','gps','lat',-23.55,'lng',-46.66))
  from cases where label='app'$$,'P0001','gps_unavailable','GPS requires consent');
insert into public.consents(purpose,granted,version) values('location',true,'v1');
select throws_ok($$select public.team_attendance_action('mark',jsonb_build_object('shift_id',id,'kind','in','method','gps','lat',-23.56,'lng',-46.66))
  from cases where label='app'$$,'P0001','outside_radius','GPS outside radius denied');
select lives_ok($$select public.team_attendance_action('mark',jsonb_build_object('shift_id',id,'kind','in','method','qr','code',code))
  from cases where label='app'$$,'The correct QR clocks in once');
select throws_ok($$select public.team_attendance_action('mark',jsonb_build_object('shift_id',id,'kind','out','method','qr','code',code))
  from cases where label='app'$$,'P0001','expired_qr','A used QR cannot clock out');
select lives_ok($$select public.team_attendance_action('mark',jsonb_build_object('shift_id',id,'kind','out','method','gps','lat',-23.55,'lng',-46.66))
  from cases where label='app'$$,'GPS coordinates inside the radius clock out');
select throws_ok($$select public.team_attendance_action('validate',jsonb_build_object('shift_id',id)) from cases where label='app'$$,
  'P0001','not_allowed','One cannot validate one’s own hours');
select throws_ok($$select public.team_attendance_action('mark',jsonb_build_object('shift_id',id,'kind','in','method','manual',
  'worked_at',now()-interval '1 day 1 hour','reason','Sem GPS','file',jsonb_build_object('type','image/png','base64','QUJDREVGR0hJSktMTQ==')))
  from cases where label='own'$$,'P0001','proof_invalid','An invalid file aborts the mark atomically');
select lives_ok($$select public.team_attendance_action('mark',jsonb_build_object('shift_id',id,'kind','in','method','manual',
  'worked_at',now()-(case label when 'own' then interval '1 day' else interval '3 days' end)-interval '1 hour',
  'reason','Sem GPS','file',jsonb_build_object('type','application/pdf','base64','JVBERi0xLjQKJSVFT0YK')))
  from cases where label in ('own','late')$$,'Justified manual check-in with private PDF');
select lives_ok($$select public.team_attendance_action('mark',jsonb_build_object('shift_id',id,'kind','out','method','manual',
  'worked_at',now()-(case label when 'own' then interval '1 day' else interval '3 days' end),'reason','Sem GPS'))
  from cases where label in ('own','late')$$,'Manual check-out accepts a past time in its allowed window');
select tests.authenticate_as('provider_d');
select throws_ok($$select public.team_attendance_action('proof',jsonb_build_object('shift_id',id,'kind','in')) from cases where label='own'$$,
  'P0001','not_allowed','A colleague cannot download another member’s proof');
select tests.authenticate_as('client_a');
select is((select public.team_attendance_action('proof',jsonb_build_object('shift_id',id,'kind','in'))->>'type' from cases where label='own'),
  'application/pdf','The manager can read the PDF for this shift');
select throws_ok($$select public.team_attendance_action('close',jsonb_build_object('shift_id',id)) from cases where label='app'$$,
  'P0001','invalid_transition','No settlement before validation');
select lives_ok($$select public.team_attendance_action('validate',jsonb_build_object('shift_id',id)) from cases where label<>'absence'$$,
  'Manager validates only recorded pairs');
update cases set booking=(public.team_attendance_action('close',jsonb_build_object('shift_id',id))->>'booking_id')::uuid where label<>'absence';
select ok((select booking is null from cases where label='own'),'An internal shift does not create a charge');
select is((select (public.team_attendance_action('close',jsonb_build_object('shift_id',id))->>'booking_id')::uuid from cases where label='app'),
  (select booking from cases where label='app'),'Closing twice returns the same booking');
select tests.clear_authentication();
select is((select platform_fee_cents from public.bookings where id=(select booking from cases where label='app')),3333,
  'App shift pays 10% rounded down on the fixed rate');
select is((select platform_fee_cents from public.bookings where id=(select booking from cases where label='late')),0,
  'Terms signed after assignment never retroactively charge the shift');
select is((select count(*) from public.bookings where provider_id=tests.uid('provider_c') and client_id=tests.uid('client_a')),2::bigint,
  'Exactly one booking per accepted intermediated shift with the actual assignee');
select * from finish();
rollback;
