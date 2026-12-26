-- Plan QT-05: expected answer date written by the server, the notice of a released occupation and the daily alert.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);
select tests.setup_fixture();
select tests.accept_terms('client_b');

update public.occupation_policies set verification = '{documento_selfie,cadastro_fiscal,antecedentes}'
 where occupation_slug = 't-domestica';
update public.platform_settings set value = 'true' where key = 'progressive_verification_enabled';
create function pg_temp.put(p_step public.verification_step, p_part text) returns void language sql as $$
  with file as (insert into storage.objects (bucket_id, name)
    values ('provider-documents', tests.uid('client_b') || '/' || p_step || coalesce('-' || p_part, '') || '-' || gen_random_uuid()) returning name)
  insert into public.provider_documents (provider_id, step, part, storage_path)
  select tests.uid('client_b'), p_step, p_part, name from file
$$;
create function pg_temp.due() returns date language sql as $$
  select review_due_at from public.providers where id = tests.uid('client_b')
$$;
create function pg_temp.expected(p_days int) returns date language sql security definer as $$
  select private.add_business_days(private.sp_date(now()), p_days)
$$;
create function pg_temp.review(p_part text, p_accept boolean, p_reason text) returns void language plpgsql as $$
declare
  v_id uuid;
begin
  select id into v_id from public.provider_documents
   where provider_id = tests.uid('client_b') and part = p_part and status = 'submitted';
  perform tests.authenticate_as('admin');
  perform public.admin_review_document(v_id, p_accept, p_reason);
  perform tests.clear_authentication();
end $$;
create function pg_temp.notices(p_template text) returns int language sql as $$
  select count(*)::int from public.notifications where template = p_template and user_id = tests.uid('client_b')
$$;

-- ---------------------------------------------------------------- business days
select is(private.add_business_days('2026-12-21', 3), '2026-12-24'::date, 'three business days from a Monday end on Thursday');
select is(private.add_business_days('2026-12-24', 3), '2026-12-29'::date, 'the weekend does not count');
select is(private.add_business_days('2026-12-26', 1), '2026-12-28'::date, 'from a Saturday the first business day is Monday');
select is(private.add_business_days('2026-12-25', 1), '2026-12-28'::date, 'from a Friday too');

-- ---------------------------------------------------------------- the setting
select is((select value::text || '/' || internal::text from public.platform_settings where key = 'provider_review_sla_days'),
          '3/true', 'the number of days is internal and starts at 3');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_set_setting('provider_review_sla_days', '0')$$, '23514', null, 'zero days is refused');
select throws_ok($$select public.admin_set_setting('provider_review_sla_days', '11')$$, '23514', null, 'more than ten is refused');
select throws_ok($$select public.admin_set_setting('provider_review_sla_days', '"3"')$$, '23514', null, 'a text is refused');
select lives_ok($$select public.admin_set_setting('provider_review_sla_days', '2')$$, 'the administrator changes it');

-- ---------------------------------------------------------------- sending writes the dates
select tests.authenticate_as('client_b');
select lives_ok($$select public.become_provider('Faxina B', 't-faxina-b', 't-domestica')$$, 'client B starts a registration');
select tests.clear_authentication();
select is(pg_temp.due(), null, 'a draft has no date');
select pg_temp.put('documento_selfie', 'documento');
select pg_temp.put('documento_selfie', 'selfie');
select tests.authenticate_as('client_b');
select is(public.submit_provider_for_review()::text, 'pending_review', 'the registration is sent');
select is((select review_due_at from public.providers where id = auth.uid()), pg_temp.expected(2), 'its owner reads the expected date');
select throws_ok($$update public.providers set review_due_at = review_due_at - 1 where id = auth.uid()$$, 'P0001', 'not_allowed',
                 'the owner does not change the expected date');
select throws_ok($$update public.providers set submitted_at = null where id = auth.uid()$$, 'P0001', 'not_allowed',
                 'nor the date it was sent');
select lives_ok($$update public.providers set bio = 'Texto novo' where id = auth.uid()$$, 'the owner still changes the rest');
select tests.clear_authentication();
select is((select submitted_at from public.providers where id = tests.uid('client_b')), now(), 'the moment it was sent is kept');
select tests.authenticate_as('admin');
select is(public.admin_set_setting('provider_review_sla_days', '5'), '5'::jsonb, 'the days change later');
select tests.clear_authentication();
select is(pg_temp.due(), pg_temp.expected(2), 'a date already given does not move');

-- ---------------------------------------------------------------- refused: no date until the person sends it again
select pg_temp.review('documento', false, 'Foto cortada');
select is(pg_temp.due(), null, 'something refused takes the date away');
select is(pg_temp.notices('cadastro_pendencia'), 0, 'switch off: the refusal queues nothing');
select pg_temp.review('selfie', false, 'Rosto coberto');
select pg_temp.put('documento_selfie', 'documento');
select is(pg_temp.due(), null, 'one of two corrections is not enough');
select pg_temp.put('documento_selfie', 'selfie');
select is(pg_temp.due(), pg_temp.expected(5), 'the last correction brings a new date, with the days in force');
select pg_temp.put('antecedentes', null);
select is(pg_temp.due(), pg_temp.expected(5), 'a document sent ahead does not move the date');
update public.provider_occupations set registry_status = 'rejected' where provider_id = tests.uid('client_b');
select is(pg_temp.due(), pg_temp.expected(5), 'a refused registry number keeps the date: the app cannot correct it yet');
update public.provider_occupations set registry_status = 'not_required' where provider_id = tests.uid('client_b');

-- ---------------------------------------------------------------- the daily alert
update public.providers set review_due_at = private.sp_date(now()) where id = tests.uid('client_b');
select is((select occurrences::int from private.ops_daily_counts(now()) where id = 'L01'), 0, 'on the day itself it is not late');
select is((select occurrences::int from private.ops_daily_counts(now() + interval '1 day') where id = 'L01'), 1, 'on the next day it is');
delete from private.ops_alerts where kind = 'daily_digest';
select is(private.ops_daily_digest(now() + interval '1 day') > 0, true, 'the administrators get the daily e-mail');
select is((select count(*)::int from private.ops_alerts where kind = 'daily_digest')
          + private.ops_daily_digest(now() + interval '1 day'), 1, 'a second run on the same day sends nothing');
select pg_temp.put('cadastro_fiscal', null);
update public.platform_settings set value = 'false' where key = 'progressive_verification_enabled';
update public.provider_documents set status = 'rejected' where provider_id = tests.uid('client_b') and step = 'cadastro_fiscal';
select is((select occurrences::int from private.ops_daily_counts(now() + interval '30 days') where id = 'L01'), 0,
          'what waits for the person is not late');
update public.platform_settings set value = 'true' where key = 'progressive_verification_enabled';
select is(pg_temp.due() is null, true, 'the switch alone does not write a date');
select is((select occurrences::int from private.ops_daily_counts(now()) where id = 'L01'), 1,
          'but a registration without a date and with nothing to wait for shows up in the alert');

-- ---------------------------------------------------------------- the notices, switch on
update public.platform_settings set value = 'true' where key = 'notify_failover_enabled';
update public.provider_documents set status = 'accepted' where provider_id = tests.uid('client_b') and status = 'submitted';
update public.provider_occupations set approved = true where provider_id = tests.uid('client_b');
select is(pg_temp.notices('ocupacao_liberada'), 0, 'no release while the registration is in review');
update public.provider_occupations set approved = false where provider_id = tests.uid('client_b');
select tests.authenticate_as('admin');
select is(public.admin_set_provider_status(tests.uid('client_b'), 'approved', 'teste')::text, 'approved', 'the registration is approved');
select tests.clear_authentication();
select is(pg_temp.notices('cadastro_aprovado') || '/' || pg_temp.notices('ocupacao_liberada'), '1/1', 'approved and released, one notice each');
select is((select route || ' ' || (params ->> 'occupation_slug') from public.notifications
            where template = 'ocupacao_liberada' and user_id = tests.uid('client_b')), '/pro/pedidos t-domestica',
          'the release opens the requests and names the occupation');
update public.provider_occupations set approved = false where provider_id = tests.uid('client_b');
update public.provider_occupations set approved = true where provider_id = tests.uid('client_b');
select is(pg_temp.notices('ocupacao_liberada'), 1, 'taking it back and releasing again on the same day does not repeat it');
delete from public.notifications where user_id = tests.uid('client_b');
update public.platform_settings set value = 'false' where key = 'notify_failover_enabled';
update public.provider_occupations set approved = false where provider_id = tests.uid('client_b');
update public.provider_occupations set approved = true where provider_id = tests.uid('client_b');
select is(pg_temp.notices('ocupacao_liberada'), 0, 'switch off: nothing is queued');
update public.platform_settings set value = 'true' where key = 'notify_failover_enabled';
insert into public.platform_settings (key, value) values ('notification_daily_cap', '0') on conflict (key) do update set value = excluded.value;
delete from public.notifications where user_id = tests.uid('client_b');
update public.provider_occupations set approved = false where provider_id = tests.uid('client_b');
update public.provider_occupations set approved = true where provider_id = tests.uid('client_b');
select is(pg_temp.notices('ocupacao_liberada'), 0, 'the daily limit of messages holds for this notice too');
select * from finish();
rollback;
