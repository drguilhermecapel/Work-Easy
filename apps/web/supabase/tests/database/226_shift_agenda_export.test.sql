begin;
select plan(9);
select tests.setup_fixture();
select ok(not has_function_privilege('anon','public.team_shift_agenda()','execute')
  and not has_function_privilege('service_role','public.team_shift_export()','execute'), 'no access without a user session');
insert into private.shift_teams(id,manager_id,name,unit,sector)
  values('750aa40e-a787-443e-8af1-d01ac661cc04',tests.uid('client_a'),'Plantões','Unidade A','Dia');
insert into private.shift_members(team_id,user_id)
  select '750aa40e-a787-443e-8af1-d01ac661cc04',tests.uid(k) from unnest(array['client_a','provider_c','provider_d']) k;
insert into private.shift_messages(team_id,user_id,body)
  select '750aa40e-a787-443e-8af1-d01ac661cc04',tests.uid(k),k from unnest(array['provider_c','provider_d']) k;
update public.occupation_policies set price_units='{servico,plantao}' where occupation_slug='t-reparo';
insert into private.team_shifts(team_id,provider_id,occupation_slug,period,rate_cents,intermediated,status)
  select '750aa40e-a787-443e-8af1-d01ac661cc04',tests.uid(k),'t-reparo',
    tstzrange(now()+interval '1 day',now()+interval '1 day 1 hour'),15000,false,'assigned'
    from unnest(array['provider_c','provider_d']) k;
select tests.authenticate_as('provider_c');
select is(jsonb_array_length(public.team_shift_agenda()),1,'agenda only contains my active shift');
select is(public.team_shift_agenda()->0->>'unit','Unidade A','agenda identifies the correct unit');
select is(jsonb_array_length(public.team_shift_export()->'shifts'),1,'export only includes my work');
select is(jsonb_array_length(public.team_shift_export()->'messages'),1,'no other member messages');
select is(public.team_shift_export()->'messages'->0->>'body','provider_c','own messages retained');
select tests.authenticate_as('client_a');
select is(public.team_shift_agenda(),'[]'::jsonb,'manager is not assigned to the shifts');
select is(public.team_shift_export()->'messages','[]'::jsonb,'manager cannot export other people’s messages');
select tests.authenticate_as('client_b');
select is(public.team_shift_export()->'memberships','[]'::jsonb,'unrelated account sees no memberships');
select * from finish();
rollback;
