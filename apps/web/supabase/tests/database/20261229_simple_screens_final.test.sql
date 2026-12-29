-- The bairro of a direct booking, the quote corrected in one step, the client with an id from the device and the call that
-- is over (DD248). Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();

-- 1. The bairro of a direct booking --------------------------------------------------
insert into public.availability (provider_id, weekday, start_time, end_time) values (tests.uid('provider_c'), 1, '08:00', '18:00');
insert into public.services (id, provider_id, occupation_slug, title, price_min_cents, unit, duration_minutes, active)
values (md5('s1229-svc')::uuid, tests.uid('provider_c'), 't-reparo', 'Reparo de teste', 5000, 'hora', 60, true);
create temp table lugar as select id from public.neighborhoods where slug = 't-bairro-1';
grant select on lugar to authenticated;

select tests.authenticate_as('client_a');
select throws_ok($$select public.book_direct(tests.uid('provider_c'), md5('s1229-svc')::uuid, tests.sp_period(tests.at(4, 0, '10:00'), 1), null, gen_random_uuid())$$,
                 'P0001', 'invalid_input', 'the bairro comes from the list');
select lives_ok($$select public.book_direct(p_provider => tests.uid('provider_c'), p_service => md5('s1229-svc')::uuid,
                    p_period => tests.sp_period(tests.at(4, 0, '10:00'), 1), p_notes => null)$$, 'the page from before still books without it');
select lives_ok($$select public.book_direct(tests.uid('provider_c'), md5('s1229-svc')::uuid, tests.sp_period(tests.at(4, 0, '12:00'), 1), 'Portão azul', (select id from lugar))$$,
                'and with it');
select throws_ok($$update public.bookings set neighborhood_id = null$$, 'P0001', 'not_allowed', 'nobody changes it afterwards');
select tests.authenticate_as('provider_c');
select results_eq($$select neighborhood_id, status::text from public.bookings where notes = 'Portão azul'$$,
                  $$select id, 'requested' from lugar$$, 'who works reads it before accepting');
select is(public.booking_address((select id from public.bookings where notes = 'Portão azul')), null, 'and not the address');
select tests.authenticate_as('client_b');
select is_empty($$select * from public.bookings where notes = 'Portão azul'$$, 'nobody else reads it');
select tests.clear_authentication();
update public.profiles set deleted_at = now() where id = tests.uid('client_a');
select is((select count(*)::int from public.bookings where client_id = tests.uid('client_a') and neighborhood_id is not null), 0,
          'an account deleted leaves no bairro');

-- 2. The quote corrected in one step -------------------------------------------------
select tests.authenticate_as('provider_c');
insert into public.quotes (id, title, client_name, client_phone, items, status) values
  (md5('q1')::uuid, 'Pintura', 'Carlos Dias', '+5511987654321', '[{"description": "Pintura", "quantity": 1, "unit_price_cents": 30000}]', 'sent');
create temp table antes as select public_token from public.quotes where id = md5('q1')::uuid;
grant select on antes to authenticated;
select throws_ok($$update public.quotes set items = '[{"description": "Pintura", "quantity": 1, "unit_price_cents": 35000}]' where id = md5('q1')::uuid$$,
                 'P0001', 'invalid_transition', 'the offer of a sent quote does not change by itself');
select results_eq($$select status::text, total_cents, client_phone, valid_until, public_token
                      from public.resend_quote(md5('q1')::uuid, 'Pintura', '[{"description": "Pintura", "quantity": 1, "unit_price_cents": 35000}]',
                                               p_client_name => 'Carlos Dias', p_client_phone => '+5511987654321')$$,
                  $$select 'sent', 35000, '+5511987654321', null::date, public_token from antes$$, 'the new price is sent in the same call, with the same link');
select throws_ok($$select public.resend_quote(md5('q1')::uuid, 'Pintura', '[{"description": "Pintura", "quantity": -1, "unit_price_cents": 1}]')$$,
                 null, null, 'an offer that is not valid is refused');
select results_eq($$select status::text, total_cents from public.quotes where id = md5('q1')::uuid$$, $$values ('sent', 35000)$$, 'and the client still has the last one');
select tests.authenticate_as('provider_a');
select throws_ok($$select public.resend_quote(md5('q1')::uuid, 'X', '[]')$$, 'P0001', 'not_found', 'only the owner corrects it');
select tests.clear_authentication();
update public.quotes set status = 'accepted' where id = md5('q1')::uuid;
select tests.authenticate_as('provider_c');
select throws_ok($$select public.resend_quote(md5('q1')::uuid, 'Pintura', '[{"description": "Pintura", "quantity": 1, "unit_price_cents": 90000}]')$$,
                 'P0001', 'invalid_transition', 'an accepted quote does not change');
select tests.clear_authentication();
select ok(not has_function_privilege('anon', 'public.resend_quote(uuid,text,jsonb,uuid,text,text,date,text)', 'execute'), 'a visitor does not call it');

-- 3. The client with an id from the device -------------------------------------------
select tests.authenticate_as('provider_c');
select lives_ok($$insert into public.provider_clients (id, provider_id, name) values (md5('cli')::uuid, auth.uid(), 'Cliente Novo')$$, 'the id comes from the device');
select throws_ok($$insert into public.provider_clients (id, provider_id, name) values (md5('cli')::uuid, auth.uid(), 'Cliente Novo')$$,
                 '23505', null, 'so the same try again is not a second client');
select tests.authenticate_as('provider_a');
select is_empty($$update public.provider_clients set name = 'Outro' where id = md5('cli')::uuid returning id$$, 'and the id of someone else opens nothing');
select tests.clear_authentication();

select * from finish();
rollback;
