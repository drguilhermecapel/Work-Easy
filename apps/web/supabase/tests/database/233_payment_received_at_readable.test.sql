-- QT-11 (migration 20261222030001): the professional reads when the money came in, and nothing else opens.
begin;
select plan(5);

select ok(has_column_privilege('authenticated', 'public.payments', 'received_at', 'SELECT'), 'signed-in people read the day of their own payments');
select ok(not has_column_privilege('anon', 'public.payments', 'received_at', 'SELECT'), 'visitors do not');
select ok(not has_column_privilege('authenticated', 'public.payments', 'received_at', 'UPDATE'), 'nobody signed in writes it');
select ok(not has_column_privilege('authenticated', 'public.payments', 'raw', 'SELECT'), 'the raw answer of the gateway stays closed');
select ok((select relrowsecurity from pg_class where oid = 'public.payments'::regclass), 'the rows are still filtered');

select * from finish();
rollback;
