begin;
select plan(10);
-- FD-13: which provider holds each payment, and under which reference.

insert into public.payments (id, asaas_payment_id, amount_cents)
values ('f1300000-0000-4000-8000-000000000001', 'pay_fd13_a', 1000),
       ('f1300000-0000-4000-8000-000000000002', null, 2000),
       ('f1300000-0000-4000-8000-000000000003', null, 3000);

select is((select count(*)::int from public.payments where provider is distinct from 'asaas'), 0, 'every payment is held by Asaas');
select is((select count(*)::int from public.payments where provider_ref is distinct from asaas_payment_id), 0, 'the reference is the current identifier');
select is((select provider_ref from public.payments where id = 'f1300000-0000-4000-8000-000000000001'), 'pay_fd13_a', 'it is filled by who writes only the current column');
select is((select provider_ref from public.payments where id = 'f1300000-0000-4000-8000-000000000002'), null, 'two payments without a charge live together');

update public.payments set asaas_payment_id = 'pay_fd13_b' where id = 'f1300000-0000-4000-8000-000000000002';
select is((select provider_ref from public.payments where id = 'f1300000-0000-4000-8000-000000000002'), 'pay_fd13_b', 'it follows a change of the current column');
select throws_ok($$update public.payments set provider_ref = 'other' where id = 'f1300000-0000-4000-8000-000000000001'$$,
  '428C9', null, 'it cannot be written by hand');
select throws_ok($$insert into public.payments (provider, amount_cents) values ('sim-a', 1)$$,
  '23514', null, 'a provider without an adapter is refused, a simulated one included');
select throws_ok($$insert into public.payments (asaas_payment_id, amount_cents) values ('pay_fd13_a', 1)$$,
  '23505', null, 'one row per charge of the provider');
select ok(not has_column_privilege('authenticated', 'public.payments', 'provider', 'SELECT')
  and not has_column_privilege('authenticated', 'public.payments', 'provider_ref', 'SELECT'), 'the app does not read the new columns');
select ok(not has_column_privilege('authenticated', 'public.payments', 'provider', 'UPDATE')
  and not has_column_privilege('anon', 'public.payments', 'provider', 'SELECT'), 'and nobody outside the server writes them');

select * from finish();
rollback;
