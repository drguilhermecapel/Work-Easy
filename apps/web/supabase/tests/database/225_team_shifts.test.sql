-- Team isolation, a single-use invitation, applications, schedule locks,
-- approvals of all three forms of reassignment and identity cleanup.
begin;
select no_plan();
select tests.setup_fixture();
insert into public.provider_occupations(provider_id,occupation_slug,approved)
select tests.uid(u),'t-cuidado',true from unnest(array['provider_a','provider_b','provider_c']) u;
create temp table data(k text primary key,v text);
grant all on data to authenticated;
create function pg_temp.item(key text) returns text language sql as $$ select v from data where k=key $$;
create function pg_temp.team(op text,args jsonb default '{}') returns jsonb language sql as $$
  select public.team_shifts_action(op,jsonb_build_object('team_id',pg_temp.item('team'))||args)
$$;
create function pg_temp.shift(op text,ref text,args jsonb default '{}') returns jsonb language sql as $$
  select pg_temp.team(op,jsonb_build_object('shift_id',pg_temp.item(ref))||args)
$$;
create function pg_temp.decide(op text,ref text) returns jsonb language sql as $$
  select pg_temp.team(op,jsonb_build_object('change_id',pg_temp.item(ref)))
$$;
create function pg_temp.slot(ref text) returns jsonb language sql as $$
  select s from jsonb_array_elements(public.team_shifts_dashboard()->'shifts') s where s->>'id'=pg_temp.item(ref)
$$;
create function pg_temp.schedule(day int,h int,occ text default 't-cuidado',n int default 1)
returns text language sql as $$
  select pg_temp.team('publish',jsonb_build_object(
    'starts_at',tests.sp(tests.at(7,day,'08:00'))+make_interval(hours=>h),
    'ends_at',tests.sp(tests.at(7,day,'12:00'))+make_interval(hours=>h),
    'rate_cents',12345,'occupation_slug',occ,'intermediated',true,'count',n)) ->>'id'
$$;
grant execute on function pg_temp.item(text),pg_temp.team(text,jsonb),pg_temp.shift(text,text,jsonb),
  pg_temp.decide(text,text),pg_temp.slot(text),pg_temp.schedule(int,int,text,int) to authenticated;
select ok(not has_function_privilege('anon','public.team_shifts_action(text,jsonb)','execute')
          and not has_function_privilege('service_role','public.team_shifts_dashboard()','execute'),
          'the public entry points require a user session');
select ok(not has_table_privilege('authenticated','private.team_shifts','select')
          and not has_table_privilege('authenticated','private.shift_invites','select'),
          'no direct reads of shifts or invites');
select tests.authenticate_as('client_a');
insert into data values('team',public.team_shifts_action('create_team',
  '{"name":"Equipe","unit":"Unidade","sector":"A","latitude":-23.55,"longitude":-46.65,"min_rest_hours":6,"max_weekly_hours":8}') ->>'id');
insert into data select 'invite'||i,pg_temp.team('invite')->>'code' from generate_series(1,3)i;
select throws_ok($$select pg_temp.schedule(0,0,'t-reparo')$$,'P0001','team_shift_invalid','only catalog items priced per shift');
select throws_ok($$select pg_temp.schedule(0,0,'t-cuidado',53)$$,'P0001','team_shift_invalid','batch limit');
insert into data values('first',pg_temp.schedule(0,0,'t-cuidado',2));
select is(jsonb_array_length(public.team_shifts_dashboard()->'shifts'),2,'weekly recurrence creates two slots');
insert into data values('second',pg_temp.schedule(1,0)),('third',pg_temp.schedule(2,0)),('close',pg_temp.schedule(0,5));
select is(pg_temp.slot('first')->>'rate_cents','12345','the published amount is per shift');
select is(pg_temp.slot('first')->>'fee_cents','0','no commission without a valid release and agreement');
select tests.clear_authentication();
select tests.make_booking('provider_c','client_b','t-reparo',tests.sp_period(tests.at(7,2,'09:00'),1));
insert into public.households (owner_id,name) values(tests.uid('client_b'),'Casa B');
insert into public.shifts (household_id,period,rate_cents,status,provider_id)
  select id,tests.sp_period(tests.at(7,1,'09:00'),1),100,'assigned',tests.uid('provider_c') from public.households where name='Casa B';
select tests.authenticate_as('provider_d');
select throws_ok($$select pg_temp.team('join',jsonb_build_object('code',pg_temp.item('invite1')))$$,
                 'P0001','not_allowed','professional without a shift occupation cannot join');
select tests.authenticate_as('provider_a');
select is(jsonb_array_length(public.team_shifts_dashboard()->'teams'),0,'nonmember cannot see teams');
select throws_ok($$select pg_temp.shift('apply','first')$$,'P0001','not_allowed','nonmember cannot apply');
select lives_ok($$select pg_temp.team('join',jsonb_build_object('code',upper(pg_temp.item('invite1'))))$$,'the first member joins');
select ok((public.team_shifts_dashboard()->'teams'->0->>'gps_enabled')::boolean
          and public.team_shifts_dashboard()->'teams'->0->>'latitude' is null
          and public.team_shifts_dashboard()->'teams'->0->>'longitude' is null,'GPS configured without exposing the reference position');
select throws_ok($$select pg_temp.team('invite')$$,'P0001','not_allowed','members cannot invite');
select throws_ok($$select pg_temp.schedule(3,0)$$,'P0001','not_allowed','members cannot publish');
select lives_ok($$select pg_temp.team('message','{"body":"Bom dia"}')$$,'member posts a message');
select lives_ok($$select pg_temp.shift('apply','first')$$,'apply');
select lives_ok($$select pg_temp.shift('decline','first')$$,'withdraw application');
select lives_ok($$select pg_temp.shift('apply','first')$$,'apply again');
select tests.authenticate_as('provider_b');
select throws_ok($$select pg_temp.team('join',jsonb_build_object('code',pg_temp.item('invite1')))$$,
                 'P0001','team_invite_invalid','invitation cannot be reused');
select lives_ok($$select pg_temp.team('join',jsonb_build_object('code',pg_temp.item('invite2')))$$,'second member joins');
select is(public.team_shifts_dashboard()->'messages'->0->>'body','Bom dia','team can read its messages');
select is(jsonb_array_length(public.team_shifts_dashboard()->'applications'),0,'other applications are private');
select lives_ok($$select pg_temp.team('alerts','{"enabled":false}')$$,'mute team');
select lives_ok($$select pg_temp.shift('apply','second')$$,'second application');
select tests.authenticate_as('provider_c');
select lives_ok($$select pg_temp.team('join',jsonb_build_object('code',pg_temp.item('invite3')))$$,'third member joins');
select throws_ok($$select pg_temp.shift('apply','second')$$,'P0001','slot_unavailable','conflicting household shift');
select throws_ok($$select pg_temp.shift('apply','third')$$,'P0001','slot_unavailable','conflicting client booking');
insert into data select 'block',pg_temp.team('block',jsonb_build_object(
  'starts_at',tests.sp(tests.at(7,0,'09:00')),'ends_at',tests.sp(tests.at(7,0,'10:00'))))->>'id';
select is(pg_temp.slot('first')->>'conflict','true','conflict with agenda shown only to owner');
select throws_ok($$select pg_temp.shift('apply','first')$$,'P0001','slot_unavailable','personal block enforced');
select lives_ok($$select pg_temp.team('unblock',jsonb_build_object('id',pg_temp.item('block')))$$,'remove block');
select lives_ok($$select pg_temp.shift('apply','first')$$,'third candidate');
select tests.authenticate_as('client_a');
select throws_ok($$select pg_temp.shift('select','first',jsonb_build_object('provider_id',tests.uid('provider_b')))$$,
                 'P0001','not_allowed','cannot select a provider who did not apply');
select lives_ok($$select pg_temp.shift('select','first',jsonb_build_object('provider_id',tests.uid('provider_a')))$$,'manager selects A');
select throws_ok($$select pg_temp.shift('select','first',jsonb_build_object('provider_id',tests.uid('provider_c')))$$,
                 'P0001','team_shift_closed','a second selection cannot replace the first');
select lives_ok($$select pg_temp.shift('select','second',jsonb_build_object('provider_id',tests.uid('provider_b')))$$,'manager selects B');
select tests.clear_authentication();
select throws_ok($$select tests.make_booking('provider_a','client_b','t-reparo',tests.sp_period(tests.at(7,0,'09:00'),1))$$,
  'P0001','slot_unavailable','new appointment must respect an existing team shift');
select throws_ok($$insert into public.shifts(household_id,period,rate_cents,status,provider_id)
  select id,tests.sp_period(tests.at(7,0,'09:00'),1),100,'assigned',tests.uid('provider_a')
  from public.households where name='Casa B'$$,'P0001','slot_unavailable','household cannot double-book professional');
select tests.authenticate_as('provider_b');
select is(jsonb_array_length(public.team_shifts_dashboard()->'alerts'),0,'muted notifications stay off');
select throws_ok($$select pg_temp.shift('confirm','first')$$,'P0001','not_allowed','cannot confirm on behalf of A');
select tests.authenticate_as('provider_a');
select ok(jsonb_array_length(public.team_shifts_dashboard()->'alerts')>0,'assignment notification');
select throws_ok($$select pg_temp.team('leave')$$,'P0001','active_team_shift','cannot leave with an active commitment');
select throws_ok($$select pg_temp.team('block',jsonb_build_object(
  'starts_at',tests.sp(tests.at(7,0,'08:00')),'ends_at',tests.sp(tests.at(7,0,'10:00'))))$$,
  'P0001','slot_unavailable','cannot block time already assigned to a shift');
select throws_ok($$select pg_temp.shift('apply','close')$$,'P0001','team_rest_limit','minimum rest');
select lives_ok($$select pg_temp.shift('confirm','first')$$,'confirm own attendance');
insert into data select 'swap',pg_temp.shift('change','first',jsonb_build_object('kind','swap',
     'target_id',tests.uid('provider_b'),'other_shift_id',pg_temp.item('second')))->>'id';
select tests.authenticate_as('provider_c');
select is(jsonb_array_length(public.team_shifts_dashboard()->'changes'),0,'the private exchange is not advertised to teammates');
select throws_ok($$select pg_temp.decide('accept_change','swap')$$,'P0001','not_allowed','only the designated user can accept a swap');
select tests.authenticate_as('provider_b');
select lives_ok($$select pg_temp.decide('accept_change','swap')$$,'B accepts the exchange');
select is(pg_temp.slot('first')->>'provider_id',tests.uid('provider_a')::text,'no change until approval');
select throws_ok($$select pg_temp.decide('approve_change','swap')$$,'P0001','not_allowed','only management can approve');
select tests.clear_authentication();
insert into public.time_off(provider_id,period) values(tests.uid('provider_b'),tests.sp_period(tests.at(7,0,'09:00'),1));
select tests.authenticate_as('client_a');
select throws_ok($$select pg_temp.decide('approve_change','swap')$$,'P0001','slot_unavailable',
                 'approval rechecks conflicts acquired after acceptance');
select is(pg_temp.slot('first')->>'provider_id',tests.uid('provider_a')::text,'a failed swap preserves the first leg');
select is(pg_temp.slot('second')->>'provider_id',tests.uid('provider_b')::text,'a failed swap preserves the second leg');
select tests.clear_authentication();
delete from public.time_off where provider_id=tests.uid('provider_b');
select tests.authenticate_as('client_a');
select lives_ok($$select pg_temp.decide('approve_change','swap')$$,'manager approves both sides atomically');
select is(pg_temp.slot('first')->>'provider_id',tests.uid('provider_b')::text,'B gets the first shift');
select is(pg_temp.slot('second')->>'provider_id',tests.uid('provider_a')::text,'A gets the second shift');
select throws_ok($$select pg_temp.decide('approve_change','swap')$$,'P0001','team_shift_closed','a replay cannot swap back');
select tests.authenticate_as('provider_b');
insert into data select 'cover',pg_temp.shift('change','first','{"kind":"cover"}')->>'id';
select tests.authenticate_as('provider_c');
select lives_ok($$select pg_temp.decide('accept_change','cover')$$,'a volunteer can accept an open call');
select tests.authenticate_as('provider_a');
select throws_ok($$select pg_temp.decide('accept_change','cover')$$,'P0001','not_allowed','the first volunteer keeps the request');
select tests.authenticate_as('client_a');
select lives_ok($$select pg_temp.decide('approve_change','cover')$$,'manager accepts coverage');
select is(pg_temp.slot('first')->>'provider_id',tests.uid('provider_c')::text,'the volunteer gets the shift');
select tests.authenticate_as('provider_c');
insert into data select 'pass',pg_temp.shift('change','first',jsonb_build_object('kind','pass','target_id',tests.uid('provider_a')))->>'id';
select tests.authenticate_as('provider_a');
select lives_ok($$select pg_temp.decide('accept_change','pass')$$,'accept a targeted transfer');
select tests.authenticate_as('client_a');
select lives_ok($$select pg_temp.decide('approve_change','pass')$$,'manager authorizes transfer');
select tests.authenticate_as('provider_a');
select throws_ok($$select pg_temp.shift('apply','third')$$,'P0001','team_hours_limit','combined shifts exhaust the weekly allowance');
select tests.clear_authentication();
update public.occupation_policies set labor_lock=true where occupation_slug='t-cuidado';
select throws_ok($$select tests.make_booking('provider_a','client_a','t-domestica',tests.sp_period(tests.at(7,2,'12:00'),1))$$,
  'P0001','labor_lock','domestic labor count spans the team and direct bookings of the same party');
select tests.authenticate_as('client_b');
select is(public.team_shifts_dashboard()->'shifts','[]'::jsonb,'outsider cannot list shifts');
select is(public.team_shifts_dashboard()->'messages','[]'::jsonb,'outsider cannot read messages');
select tests.authenticate_as('client_a');
select lives_ok($$select pg_temp.shift('cancel','first')$$,'manager cancels');
select lives_ok($$select pg_temp.team('remove',jsonb_build_object('user_id',tests.uid('provider_c')))$$,'remove member');
select tests.authenticate_as('provider_c');
select is(public.team_shifts_dashboard()->'shifts','[]'::jsonb,'removed member loses access');
select tests.clear_authentication();
select ok(not exists(select from public.audit_log where action like 'team_shift.%' and
    (data::text like '%Bom dia%' or data::text like '%'||pg_temp.item('invite1')||'%')),'audit has no message or code');
update public.profiles set deleted_at=now() where id=tests.uid('provider_a');
select is((select status from private.team_shifts where id=pg_temp.item('second')::uuid),'canceled','deletion cancels assignment');
select is((select count(*) from private.shift_messages where user_id=tests.uid('provider_a')),0::bigint,'deletion erases posts');
select * from finish();
rollback;
