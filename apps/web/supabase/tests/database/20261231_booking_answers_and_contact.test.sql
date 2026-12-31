-- Who may answer a booking and until when, until when its notes and its address change, which new bookings are taken, and what a block
-- closes of the contact between the two sides. Every state is reached through the calls of the app; the owner role only moves dates to the past and
-- the switches of the platform. Fictitious data.
begin;
select plan(148);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');
select tests.setup_fixture();

create temp table ids (name text primary key, id uuid);
grant all on ids to anon, authenticated, service_role;
create function pg_temp.i(p text) returns uuid language sql stable as $$ select id from pg_temp.ids where name = p $$;

select tests.create_user('client_' || k, 'Cliente ' || upper(k), '55119000001' || lpad(ascii(k)::text, 3, '0')) from unnest(array['c', 'd', 'e', 'f', 'g', 'h', 'j', 'k', 'l']) k;
select tests.create_user('manager', 'Gestora de Teste', '5511900000200');
insert into public.provider_occupations (provider_id, occupation_slug, approved)
values (tests.uid('provider_a'), 't-cuidado', true), (tests.uid('provider_d'), 't-cuidado', true), (tests.uid('provider_b'), 't-reparo', true);
-- The professionals who take bookings work every day from 8h to 18h, with a service of one hour
create function pg_temp.opens(p_who text) returns void language plpgsql as $$
begin
  perform tests.authenticate_as(p_who);
  insert into public.availability (provider_id, weekday, start_time, end_time) select auth.uid(), g, '08:00', '18:00' from generate_series(0, 6) g;
  insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit, duration_minutes, instant_booking)
  values (auth.uid(), 't-reparo', 'Reparo', 15000, 'hora', 60, true);
  perform tests.clear_authentication();
end $$;
select pg_temp.opens(k) from unnest(array['provider_b', 'provider_c', 'provider_d', 'provider_e']) k;
create function pg_temp.service(p_who text) returns uuid language sql stable security definer as $$
  select s.id from public.services s where s.provider_id = tests.uid(p_who) and s.title = 'Reparo' $$;

-- Each call below is made in the session of the person and answers with what came back: a value, or the code of the error
create function pg_temp.ask(p_who text, p_name text, p_provider text, p_period tstzrange) returns text language plpgsql as $$
declare v text := 'asked';
begin
  perform tests.authenticate_as(p_who);
  begin
    insert into pg_temp.ids values (p_name, public.book_direct(tests.uid(p_provider), pg_temp.service(p_provider), p_period, 'Tocar o interfone'));
  exception when others then v := sqlerrm;
  end;
  perform tests.clear_authentication();
  return v;
end $$;
create function pg_temp.move(p_who text, p_booking text, p_to public.booking_status) returns text language plpgsql as $$
declare v text;
begin
  if p_who = 'service' then perform tests.authenticate_service(); else perform tests.authenticate_as(p_who); end if;
  begin
    v := public.transition_booking(pg_temp.i(p_booking), p_to)::text;
  exception when others then v := sqlerrm;
  end;
  perform tests.clear_authentication();
  return v;
end $$;
create function pg_temp.note(p_who text, p_booking text, p_text text) returns text language plpgsql as $$
declare v text;
begin
  perform tests.authenticate_as(p_who);
  begin
    update public.bookings set notes = p_text where id = pg_temp.i(p_booking) returning notes into v;
  exception when others then v := sqlerrm;
  end;
  perform tests.clear_authentication();
  return v;
end $$;
create function pg_temp.block(p_who text, p_provider text) returns void language plpgsql as $$
begin
  perform tests.authenticate_as(p_who);
  perform public.block_provider(tests.uid(p_provider));
  perform tests.clear_authentication();
end $$;
create function pg_temp.unblock(p_who text) returns void language plpgsql as $$
begin
  perform tests.authenticate_as(p_who);
  perform public.unblock_user(b.ref) from public.my_blocks() b;
  perform tests.clear_authentication();
end $$;
create function pg_temp.open_request(p_who text, p_name text) returns void language plpgsql as $$
begin
  perform tests.authenticate_as(p_who);
  with r as (insert into public.requests (occupation_slug, neighborhood_id, description)
             values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Trocar a torneira da cozinha, que pinga.') returning id)
  insert into pg_temp.ids select p_name, id from r;
  perform tests.clear_authentication();
end $$;
-- A professional blocks a client from the card of a request, without learning who it is
create function pg_temp.block_author(p_who text, p_request text) returns void language plpgsql as $$
begin
  perform tests.authenticate_as(p_who);
  perform public.block_request_author(pg_temp.i(p_request));
  perform tests.clear_authentication();
end $$;
create function pg_temp.st(p text) returns text language sql stable as $$ select status::text from public.bookings where id = pg_temp.i(p) $$;
create function pg_temp.day(p_week int, p_day int, p_hour int default 9) returns tstzrange language sql stable as $$
  select tests.sp_period(tests.at(p_week, p_day, lpad(p_hour::text, 2, '0') || ':00'), 1) $$;

-- ================================================================ 1. an empty side of a booking is nobody
select tests.authenticate_as('provider_a');
insert into public.provider_clients (provider_id, name) values (auth.uid(), 'Dona Maria');
insert into ids select 'crm', id from public.provider_clients where name = 'Dona Maria';
insert into ids select k, public.create_own_booking(pg_temp.i('crm'), 't-reparo', pg_temp.day(4, d), 12000, 'Recado meu') from (values ('own', 0), ('own_done', 1), ('own_2', 2)) v(k, d);
select tests.clear_authentication();
select pg_temp.move('provider_a', 'own_done', 'in_progress'), pg_temp.move('provider_a', 'own_done', 'completed');
select is(pg_temp.move('client_b', 'own', 'canceled'), 'not_allowed', 'a job of the own agenda is cancelled by nobody else');
select is(pg_temp.move('client_b', 'own_done', 'disputed'), 'not_allowed', 'nor reported as a problem');
select is(pg_temp.move('client_b', 'own_done', 'released'), 'not_allowed', 'nor confirmed');
select is(pg_temp.st('own') || '/' || pg_temp.st('own_done'), 'accepted/completed', 'both stay as they were');
select is(pg_temp.move('provider_a', 'own_2', 'canceled'), 'canceled', 'the professional goes on answering for the own agenda');

-- A client deletes the account: one request without an answer and one job done stay without a client
select is(pg_temp.ask('client_c', 'left_open', 'provider_c', pg_temp.day(5, 0)), 'asked', 'a client asks for a job');
select pg_temp.ask('client_c', 'left_done', 'provider_c', pg_temp.day(5, 1));
select pg_temp.move('provider_c', 'left_done', s::public.booking_status) from unnest(array['accepted', 'in_progress', 'completed']) s;
-- And a professional: one job done stays without a professional
select pg_temp.ask('client_d', 'alone', 'provider_b', pg_temp.day(5, 0));
select pg_temp.move('provider_b', 'alone', s::public.booking_status) from unnest(array['accepted', 'in_progress', 'completed']) s;
create function pg_temp.closes_account(p_who text) returns void language plpgsql as $$
declare v_id uuid := tests.uid(p_who);
begin
  perform tests.authenticate_service();
  perform public.cancel_unpaid_accepted_bookings_for_user(v_id);
  perform public.anonymize_user(v_id);
  perform tests.clear_authentication();
end $$;
select pg_temp.closes_account(k) from unnest(array['client_c', 'provider_b']) k;
delete from auth.users where id in (tests.uid('client_c'), tests.uid('provider_b'));
select is((select count(*)::int from public.bookings where id in (pg_temp.i('left_open'), pg_temp.i('left_done'), pg_temp.i('alone'))
             and (client_id is null or provider_id is null)), 3, 'the three stay, each with an empty side');
select is(pg_temp.move('client_b', 'left_done', 'disputed'), 'not_allowed', 'nobody else answers for the client who left');
select is(pg_temp.move('client_b', 'alone', 'canceled'), 'not_allowed', 'nor for the professional who left');
select is(pg_temp.st('left_done') || '/' || pg_temp.st('alone'), 'completed/completed', 'both stay as they were');
select is(pg_temp.move('client_d', 'alone', 'released'), 'released', 'the side that is still there goes on answering');

-- ================================================================ 2. accepting a request
select is(pg_temp.move('provider_c', 'left_open', 'accepted'), 'invalid_transition', 'a request whose client deleted the account is not accepted');
select is(pg_temp.move('provider_c', 'left_open', 'canceled'), 'canceled', 'and it can be declined');
select pg_temp.ask('client_d', 'closing', 'provider_d', pg_temp.day(5, 2));
select pg_temp.closes_account('client_d');
select is(pg_temp.move('provider_d', 'closing', 'accepted'), 'invalid_transition', 'the same while the deletion of the account is being finished');
select is(pg_temp.move('provider_d', 'closing', 'canceled'), 'canceled', 'which can be declined too');

-- A block made after the request, by the client
select pg_temp.ask('client_a', 'agreed', 'provider_c', pg_temp.day(6, 0));
select is(pg_temp.move('provider_c', 'agreed', 'accepted'), 'accepted', 'a request of today is accepted');
select pg_temp.ask('client_a', 'waiting', 'provider_c', pg_temp.day(6, 1)), pg_temp.ask('client_a', 'waiting_2', 'provider_c', pg_temp.day(6, 2));
select pg_temp.block('client_a', 'provider_c');
select is(pg_temp.move('provider_c', 'waiting', 'accepted'), 'not_allowed', 'a request is not accepted across a block');
select is(pg_temp.move('provider_c', 'waiting', 'canceled'), 'canceled', 'and it can be declined');
select is(pg_temp.move('provider_c', 'waiting', 'accepted'), 'invalid_transition', 'after which there is no request to accept');
select is(pg_temp.move('client_a', 'waiting_2', 'canceled'), 'canceled', 'or cancelled by the client');
select is(pg_temp.move('provider_c', 'agreed', 'in_progress'), 'in_progress', 'what was agreed before the block goes on');
select is(pg_temp.move('provider_c', 'agreed', 'completed'), 'completed', 'until the end');
select is(pg_temp.move('client_a', 'agreed', 'disputed'), 'disputed', 'and the client can still tell a problem with it');
-- By the professional
select pg_temp.open_request('client_b', 'req_b');
select pg_temp.ask('client_b', 'other_way', 'provider_d', pg_temp.day(6, 0)), pg_temp.ask('client_b', 'other_agreed', 'provider_d', pg_temp.day(6, 1)), pg_temp.ask('client_b', 'other_later', 'provider_d', pg_temp.day(6, 2));
select pg_temp.move('provider_d', 'other_agreed', 'accepted');
select pg_temp.block_author('provider_d', 'req_b');
select is(pg_temp.move('provider_d', 'other_way', 'accepted'), 'not_allowed', 'the same when the block is of the professional');
select is(pg_temp.move('provider_d', 'other_agreed', 'canceled'), 'canceled', 'who still cancels what was agreed');
select pg_temp.unblock('provider_d');
select is(pg_temp.move('provider_d', 'other_later', 'accepted'), 'accepted', 'without the block a request is accepted');

-- A request that expired
select pg_temp.ask('client_e', 'old', 'provider_c', pg_temp.day(7, 0)), pg_temp.ask('client_e', 'almost', 'provider_c', pg_temp.day(7, 1)), pg_temp.ask('client_e', 'started', 'provider_c', pg_temp.day(7, 2));
update public.bookings set created_at = now() - interval '48 hours 1 minute' where id = pg_temp.i('old');
update public.bookings set created_at = now() - interval '47 hours 59 minutes' where id = pg_temp.i('almost');
update public.bookings set period = tstzrange(now() - interval '1 minute', now() + interval '59 minutes') where id = pg_temp.i('started');
select is(pg_temp.move('provider_c', 'old', 'accepted'), 'invalid_transition', 'after 48 hours a request is over, also before the scheduler passes');
select is(pg_temp.move('provider_c', 'started', 'accepted'), 'invalid_transition', 'and so is one whose time has come');
select is(pg_temp.move('provider_c', 'almost', 'accepted'), 'accepted', 'inside the 48 hours it is accepted');
select is(pg_temp.move('provider_c', 'old', 'canceled'), 'canceled', 'one that is over can still be declined');
select tests.authenticate_as('admin');
select lives_ok($$select public.transition_booking(pg_temp.i('started'), 'accepted', 'Combinado por telefone')$$, 'and the team can still accept one, with a reason');
select tests.clear_authentication();

-- ================================================================ 3. the notes are written while the job is alive
select pg_temp.ask('client_f', 'job', 'provider_d', pg_temp.day(7, 0));
select is(pg_temp.note('client_f', 'job', 'Portão azul'), 'Portão azul', 'the client changes the notes of the request');
select pg_temp.move('provider_d', 'job', 'accepted');
select is(pg_temp.note('provider_d', 'job', 'Levo a escada'), 'Levo a escada', 'the professional writes on the agreed job');
select pg_temp.move('service', 'job', 'paid');
select is(pg_temp.note('client_f', 'job', 'Pode entrar'), 'Pode entrar', 'both write after the payment');
select pg_temp.move('provider_d', 'job', 'in_progress');
select is(pg_temp.note('provider_d', 'job', 'Falta uma peça'), 'Falta uma peça', 'and during the job');
select pg_temp.move('provider_d', 'job', 'completed');
select is(pg_temp.note('client_f', 'job', 'Outro texto'), 'not_allowed', 'when the work is done the client does not change them');
select is(pg_temp.note('provider_d', 'job', 'Outro texto'), 'not_allowed', 'nor does the professional');
select is(pg_temp.note('client_f', 'job', 'Falta uma peça'), 'Falta uma peça', 'saving the same text is not a change');
select pg_temp.move('client_f', 'job', 'disputed');
select is(pg_temp.note('provider_d', 'job', 'Outro texto'), 'not_allowed', 'they stay as they were while a problem is settled');
select pg_temp.ask('client_f', 'job_2', 'provider_d', pg_temp.day(7, 1)), pg_temp.ask('client_f', 'job_3', 'provider_d', pg_temp.day(7, 2));
select pg_temp.move('provider_d', 'job_2', 'canceled');
select is(pg_temp.note('provider_d', 'job_2', 'Outro texto'), 'not_allowed', 'and on a job that was cancelled');
select pg_temp.move('provider_d', 'job_3', 'accepted'), pg_temp.block('client_f', 'provider_d');
select is(pg_temp.note('provider_d', 'job_3', 'Outro texto'), 'not_allowed', 'after a block the professional writes nothing to the client');
select is(pg_temp.note('client_f', 'job_3', 'Outro texto'), 'not_allowed', 'nor the client to the professional');
select pg_temp.unblock('client_f');
select is(pg_temp.note('client_f', 'job_3', 'Portão verde'), 'Portão verde', 'without the block the job goes on as before');
select pg_temp.move('provider_d', 'job_3', s::public.booking_status) from unnest(array['in_progress', 'completed']) s;
select pg_temp.move('client_f', 'job_3', 'released');
select is(pg_temp.note('client_f', 'job_3', 'Outro texto'), 'not_allowed', 'nor when the client confirmed the job');
select is(pg_temp.note('provider_a', 'own_done', 'Usei duas latas'), 'Usei duas latas', 'the own agenda stays a notebook of the professional');
-- The address of the visit has free text too. The answer is what the client reads afterwards: the street, and if it can be corrected
create function pg_temp.address(p_who text, p_booking text, p_street text default null) returns text language plpgsql as $$
declare v text;
begin
  perform tests.authenticate_as(p_who);
  begin
    if p_street is not null then perform public.set_booking_address(pg_temp.i(p_booking), p_street, '10'); end if;
    select concat_ws(', ', a ->> 'street', a ->> 'editable') into v from public.booking_address(pg_temp.i(p_booking)) a;
  exception when others then v := sqlerrm;
  end;
  perform tests.clear_authentication();
  return v;
end $$;
select pg_temp.ask('client_f', 'home', 'provider_d', pg_temp.day(7, 3)), pg_temp.ask('client_f', 'home_2', 'provider_d', pg_temp.day(7, 4));
select pg_temp.move('provider_d', 'home', 'accepted'), pg_temp.move('provider_d', 'home_2', 'accepted');
select is(pg_temp.address('client_f', 'home', 'Rua Um'), 'Rua Um, true', 'the client sends the address of an agreed job');
select is(pg_temp.address('client_f', 'home', 'Rua Dois'), 'Rua Dois, true', 'and corrects it');
select pg_temp.block('client_f', 'provider_d');
select is(pg_temp.address('client_f', 'home', 'Outro texto'), 'not_allowed', 'after a block it is not written again');
select is(pg_temp.address('client_f', 'home'), 'Rua Dois, false', 'the client reads that it does not change');
select is(pg_temp.address('provider_d', 'home'), 'Rua Dois, false', 'and the professional goes on reading where the job is');
select is(pg_temp.address('client_f', 'home_2', 'Rua Três'), 'Rua Três, false', 'one that was missing can still be sent, because the job goes on');
select is(pg_temp.address('client_f', 'home_2', 'Outro texto'), 'not_allowed', 'only once');
update public.bookings set period = tstzrange(now() - interval '8 days', now() - interval '6 days 23 hours') where id = pg_temp.i('home');
select is(pg_temp.address('provider_d', 'home'), 'Rua Dois, false', 'the professional reads the address until 7 days after the agreed end');
update public.bookings set period = tstzrange(now() - interval '7 days 2 hours', now() - interval '7 days 1 hour') where id = pg_temp.i('home');
select is(pg_temp.address('provider_d', 'home'), '', 'and not after them, whatever the status of the job');
select is(pg_temp.address('client_f', 'home'), 'Rua Dois, false', 'the client goes on reading the own address');
select pg_temp.unblock('client_f');
select is(pg_temp.address('client_f', 'home', 'Rua Um'), 'Rua Um, true', 'without the block it is corrected as before');
select is(pg_temp.address('provider_d', 'home'), 'Rua Um, false', 'and read as before');
select pg_temp.open_request('client_f', 'req_f'), pg_temp.block_author('provider_d', 'req_f');
select is(pg_temp.address('provider_d', 'home'), '', 'a block of the professional closes it at the same time');
select pg_temp.unblock('provider_d');
select pg_temp.block('client_f', 'provider_d'), pg_temp.closes_account('client_f');
select is((select count(notes)::int from public.bookings where id in (pg_temp.i('job'), pg_temp.i('job_2'), pg_temp.i('job_3'))), 0, 'the deletion of the account clears the notes in every case');
select is((select count(*)::int from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r(name)
            where p.oid = to_regprocedure('private.guard_booking_notes()') and not has_function_privilege(r.name, p.oid, 'execute')), 3,
          'the rule of the notes is called by its trigger, and by no role of the API');

-- ================================================================ 4. a service that left the catalog
create function pg_temp.instant(p_who text, p_period tstzrange) returns text language plpgsql as $$
declare v text;
begin
  perform tests.authenticate_as(p_who);
  begin
    v := public.book_instant(tests.uid('provider_c'), pg_temp.service('provider_c'), p_period, 15000, tests.neighborhood('t-bairro-1'))::text;
  exception when others then v := sqlerrm;
  end;
  perform tests.clear_authentication();
  return v;
end $$;
update public.platform_settings set value = 'true' where key = 'instant_booking_enabled';
insert into public.platform_settings (key, value) select 'instant_booking_enabled', 'true' on conflict (key) do nothing;
select pg_temp.ask('client_g', 'before', 'provider_c', pg_temp.day(8, 0));
insert into ids select 'instant', pg_temp.instant('client_g', pg_temp.day(8, 1))::uuid;
select is(pg_temp.st('instant'), 'accepted', 'an instant booking of a service in the catalog');
update public.occupations set is_active = false where slug = 't-reparo';
select is(pg_temp.ask('client_g', 'after', 'provider_c', pg_temp.day(8, 2)), 'service_retired', 'a service that left the catalog takes no new request');
select is(pg_temp.instant('client_g', pg_temp.day(8, 3)), 'service_retired', 'nor an instant booking');
select is(pg_temp.instant('client_g', pg_temp.day(8, 1)), pg_temp.i('instant')::text, 'the same tap again gives the booking it had already made');
select is(pg_temp.move('provider_c', 'before', 'accepted'), 'accepted', 'what was asked before goes on');
update public.occupations set is_active = true where slug = 't-reparo';
select is(pg_temp.ask('client_g', 'again', 'provider_c', pg_temp.day(8, 4)), 'asked', 'back in the catalog, it takes requests');

-- ================================================================ 5. a day off and the acceptance of a proposal
select pg_temp.open_request('client_h', 'req_h');
select tests.authenticate_as('provider_e');
with p as (insert into public.proposals (request_id, price_cents) values (pg_temp.i('req_h'), 9000) returning id) insert into ids select 'proposal', id from p;
insert into public.time_off (provider_id, period) values (auth.uid(), tstzrange(tests.sp(tests.at(9, 1, '00:00')), tests.sp(tests.at(9, 2, '00:00'))));
select tests.clear_authentication();
create function pg_temp.take(p_who text, p_period tstzrange) returns text language plpgsql as $$
declare v text := 'booked';
begin
  perform tests.authenticate_as(p_who);
  begin
    insert into pg_temp.ids values ('taken', public.accept_proposal(pg_temp.i('proposal'), p_period));
  exception when others then v := sqlerrm;
  end;
  perform tests.clear_authentication();
  return v;
end $$;
select is(pg_temp.take('client_h', pg_temp.day(9, 1)), 'slot_unavailable', 'a proposal is not accepted for a day off of the professional');
select is((select p.status::text || '/' || r.status::text from public.proposals p join public.requests r on r.id = p.request_id where p.id = pg_temp.i('proposal')),
          'sent/open', 'the proposal and the request stay open for another day');
-- a day off of somebody else, at the same hour, says nothing about this professional
insert into public.time_off (provider_id, period) values (tests.uid('provider_c'), pg_temp.day(9, 2, 8));
select is(pg_temp.take('client_h', pg_temp.day(9, 2, 8)), 'booked', 'which is accepted, from the hour the day off ends');
select is(pg_temp.st('taken'), 'accepted', 'as a booking');
-- A closed account whose sign-in is still there: its open request is canceled with it, and it hires nobody with another one either
select pg_temp.open_request('client_l', 'req_l');
select tests.authenticate_as('provider_e');
with p as (insert into public.proposals (request_id, price_cents) values (pg_temp.i('req_l'), 9000) returning id) insert into ids select 'proposal_l', id from p;
select tests.clear_authentication();
select pg_temp.closes_account('client_l');
create function pg_temp.hires(p_who text) returns text language plpgsql as $$
declare v text := 'booked';
begin
  perform tests.authenticate_as(p_who);
  begin
    perform public.accept_proposal(pg_temp.i('proposal_l'), pg_temp.day(9, 3));
  exception when others then v := sqlerrm;
  end;
  perform tests.clear_authentication();
  return v;
end $$;
select matches(pg_temp.hires('client_l'), '^(request_not_open|not_allowed)$', 'a proposal to somebody who closed the account is not accepted');
update public.requests set status = 'open' where id = pg_temp.i('req_l');
select is(pg_temp.hires('client_l'), 'not_allowed', 'nor when the request is open');
select is(pg_temp.hires('client_h'), 'not_allowed', 'nor by somebody else');
-- Two sessions at the same time do not fit in this file, so this keeps the order in which the rows are locked, without the comments
select matches(regexp_replace(pg_get_functiondef('public.accept_proposal(uuid, tstzrange)'::regprocedure), '--[^\n]*', '', 'g'),
               'for no key update of r;.*from public\.proposals [^;]*for update;.*from public\.profiles [^;]*for no key update;.*from public\.providers [^;]*for no key update;',
               'the request, the proposal, the client and the professional are locked in this order, as in the other calls');
select matches(regexp_replace(pg_get_functiondef(f::regprocedure), '--[^\n]*', '', 'g'),
               'from public\.profiles [^;]*for no key update;.*from public\.providers [^;]*for no key update;',
               f || ' holds the client without stopping the notices to the client')
  from unnest(array['public.book_direct(uuid, uuid, tstzrange, text, uuid)', 'public.book_instant(uuid, uuid, tstzrange, integer, uuid, text)']) f;

-- ================================================================ 6. the closing of a team shift that was worked
create function pg_temp.team(p_who text, p_do text, p_data jsonb) returns text language plpgsql as $$
declare v jsonb;
begin
  perform tests.authenticate_as(p_who);
  begin
    if p_do in ('create_team', 'invite', 'join') then v := public.team_shifts_action(p_do, p_data); else v := public.team_attendance_action(p_do, p_data); end if;
  exception when others then v := jsonb_build_object('error', sqlerrm);
  end;
  perform tests.clear_authentication();
  return coalesce(v ->> 'error', v ->> 'booking_id', v ->> 'code', v ->> 'id', 'ok');
end $$;
insert into ids select 'team', pg_temp.team('manager', 'create_team', '{"name":"Equipe","unit":"Unidade 1","sector":"Diurno"}')::uuid;
select is(pg_temp.team('provider_d', 'join', jsonb_build_object('code', pg_temp.team('manager', 'invite', jsonb_build_object('team_id', pg_temp.i('team'))))),
          pg_temp.i('team')::text, 'a professional joins the team');
-- Two confirmed shifts of yesterday and of the day before: the app only publishes from now on
insert into ids values ('shift_1', gen_random_uuid()), ('shift_2', gen_random_uuid());
insert into private.team_shifts (id, team_id, provider_id, occupation_slug, period, rate_cents, intermediated, status)
select pg_temp.i('shift_' || n), pg_temp.i('team'), tests.uid('provider_d'), 't-cuidado',
       tstzrange(now() - make_interval(days => n, hours => 4), now() - make_interval(days => n)), 50000, true, 'confirmed' from generate_series(1, 2) n;
select is(pg_temp.team('provider_d', 'mark', jsonb_build_object('shift_id', pg_temp.i('shift_' || n), 'kind', k, 'method', 'manual', 'reason', 'Sem sinal',
            'worked_at', now() - make_interval(days => n, hours => case k when 'in' then 4 else 0 end))), 'ok', format('the professional records the shift %s, %s', n, k))
  from generate_series(1, 2) n, unnest(array['in', 'out']) k;
select is(pg_temp.team('manager', 'validate', jsonb_build_object('shift_id', pg_temp.i('shift_' || n))), 'ok', format('the manager validates the shift %s', n)) from generate_series(1, 2) n;
create function pg_temp.reads(p_who text, p_whom text) returns boolean language plpgsql as $$
declare
  v_whom uuid := tests.uid(p_whom);
  v boolean;
begin
  perform tests.authenticate_as(p_who);
  v := exists (select from public.profiles p where p.id = v_whom and p.full_name is not null);
  perform tests.clear_authentication();
  return v;
end $$;
select pg_temp.block('manager', 'provider_d');
insert into ids select 'closed', case when v ~ '^[0-9a-f-]{36}$' then v::uuid end from pg_temp.team('manager', 'close', jsonb_build_object('shift_id', pg_temp.i('shift_1'))) v;
select is(pg_temp.st('closed'), 'accepted', 'a block of the manager does not leave the shift without its closing');
select is(pg_temp.team('manager', 'close', jsonb_build_object('shift_id', pg_temp.i('shift_1'))), pg_temp.i('closed')::text, 'closing it again gives the same booking');
create function pg_temp.crm_of(p_provider text, p_client text) returns text language sql as $$
  select c.name || '/' || coalesce(c.phone, 'no phone') from public.provider_clients c where c.provider_id = tests.uid(p_provider) and c.client_id = tests.uid(p_client) $$;
select is(pg_temp.reads('provider_d', 'manager') or pg_temp.reads('manager', 'provider_d'), false, 'and it does not open the contact of the two');
select is(pg_temp.crm_of('provider_d', 'manager'), 'Cliente da plataforma/no phone', 'nor copies it to the list of clients of the professional');
select is(pg_temp.ask('manager', 'new_one', 'provider_d', pg_temp.day(10, 0)), 'not_allowed', 'a new booking is still refused across the block');
select pg_temp.unblock('manager');
select is(pg_temp.reads('provider_d', 'manager') and pg_temp.reads('manager', 'provider_d'), true, 'without the block the contact is that of any agreed job');
select pg_temp.open_request('manager', 'req_m'), pg_temp.block_author('provider_d', 'req_m');
insert into ids select 'closed_2', case when v ~ '^[0-9a-f-]{36}$' then v::uuid end from pg_temp.team('manager', 'close', jsonb_build_object('shift_id', pg_temp.i('shift_2'))) v;
select is(pg_temp.st('closed_2'), 'accepted', 'nor does a block of the professional');
insert into private.shift_members (team_id, user_id) values (pg_temp.i('team'), tests.uid('provider_e'));
insert into public.provider_occupations (provider_id, occupation_slug, approved) values (tests.uid('provider_e'), 't-cuidado', true) on conflict (provider_id, occupation_slug) do update set approved = true;
insert into ids values ('shift_3', gen_random_uuid());
insert into private.team_shifts (id, team_id, provider_id, occupation_slug, period, rate_cents, intermediated, status)
select pg_temp.i('shift_3'), pg_temp.i('team'), tests.uid('provider_e'), 't-cuidado', tstzrange(now() - interval '3 days 4 hours', now() - interval '3 days'), 50000, true, 'confirmed';
do $x$ begin
  perform pg_temp.team('provider_e', 'mark', jsonb_build_object('shift_id', pg_temp.i('shift_3'), 'kind', k, 'method', 'manual', 'reason', 'Sem sinal',
            'worked_at', now() - make_interval(days => 3, hours => case k when 'in' then 4 else 0 end))) from unnest(array['in', 'out']) k;
  perform pg_temp.team('manager', 'validate', jsonb_build_object('shift_id', pg_temp.i('shift_3')));
  perform pg_temp.team('manager', 'close', jsonb_build_object('shift_id', pg_temp.i('shift_3')));
end $x$;
select is(pg_temp.crm_of('provider_e', 'manager'), 'Gestora de Teste/5511900000200', 'without a block the closing copies the contact, as any agreed job');

-- ================================================================ 7. a job of the own agenda has a beginning and an end
create function pg_temp.own(p_period tstzrange) returns text language plpgsql as $$
declare v text := 'written';
begin
  perform tests.authenticate_as('provider_a');
  begin
    perform public.create_own_booking(pg_temp.i('crm'), 't-reparo', p_period, 12000);
  exception when others then v := sqlerrm;
  end;
  perform tests.clear_authentication();
  return v;
end $$;
select is(pg_temp.own(pg_temp.day(10, 0)), 'written', 'one day is written');
select is(pg_temp.own(tstzrange(lower(pg_temp.day(11, 0)), lower(pg_temp.day(11, 0)) + interval '60 days')), 'written', 'and up to 60 days');
select is(pg_temp.own(tstzrange(lower(pg_temp.day(21, 0)), lower(pg_temp.day(21, 0)) + interval '60 days 1 minute')), 'invalid_input', 'and no more than that');
select is(pg_temp.own(tstzrange(lower(pg_temp.day(40, 0)), 'infinity')), 'invalid_input', 'a job without an end is not written');
select is(pg_temp.own(tstzrange('-infinity', now())), 'invalid_input', 'nor one without a beginning');
select is(pg_temp.own('[infinity,infinity]'), 'invalid_input', 'nor one on no date');
select is(pg_temp.own('empty'), 'invalid_input', 'nor one without a duration');
select is(pg_temp.own(tstzrange(lower(pg_temp.day(40, 0)), null)), 'invalid_input', 'nor one that leaves the end open');
select is(pg_temp.own(tstzrange(null, lower(pg_temp.day(40, 0)))), 'invalid_input', 'or the beginning');
select throws_ok($$select tests.make_booking('provider_e', 'client_a', 't-reparo', tstzrange(now() + interval '400 days', 'infinity'))$$, 'P0001',
                 'invalid_input', 'the same holds for whoever else writes a booking');
select throws_ok($$select tests.make_booking('provider_e', 'client_a', 't-reparo', tstzrange('-infinity', now() + interval '400 days'))$$, 'P0001',
                 'invalid_input', 'without an end or without a beginning');
select throws_ok(format($$update public.bookings set period = tstzrange(lower(period), 'infinity') where id = %L$$, pg_temp.i('own_done')), 'P0001',
                 'invalid_input', 'or moves one to a day that never ends');
select is((select count(*)::int from private.local_days(tstzrange(now(), 'infinity'))), 0, 'and the weekly limit finds no day to count in one without an end');
select is((select count(*)::int from private.local_days(tstzrange('-infinity', now()))), 0, 'nor in one without a beginning');
-- Only what is written is looked at: a row of before the rule can still be started, paid, cancelled or finished
alter table public.bookings disable trigger bookings_05_period;
update public.bookings set period = tstzrange('2100-01-01', 'infinity') where id = pg_temp.i('own_done');
alter table public.bookings enable trigger bookings_05_period;
select lives_ok(format('update public.bookings set status = %L where id = %L', s, pg_temp.i('own_done')),
                format('and one written before the rule can become %s', s)) from unnest(array['in_progress', 'paid', 'canceled', 'released', 'completed']) s;
select is_empty($$select conname from pg_constraint where conrelid = 'public.bookings'::regclass and not convalidated and pg_get_constraintdef(oid) like '%isfinite%'$$,
                'no check of the table asks for the two dates, which would stop the return of a copy that has such a row');

-- ================================================================ 8. the contact between the two sides, with and without a block
-- Everything ended in the past below is moved there by the owner role; who reads whom is asked in the session of each one
create function pg_temp.contact(p_a text, p_b text) returns text language sql as $$
  select case when a and b then 'both' when a or b then 'one' else 'none' end from (select pg_temp.reads(p_a, p_b) a, pg_temp.reads(p_b, p_a) b) x $$;
select pg_temp.ask('client_j', 'visit', 'provider_e', pg_temp.day(12, 0));
select is(pg_temp.contact('client_j', 'provider_e'), 'none', 'a request without an answer shares no contact');
select pg_temp.move('provider_e', 'visit', 'accepted');
select is(pg_temp.contact('client_j', 'provider_e'), 'both', 'an accepted one shares it');
select pg_temp.move('provider_e', 'visit', 'in_progress'), pg_temp.move('provider_e', 'visit', 'completed');
create function pg_temp.contact_of(p_status text, p_ended interval) returns text language plpgsql as $$
begin
  update public.bookings set status = p_status::public.booking_status, period = tstzrange(now() - p_ended - interval '1 hour', now() - p_ended) where id = pg_temp.i('visit');
  return pg_temp.contact('client_j', 'provider_e');
end $$;
select is(pg_temp.contact_of(s, e::interval), w, format('without a block, a job %s that ended %s ago: %s', s, e, w))
  from (values (1, 'completed', '400 days', 'both'), (2, 'released', '400 days', 'both'), (3, 'canceled', '1 hour', 'none')) v(n, s, e, w) order by n;
select pg_temp.block('client_j', 'provider_c');
select is(pg_temp.contact_of('released', '1 day'), 'both', 'a block of somebody else changes nothing here');
select pg_temp.block('client_j', 'provider_e');
-- The end that counts is the one agreed, whatever the status of the job
select is(pg_temp.contact_of(s, e::interval), w, format('after a block of the client, a job %s that ended %s ago: %s', s, e, w))
  from (values (1, 'accepted', '-2 days', 'both'), (2, 'accepted', '6 days 23 hours', 'both'), (3, 'accepted', '7 days 1 hour', 'none'),
               (4, 'paid', '6 days 23 hours', 'both'), (5, 'paid', '7 days 1 hour', 'none'),
               (6, 'in_progress', '6 days 23 hours', 'both'), (7, 'in_progress', '7 days 1 hour', 'none'), (8, 'disputed', '30 days', 'both'),
               (9, 'completed', '6 days 23 hours', 'both'), (10, 'completed', '7 days 1 hour', 'none'), (11, 'released', '1 hour', 'none'), (12, 'canceled', '1 hour', 'none')) v(n, s, e, w) order by n;
select pg_temp.unblock('client_j');
select is(pg_temp.contact_of('released', '1 hour'), 'both', 'without the block the contact is there again');
select pg_temp.open_request('client_j', 'req_j'), pg_temp.block_author('provider_e', 'req_j');
select is(pg_temp.contact_of(s, e::interval), w, format('after a block of the professional, a job %s that ended %s ago: %s', s, e, w))
  from (values (1, 'in_progress', '6 days 23 hours', 'both'), (2, 'in_progress', '7 days 1 hour', 'none'), (3, 'completed', '6 days 23 hours', 'both'),
               (4, 'completed', '7 days 1 hour', 'none'), (5, 'released', '1 hour', 'none')) v(n, s, e, w) order by n;

-- A family and a caregiver
select tests.authenticate_as('client_k');
insert into public.households (name) values ('Casa de teste');
insert into ids select 'house', id from public.households where name = 'Casa de teste';
insert into public.shifts (household_id, period, rate_cents, caregiver_payout_cents) values (pg_temp.i('house'), tests.sp_period(tests.at(3, 0, '08:00'), 4), 30000, 24000);
insert into ids select 'care', id from public.shifts where household_id = pg_temp.i('house');
select public.offer_shift(pg_temp.i('care'), array[tests.uid('provider_a')]);
select tests.authenticate_as('provider_a');
select public.accept_shift_offer(pg_temp.i('care'));
select tests.clear_authentication();
select pg_temp.block('client_k', 'provider_a');
select is(pg_temp.contact('client_k', 'provider_a'), 'both', 'a care shift that is to come keeps the contact after a block');
create function pg_temp.care_ended(p_ended interval) returns text language plpgsql as $$
begin
  update public.shifts set period = tstzrange(now() - p_ended - interval '4 hours', now() - p_ended) where id = pg_temp.i('care');
  return pg_temp.contact('client_k', 'provider_a');
end $$;
select is(pg_temp.care_ended('6 days 23 hours'), 'both', 'and so does one that nobody has closed yet, for 7 days');
select is(pg_temp.care_ended('7 days 1 hour'), 'none', 'and no longer than that');
update public.shifts set status = 'checked_in' where id = pg_temp.i('care');
select is(pg_temp.care_ended('7 days 1 hour'), 'none', 'whatever the status of the shift');
update public.shifts set status = 'completed' where id = pg_temp.i('care');
select is(pg_temp.care_ended('6 days 23 hours'), 'both', 'a finished one keeps it for 7 days, the days the weekly summary reads');
select is(pg_temp.care_ended('7 days 1 hour'), 'none', 'and not after that');
select pg_temp.unblock('client_k');
select is(pg_temp.care_ended('400 days'), 'both', 'without a block an old shift is read as before');

-- ================================================================ 9. the account of a professional with an old job that has no end
select lives_ok($$select pg_temp.closes_account('provider_a')$$, 'the account goes away like any other');
select is((select count(notes)::int from public.bookings where provider_id = tests.uid('provider_a')), 0, 'and the notes of its jobs with it');
select ok(not pg_temp.reads('provider_a', 'client_k'), 'who closed the account does not read the family, while the sign-in is still there');
select pg_temp.unblock('provider_e');
select ok(pg_temp.reads('provider_e', 'client_j'), 'the client of a finished job is read');
select pg_temp.closes_account('provider_e');
select ok(not pg_temp.reads('provider_e', 'client_j'), 'and not after the professional closed the account');

select * from finish();
rollback;
