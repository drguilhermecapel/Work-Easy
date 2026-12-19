begin;
select no_plan();
select tests.setup_fixture();

update public.platform_settings set value = 'true' where key in ('commission_enabled','service_recurring_commission_enabled');
insert into private.service_commission_releases(occupation_slug,version,terms_reference,starts_at)
values ('t-reparo','r1','https://terms.example.test/r1',now()-interval '1 day');
select tests.authenticate_as('provider_e');
select public.accept_service_commission('t-reparo','r1');
select tests.clear_authentication();
create temp table example as
  select tests.make_booking('provider_e','client_a','t-reparo',tests.sp_period(tests.at(33,2,'08:00')),'accepted',20000) as booking;
insert into public.payments (provider_id,payer_id,booking_id,status,amount_cents,platform_fee_cents,asaas_payment_id)
select tests.uid('provider_e'),tests.uid('client_a'),booking,'received',20000,2000,'pay_refund_test' from example;

create function pg_temp.snapshot(p_refunds jsonb,p_status text default 'RECEIVED') returns void language sql as $$
  update public.payments set raw = jsonb_build_object(
    'id',asaas_payment_id,'status',p_status,'externalReference','booking:'||booking_id,
    'value',200.00,'split','[{"id":"piece_1"}]'::jsonb,'refunds',p_refunds
  ) where asaas_payment_id='pay_refund_test';
$$;
select pg_temp.snapshot('[{"status":"PENDING","value":100}]');
select is((select count(*) from private.service_payment_refunds r join public.payments p on p.id=r.payment_id
  where p.asaas_payment_id='pay_refund_test'),0::bigint,'ignore unconfirmed refunds');

-- R$ 200 minus R$ 10.01 leaves R$ 189.99. Commission becomes R$ 18.99,
-- so the reversal is R$ 1.01 and the professional returns R$ 9.00.
select pg_temp.snapshot('[{"status":"DONE","value":10.01,"refundedSplits":[{"id":"piece_1","value":9,"done":true}]}]');
select results_eq(
  $$select refunded_cents,fee_refunded_cents,provider_refunded_cents
    from private.service_payment_refunds r join public.payments p on p.id=r.payment_id
    where p.asaas_payment_id='pay_refund_test'$$,
  $$values (1001,101,900)$$,'refund is calculated on remaining cents');
select pg_temp.snapshot('[{"status":"DONE","value":10.01,"refundedSplits":[{"id":"piece_1","value":9,"done":true}]}]');
select pg_temp.snapshot('[{"status":"DONE","value":5,"refundedSplits":[{"id":"piece_1","value":4.5,"done":true}]}]');
select is((select count(*) from public.audit_log e join public.payments p on p.id::text=e.entity_id
    where p.asaas_payment_id='pay_refund_test' and e.action='payment.service_refund'),1::bigint,
    'duplicate or stale snapshots do not reverse commission twice');

select pg_temp.snapshot('[{"status":"DONE","value":10.01,"refundedSplits":[{"id":"piece_1","value":9,"done":true}]},
                           {"status":"DONE","value":189.99,"refundedSplits":[{"id":"piece_1","value":171,"done":true}]}]','REFUNDED');
select results_eq(
  $$select refunded_cents,fee_refunded_cents,provider_refunded_cents,amount_cents,platform_fee_cents
    from private.service_payment_refunds r join public.payments p on p.id=r.payment_id
    where p.asaas_payment_id='pay_refund_test'$$,
  $$values (20000,2000,18000,20000,2000)$$,'full refund reverses the exact fee without rewriting the contract');
select is((select count(*) from public.audit_log e join public.payments p on p.id::text=e.entity_id
    where p.asaas_payment_id='pay_refund_test' and e.action='payment.service_split_review'),0::bigint,
    'no manual review for a matched split');
select pg_temp.snapshot('[{"status":"DONE","value":201}]');
select tests.authenticate_as('admin');
select is((select count(*) from public.admin_payments_attention where data->>'reason'='excess_refund'),1::bigint,
    'contradictory provider data enters the finance queue');
select tests.authenticate_as('provider_e');
select throws_ok($$select * from private.service_payment_refunds$$,'42501',null,'no access to private refund data from the app');
select * from finish();
rollback;
