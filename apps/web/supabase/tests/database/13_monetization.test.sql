-- The professional area has no subscription or monthly proposal quota.
-- Only a signed recurring release can collect commission.
begin;
select no_plan();
select tests.setup_fixture();

select is((select value from public.platform_settings where key = 'commission_cap_cents'), '0'::jsonb,
          'there is no ceiling');
select is((select value from public.platform_settings where key = 'free_proposals_per_month'), '0'::jsonb,
          'there is no monthly allowance');
select is((select value from public.platform_settings where key = 'pro_trial_days'), '0'::jsonb,
          'there is no trial');
select tests.authenticate_as('provider_c');
select is(public.service_pro_sales_allowed(tests.uid('provider_c')), false, 'no sales even before a provider has any agreement');
select tests.authenticate_as('provider_b');
select is(public.service_pro_sales_allowed(tests.uid('provider_b')), false, 'an exempt professional is not sold a subscription');
select tests.clear_authentication();
select throws_ok($$insert into public.subscriptions (provider_id, status, asaas_subscription_id)
                   values (tests.uid('provider_c'), 'trialing', 'sub_blocked')$$,
                 'P0001', 'service_commission_only', 'an old app cannot register a renewal or trial');

-- Old settings may still be present on a client. They have no effect.
update public.platform_settings set value = '1' where key in ('free_proposals_per_month','commission_cap_cents');
update public.platform_settings set value = '1200' where key = 'commission_bps';
update public.platform_settings set value = 'true' where key in ('commission_enabled','service_recurring_commission_enabled');
create temp table ids (name text primary key, id uuid);
grant select on ids to authenticated;
insert into ids values
  ('unsigned', tests.make_booking('provider_e','client_b','t-reparo',tests.sp_period(tests.at(44,1,'08:00')),'accepted',2000000));
select is((select platform_fee_cents from public.bookings where id = (select id from ids where name = 'unsigned')), 0,
          'even with both switches on, a booking without an agreement is free');
insert into private.service_commission_releases(occupation_slug,version,terms_reference,starts_at)
values ('t-reparo','r1','https://terms.example.test/r1',now()-interval '1 day');
select tests.authenticate_as('provider_e');
select public.accept_service_commission('t-reparo','r1');
select tests.clear_authentication();
insert into ids values
  ('signed', tests.make_booking('provider_e','client_b','t-reparo',tests.sp_period(tests.at(44,2,'08:00')),'accepted',2000000)),
  ('requested', tests.make_booking('provider_e','client_b','t-reparo',tests.sp_period(tests.at(44,3,'08:00')),'requested',25009));
select is((select platform_fee_cents from public.bookings where id = (select id from ids where name = 'signed')), 200000,
          '10% of R$ 20.000,00 without a ceiling regardless of old settings');
select tests.authenticate_as('provider_e');
select is(public.compute_platform_fee((select id from ids where name='requested')),2500,
          'preview truncates fractional cents and uses the same rate as acceptance');
select tests.clear_authentication();
update private.service_commission_releases set ends_at = statement_timestamp()
 where occupation_slug='t-reparo' and version='r1';
select tests.authenticate_as('provider_e');
select is(public.compute_platform_fee((select id from ids where name='requested')),0,'expired release removes pending fee');
select public.transition_booking((select id from ids where name='requested'),'accepted');
select is(public.compute_platform_fee((select id from ids where name='requested')),0,'no fee after release ends');
select is(public.compute_platform_fee((select id from ids where name='signed')),200000,'signed booking is never repriced');
select tests.clear_authentication();

insert into public.requests (client_id,occupation_slug,neighborhood_id,description)
select tests.uid('client_a'),'t-reparo',tests.neighborhood('t-bairro-1'),'Pedido de teste numero ' || n
  from generate_series(1,7) n;
create temp table reqs as select id from public.requests where description like 'Pedido de teste numero %';
grant select on reqs to authenticated;
select tests.authenticate_as('provider_c');
select lives_ok($$insert into public.proposals (request_id, price_cents)
                  select id,10000 from reqs$$,'all seven proposals go through even with a stale quota of one');
select tests.clear_authentication();
update public.platform_settings set value = '1' where key='proposal_limit';
select tests.authenticate_as('provider_d');
select throws_ok($$insert into public.proposals (request_id, price_cents)
                   select id,9000 from reqs limit 1$$,'P0001','proposal_limit','the per-request cap is still enforced');

select * from finish();
rollback;
