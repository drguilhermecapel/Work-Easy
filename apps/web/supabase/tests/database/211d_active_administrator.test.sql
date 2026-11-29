-- Regression for issue #61: a retained/restored administrator membership does
-- not authorize an erased profile, even while the previous JWT is still valid.
begin;
select no_plan();
select tests.setup_fixture();

select tests.authenticate_anon();
select is(public.is_admin(), false, 'a visitor has no administrative authorization');
select tests.authenticate_as('client_a');
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', tests.uid('client_a'), 'role', 'authenticated',
  'user_metadata', jsonb_build_object('role', 'admin', 'is_admin', true)
)::text, true);
select is(public.is_admin(), false, 'user-editable claims cannot grant administrative access');
select throws_ok($$select public.admin_set_setting('proposal_limit', '4')$$,
  'P0001', 'not_allowed', 'a forged claim cannot change platform settings');

select tests.authenticate_as('admin');
select is(public.is_admin(), true, 'an active administrator retains access');
select lives_ok($$select public.admin_set_setting('proposal_limit', '4')$$,
  'the active administrator can use the existing settings API');
select tests.clear_authentication();
update public.profiles set deleted_at = now() where id = tests.uid('admin');
-- Emulate a stale membership restored from an older snapshot. The deletion
-- trigger normally removes this row; authorization must also fail independently.
insert into public.admins(user_id) values (tests.uid('admin')) on conflict do nothing;
select tests.authenticate_as('admin');
select is(public.is_admin(), false, 'a retained membership cannot revive an erased administrator');
select throws_ok($$select public.admin_set_setting('proposal_limit', '5')$$,
  'P0001', 'not_allowed', 'the old JWT cannot mutate settings after account erasure');
select is((select count(*)::int from public.profiles where id = tests.uid('client_a')), 0,
  'the old JWT cannot read another profile through administrator RLS');
select throws_ok($$update public.profiles set deleted_at = null where id = auth.uid()$$,
  'P0001', 'not_allowed', 'an erased administrator cannot restore their own profile');
select tests.clear_authentication();
select is((select value from public.platform_settings where key='proposal_limit'), '4'::jsonb,
  'the denied attempt leaves the last authorized setting intact');
select is(has_function_privilege('anon','public.is_admin()','execute'), true,
  'public policy evaluation remains compatible');

select * from finish();
rollback;
