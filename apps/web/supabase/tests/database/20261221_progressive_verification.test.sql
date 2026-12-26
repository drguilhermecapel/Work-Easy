-- Plan QT-03: documents asked for by stage, decided on the server and behind progressive_verification_enabled.
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);
select tests.setup_fixture();
select tests.accept_terms('client_b');

update public.occupation_policies set verification = '{documento_selfie,cadastro_fiscal,antecedentes}'
 where occupation_slug = 't-domestica';
create function pg_temp.put(p_user text, p_step public.verification_step, p_part text, p_status public.document_status default 'submitted')
returns void language sql as $$
  with file as (insert into storage.objects (bucket_id, name)
    values ('provider-documents', tests.uid(p_user) || '/' || p_step || coalesce('-' || p_part, '') || '-' || gen_random_uuid()) returning name)
  insert into public.provider_documents (provider_id, step, part, storage_path, status)
  select tests.uid(p_user), p_step, p_part, name, p_status from file
$$;
create function pg_temp.step(p_plan jsonb, p_step text) returns jsonb language sql as $$
  select e.value from jsonb_array_elements(p_plan -> 'steps') e where e.value ->> 'step' = p_step
$$;
create function pg_temp.switch(p_on boolean) returns void language sql as $$
  update public.platform_settings set value = to_jsonb(p_on) where key = 'progressive_verification_enabled'
$$;

-- ---------------------------------------------------------------- the switch and the stages
select is((select value::text || '/' || internal::text from public.platform_settings where key = 'progressive_verification_enabled'),
          'false/true', 'the switch is internal and starts off');
select throws_ok($$update public.platform_settings set value = '"sim"' where key = 'progressive_verification_enabled'$$,
                 '23514', null, 'the switch only takes true or false');
select is((select string_agg(s::text || '=' || private.verification_stage(s), ',' order by s)
             from unnest(enum_range(null::public.verification_step)) s),
          'documento_selfie=entrada,cadastro_fiscal=repasse,registro_profissional=aprovacao,antecedentes=aprovacao,'
          'certificado_curso=aprovacao,cnh=aprovacao,licenca_orgao=aprovacao,seguro_rc=aprovacao', 'every step has its stage');
select throws_ok($$insert into public.provider_documents (provider_id, step, part, storage_path)
                   values (tests.uid('provider_a'), 'cnh', 'selfie', 'x')$$, '23514', null, 'only the photo document has parts');
select throws_ok($$insert into public.provider_documents (provider_id, step, part, storage_path)
                   values (tests.uid('provider_a'), 'documento_selfie', 'verso', 'x')$$, '23514', null, 'a part is documento or selfie');

-- ---------------------------------------------------------------- off: everything before sending, as before
select tests.authenticate_as('client_b');
select lives_ok($$select public.become_provider('Faxina B', 't-faxina-b', 't-domestica')$$, 'client B starts a registration');
select tests.clear_authentication();
select pg_temp.put('client_b', 'documento_selfie', null);
select tests.authenticate_as('client_b');
select throws_ok($$select public.submit_provider_for_review()$$, 'P0001', 'documents_missing', 'off: every document is needed to send');
select is(public.provider_verification_plan() ->> 'progressive', 'false', 'off: the plan says so');
select is((select string_agg(distinct e.value ->> 'stage', ',') from jsonb_array_elements(public.provider_verification_plan() -> 'steps') e),
          'entrada', 'off: every step belongs to the start');
select tests.clear_authentication();
select is(private.occupation_missing_steps(tests.uid('client_b'), 't-domestica')::text, '{documento_selfie,cadastro_fiscal,antecedentes}',
          'off: the tax registration holds the approval');

-- ---------------------------------------------------------------- on: document and selfie are enough to send
select pg_temp.switch(true);
delete from public.provider_documents where provider_id = tests.uid('client_b');
select pg_temp.put('client_b', 'documento_selfie', 'documento');
select tests.authenticate_as('client_b');
select throws_ok($$select public.submit_provider_for_review()$$, 'P0001', 'documents_missing', 'on: without the selfie it is not sent');
select is(pg_temp.step(public.provider_verification_plan(), 'documento_selfie') ->> 'state', 'missing', 'on: the step still lacks something');
select is((select string_agg((e.value ->> 'part') || '=' || (e.value ->> 'state'), ',')
             from jsonb_array_elements(pg_temp.step(public.provider_verification_plan(), 'documento_selfie') -> 'parts') e),
          'documento=submitted,selfie=missing', 'on: the plan says which half is missing');
select tests.clear_authentication();
insert into public.provider_documents (provider_id, step, part, storage_path)
values (tests.uid('client_b'), 'documento_selfie', 'selfie', tests.uid('client_b') || '/nunca-subiu.png');
select tests.authenticate_as('client_b');
select throws_ok($$select public.submit_provider_for_review()$$, 'P0001', 'documents_missing', 'on: a record without its file does not count');
select tests.clear_authentication();
select pg_temp.put('client_b', 'documento_selfie', 'selfie');
select tests.authenticate_as('client_b');
select is((select string_agg((e.value ->> 'step') || '=' || (e.value ->> 'stage') || '=' || (e.value ->> 'state'), ',')
             from jsonb_array_elements(public.provider_verification_plan() -> 'steps') e),
          'documento_selfie=entrada=submitted,antecedentes=aprovacao=missing,cadastro_fiscal=repasse=missing',
          'on: the plan has the 3 steps, each in its stage');
select is(public.submit_provider_for_review()::text, 'pending_review', 'on: document and selfie send the registration');
select tests.clear_authentication();
select is((select count(*)::int from public.audit_log where action = 'provider.submitted' and entity_id = tests.uid('client_b')::text), 1,
          'on: sending is still audited');

-- ---------------------------------------------------------------- on: nobody receives requests before the occupation is covered
insert into public.provider_neighborhoods (provider_id, neighborhood_id)
select tests.uid('client_b'), id from public.neighborhoods where slug = 't-bairro-1';
insert into public.requests (client_id, occupation_slug, neighborhood_id, description, status, expires_at)
select tests.uid('client_a'), 't-domestica', id, 'Pedido do teste de etapas', 'open', now() + interval '3 days'
  from public.neighborhoods where slug = 't-bairro-1';
update public.provider_documents set status = 'accepted' where provider_id = tests.uid('client_b') and storage_path like '%/documento_selfie-documento-%';
select is(private.occupation_missing_steps(tests.uid('client_b'), 't-domestica')::text, '{documento_selfie,antecedentes}',
          'on: one accepted half does not cover the photo document');
update public.provider_documents set status = 'accepted' where provider_id = tests.uid('client_b') and storage_path like '%/documento_selfie-selfie-%';
select tests.authenticate_as('admin');
select is(public.admin_set_provider_status(tests.uid('client_b'), 'approved', 'teste')::text, 'approved', 'the registration is approved');
select throws_ok($$select public.admin_set_occupation_approval(tests.uid('client_b'), 't-domestica', true, 'teste')$$,
                 'P0001', 'documents_missing', 'on: no approval without the accepted background check');
select is(pg_temp.step(public.provider_verification_plan(tests.uid('client_b')), 'antecedentes') ->> 'stage', 'aprovacao',
          'an administrator reads the plan of a provider');
select tests.authenticate_as('client_b');
select is((select count(*)::int from public.open_requests_for_me() where description = 'Pedido do teste de etapas'), 0,
          'on: the open request stays hidden while the occupation is not approved');
select tests.clear_authentication();
select pg_temp.put('client_b', 'antecedentes', null, 'accepted');
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_set_occupation_approval(tests.uid('client_b'), 't-domestica', true, 'teste')$$,
                'on: the tax registration does not hold the approval');
select tests.authenticate_as('client_b');
select is((select count(*)::int from public.open_requests_for_me() where description = 'Pedido do teste de etapas'), 1,
          'on: the request appears once the occupation is approved');

-- ---------------------------------------------------------------- on: the payout step, the refusal and the lost document
select is(pg_temp.step(public.provider_verification_plan(), 'cadastro_fiscal') ->> 'state', 'missing', 'no receiving account yet');
select tests.clear_authentication();
insert into public.provider_payment_accounts (provider_id, status) values (tests.uid('client_b'), 'creating');
select tests.authenticate_as('client_b');
select is(pg_temp.step(public.provider_verification_plan(), 'cadastro_fiscal') ->> 'state', 'missing', 'an account being created is not enough');
select tests.clear_authentication();
update public.provider_payment_accounts set status = 'key_not_stored', asaas_wallet_id = 'w-teste' where provider_id = tests.uid('client_b');
select tests.authenticate_as('client_b');
select is(pg_temp.step(public.provider_verification_plan(), 'cadastro_fiscal') ->> 'state', 'missing', 'nor an account whose activation failed');
select tests.clear_authentication();
update public.provider_payment_accounts set status = 'active', asaas_wallet_id = 'w-teste' where provider_id = tests.uid('client_b');
select tests.authenticate_as('client_b');
select is(pg_temp.step(public.provider_verification_plan(), 'cadastro_fiscal') ->> 'state', 'accepted', 'the receiving account fulfils the payout step');
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_review_document((select id from public.provider_documents where provider_id = tests.uid('client_b')
                    and part = 'selfie' and status = 'accepted'), false, 'Rosto coberto')$$, 'the selfie is refused later');
select tests.clear_authentication();
select is((select approved from public.provider_occupations where provider_id = tests.uid('client_b')), false,
          'on: losing the selfie takes the approval back');
delete from public.provider_documents where provider_id = tests.uid('client_b') and storage_path like '%nunca-subiu%';
select tests.authenticate_as('client_b');
select is(pg_temp.step(public.provider_verification_plan(), 'documento_selfie') ->> 'state' || '/' ||
          (pg_temp.step(public.provider_verification_plan(), 'documento_selfie') ->> 'rejection_reason'), 'rejected/Rosto coberto',
          'the plan brings the reason of the refusal');

-- ---------------------------------------------------------------- who reads the plan
select tests.authenticate_as('client_a');
select throws_ok($$select public.provider_verification_plan(tests.uid('client_b'))$$, 'P0001', 'not_allowed', 'nobody else reads the plan');
select throws_ok($$select public.provider_verification_plan()$$, 'P0001', 'not_allowed', 'without a registration there is no plan');
select tests.authenticate_anon();
select throws_ok($$select public.provider_verification_plan()$$, '42501', null, 'a visitor has no plan');
select tests.clear_authentication();
select is(has_function_privilege('authenticated', 'private.occupation_missing_steps(uuid, text)', 'execute'), false,
          'the rule itself is not called by users');

-- ---------------------------------------------------------------- off again: nothing already granted is undone
select pg_temp.put('client_b', 'documento_selfie', 'selfie', 'accepted');
update public.provider_occupations set approved = true where provider_id = tests.uid('client_b');
select pg_temp.switch(false);
select is((select approved from public.provider_occupations where provider_id = tests.uid('client_b')), true, 'turning it off keeps the approval');
select is(private.occupation_missing_steps(tests.uid('client_b'), 't-domestica')::text, '{cadastro_fiscal}', 'and the full list holds again');
delete from public.provider_documents where provider_id = tests.uid('client_b') and step = 'documento_selfie';
select pg_temp.put('client_b', 'documento_selfie', null, 'accepted');
select is(private.occupation_missing_steps(tests.uid('client_b'), 't-domestica')::text, '{cadastro_fiscal}', 'a file without a part covers both halves');
select * from finish();
rollback;
