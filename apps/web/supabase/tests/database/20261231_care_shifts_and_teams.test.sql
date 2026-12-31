-- Care line and shift teams: shift offers respect a block and the approval of the caregiver, the notes of a shift change only
-- until it ends, its period has two dates, the declaration of adulthood has the date of the server, and a team keeps the marks
-- sent back, tells who still had a shift and ends its invitations when somebody is removed. Fictitious data.
begin;
select plan(106);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');
select tests.setup_fixture();

create temp table ids (name text primary key, id uuid, code text);
grant all on ids to authenticated, service_role;
create function pg_temp.id(p_name text) returns uuid language sql as $$ select id from ids where name = p_name $$;
-- What a call answers, or the code of the refusal
create function pg_temp.answer(p_sql text) returns text language plpgsql as $$
declare v_answer text;
begin
  execute p_sql into v_answer;
  return v_answer;
exception when others then
  return sqlerrm;
end $$;

-- The care line. The year of birth of who completes p_age years this year, and a person as the family registers and edits them
create function pg_temp.year(p_age int) returns int language sql as $$
  select extract(year from now() at time zone 'America/Sao_Paulo')::int - p_age $$;
create function pg_temp.register(p_name text, p_year int, p_declared timestamptz) returns text language sql as $$
  select pg_temp.answer(format('insert into public.care_recipients (household_id, first_name, birth_year, adult_declared_at)
                                values (%L, %L, %L, %L) returning first_name', pg_temp.id('house'), p_name, p_year, p_declared)) $$;
create function pg_temp.edit(p_name text, p_set text) returns text language sql as $$
  select pg_temp.answer(format('update public.care_recipients set %s where first_name = %L returning first_name', p_set, p_name)) $$;
-- A shift of any period, and the ones of this test: written by the family, offered, accepted, given up, with their notes. Each
-- one is in a week of its own, because the same caregiver works in the same house at most two days a week
create function pg_temp.period(p_period text) returns text language sql as $$
  select pg_temp.answer(format('insert into public.shifts (household_id, period, rate_cents) values (%L, %L, 1) returning %L',
                               pg_temp.id('house'), p_period, 'saved')) $$;
create function pg_temp.write(p_name text, p_week int, p_notes text default null) returns void language plpgsql as $$
declare v_id uuid;
begin
  insert into public.shifts (household_id, care_recipient_id, period, rate_cents, caregiver_payout_cents, notes)
  values (pg_temp.id('house'), pg_temp.id('person'), tests.sp_period(tests.at(7 + p_week, 0, '08:00'), 8), 20000, 20000, p_notes)
  returning id into v_id;
  insert into ids (name, id) values (p_name, v_id);
end $$;
create function pg_temp.offer(p_name text, p_who text) returns int language sql as $$
  select public.offer_shift(pg_temp.id(p_name), array(select tests.uid(k) from unnest(string_to_array(p_who, ' ')) k)) $$;
create function pg_temp.accept(p_name text) returns text language sql as $$
  select pg_temp.answer(format('select public.accept_shift_offer(%L)', pg_temp.id(p_name))) $$;
create function pg_temp.give_up(p_name text) returns text language sql as $$
  select pg_temp.answer(format('select public.cancel_shift(%L, %L)', pg_temp.id(p_name), 'Imprevisto')) $$;
create function pg_temp.annotate(p_name text, p_notes text) returns text language sql as $$
  select pg_temp.answer(format('update public.shifts set notes = %L where id = %L returning notes', p_notes, pg_temp.id(p_name))) $$;
-- What is saved, read by the test session: "offered: provider_c expired, provider_d offered"
create function pg_temp.state(p_name text) returns text language sql as $$
  select s.status || ': ' || coalesce((select string_agg(split_part(u.email, '@', 1) || ' ' || o.status, ', ' order by u.email)
                                         from public.shift_offers o join auth.users u on u.id = o.provider_id
                                        where o.shift_id = s.id), 'nobody')
    from public.shifts s where s.id = pg_temp.id(p_name) $$;
-- Time goes by: only the period moves, by the test session
create function pg_temp.move(p_name text, p_from interval, p_to interval) returns void language sql as $$
  update public.shifts set period = tstzrange(now() + p_from, now() + p_to) where id = pg_temp.id(p_name) $$;

-- Shift teams. The team of the test is "team"; the clock answers "{}" when there is nothing to tell
create function pg_temp.team(p_op text, p_data jsonb default '{}') returns jsonb language sql as $$
  select public.team_shifts_action(p_op, jsonb_build_object('team_id', pg_temp.id('team')) || p_data) $$;
create function pg_temp.invite(p_name text, p_team text default 'team') returns void language sql as $$
  insert into ids (name, code) select p_name, pg_temp.team('invite', jsonb_build_object('team_id', pg_temp.id(p_team))) ->> 'code' $$;
create function pg_temp.join_with(p_name text) returns text language sql as $$
  select pg_temp.answer(format('select public.team_shifts_action(%L, %L) ->> %L', 'join',
                               jsonb_build_object('code', (select code from ids where name = p_name)), 'id')) $$;
create function pg_temp.open_invites(p_team text) returns int language sql as $$
  select count(*)::int from private.shift_invites where team_id = pg_temp.id(p_team) $$;
create function pg_temp.clock(p_op text, p_name text, p_data jsonb default '{}') returns text language sql as $$
  select pg_temp.answer(format('select public.team_attendance_action(%L, %L)', p_op, jsonb_build_object('shift_id', pg_temp.id(p_name)) || p_data)) $$;
create function pg_temp.mark(p_name text, p_kind text, p_ago interval) returns text language sql as $$
  select pg_temp.clock('mark', p_name, jsonb_build_object('kind', p_kind, 'method', 'manual', 'worked_at', now() - p_ago,
                                                          'reason', 'Sem internet na recepção')) $$;
-- Published, applied for, chosen and confirmed, each step by who does it. Then the period moves, by the test session
create function pg_temp.book(p_name text, p_week int, p_who text, p_from interval default null, p_to interval default null)
returns void language plpgsql as $$
begin
  perform tests.authenticate_as('client_b');
  insert into ids (name, id) select p_name, (pg_temp.team('publish', jsonb_build_object(
    'starts_at', tests.sp(tests.at(30 + p_week, 0, '08:00')), 'ends_at', tests.sp(tests.at(30 + p_week, 0, '09:00')), 'rate_cents', 50000,
    'occupation_slug', 't-cuidado', 'intermediated', true, 'count', 1)) ->> 'id')::uuid;
  perform tests.authenticate_as(p_who);
  perform pg_temp.team('apply', jsonb_build_object('shift_id', pg_temp.id(p_name)));
  perform tests.authenticate_as('client_b');
  perform pg_temp.team('select', jsonb_build_object('shift_id', pg_temp.id(p_name), 'provider_id', tests.uid(p_who)));
  perform tests.authenticate_as(p_who);
  perform pg_temp.team('confirm', jsonb_build_object('shift_id', pg_temp.id(p_name)));
  perform tests.clear_authentication();
  if p_from is not null then
    update private.team_shifts set period = tstzrange(now() + p_from, now() + p_to) where id = pg_temp.id(p_name);
  end if;
end $$;
grant execute on function pg_temp.id(text), pg_temp.answer(text), pg_temp.register(text, int, timestamptz), pg_temp.edit(text, text),
  pg_temp.year(int), pg_temp.period(text), pg_temp.write(text, int, text), pg_temp.offer(text, text), pg_temp.accept(text),
  pg_temp.give_up(text), pg_temp.annotate(text, text), pg_temp.team(text, jsonb), pg_temp.invite(text, text), pg_temp.join_with(text),
  pg_temp.clock(text, text, jsonb), pg_temp.mark(text, text, interval) to authenticated;

insert into public.provider_occupations (provider_id, occupation_slug, approved)
select tests.uid(k), 't-cuidado', true from unnest('{provider_a,provider_b,provider_c,provider_d,provider_e}'::text[]) k;

-- 1. The person cared for ----------------------------------------------------------------------------------------------
select tests.authenticate_as('client_a');
insert into public.households (name, neighborhood_id) values ('Casa de teste', tests.neighborhood('t-bairro-1'));
insert into ids (name, id) select 'house', id from public.households where name = 'Casa de teste';
select is(pg_temp.register('Lúcia', null, '2020-01-01'), 'Lúcia', 'a person is registered with the declaration, without a year of birth');
insert into ids (name, id) select 'person', id from public.care_recipients where first_name = 'Lúcia';
select is((select adult_declared_at from public.care_recipients where first_name = 'Lúcia'), now(),
          'the declaration has the date of the server, whatever date the device has');
-- made three days ago: a date written again would show
select tests.clear_authentication();
alter table public.care_recipients disable trigger care_recipients_05_adult_declaration;
update public.care_recipients set adult_declared_at = now() - interval '3 days' where first_name = 'Lúcia';
alter table public.care_recipients enable trigger care_recipients_05_adult_declaration;
select tests.authenticate_as('client_a');
select is(pg_temp.edit('Lúcia', $$adult_declared_at = null, preferences = 'Gosta de rádio'$$), 'Lúcia', 'the family edits the person');
select is(pg_temp.edit('Lúcia', $$adult_declared_at = '2020-01-01', emergency_contact = 'Vizinha'$$), 'Lúcia', 'and edits the person again');
select is((select concat_ws(', ', adult_declared_at = now() - interval '3 days', preferences, emergency_contact) from public.care_recipients where first_name = 'Lúcia'),
          't, Gosta de rádio, Vizinha', 'both edits are saved, and the declaration stays as it was made');
select is(pg_temp.register('Paulo', pg_temp.year(18), now()), 'Paulo', 'who completes 18 years this year is accepted: only the year is known');
select is(pg_temp.register('Joana', pg_temp.year(17), now()), 'adult_declaration_required',
          'a year of birth that can only belong to a minor is refused, with the declaration too');
select is(pg_temp.edit('Paulo', format('birth_year = %s', pg_temp.year(10))), 'adult_declaration_required', 'and that year is refused in an edit too');
select is(pg_temp.edit('Paulo', 'birth_year = 1950'), 'Paulo', 'a correction to the year of an adult is accepted');
select tests.clear_authentication();

-- Registered before the declaration and before this rule: without a date, and one of them with the year of a minor
alter table public.care_recipients disable trigger care_recipients_05_adult_declaration;
insert into public.care_recipients (household_id, first_name, birth_year) values
  (pg_temp.id('house'), 'Antiga', 1940), (pg_temp.id('house'), 'Antigo', pg_temp.year(12));
alter table public.care_recipients enable trigger care_recipients_05_adult_declaration;
select tests.authenticate_as('client_a');
select is(pg_temp.edit('Antiga', $$preferences = 'Café sem açúcar', birth_year = 1941$$), 'Antiga',
          'who was registered before the declaration existed can still be edited');
select ok((select adult_declared_at is null from public.care_recipients where first_name = 'Antiga'), 'the edit does not write a declaration that nobody made');
select is(pg_temp.edit('Antiga', $$adult_declared_at = '2020-01-01'$$), 'Antiga', 'the declaration that was missing can be made later');
select is((select adult_declared_at from public.care_recipients where first_name = 'Antiga'), now(), 'and it has the date of the server');
select is(pg_temp.edit('Antigo', format('birth_year = %s, preferences = %L', pg_temp.year(12), 'Dominó')), 'Antigo',
          'a year saved before this rule does not stop the correction of the other fields');

-- 2. The period of a shift ---------------------------------------------------------------------------------------------
select is(pg_temp.period('[infinity,infinity]'), 'shift_too_long', 'a shift has an end date');
select is(pg_temp.period('[-infinity,-infinity]'), 'shift_too_long', 'and a start date');
select is(pg_temp.period(tests.sp_period(tests.at(60, 0, '08:00'), 24)::text), 'saved', 'a shift of one day is saved');
select tests.clear_authentication();
select is(pg_temp.period('[infinity,infinity]'), 'shift_too_long', 'the rule of the dates holds in a maintenance session too');
-- Three written before this rule: one without a date at the end, one without a date at the start, and one already done
alter table public.shifts disable trigger shifts_05_period_limit;
insert into ids (name, id) values ('endless', gen_random_uuid()), ('undated', gen_random_uuid()), ('over', gen_random_uuid());
insert into public.shifts (id, household_id, care_recipient_id, provider_id, period, status, rate_cents, notes) values
  (pg_temp.id('endless'), pg_temp.id('house'), null, null, '[infinity,infinity]', 'open', 1, null),
  (pg_temp.id('undated'), pg_temp.id('house'), (select id from public.care_recipients where first_name = 'Antigo'), null, '[-infinity,-infinity]',
   'open', 1, 'Interfone 3'),
  (pg_temp.id('over'), pg_temp.id('house'), null, tests.uid('provider_a'), '[infinity,infinity]', 'completed', 1, 'Interfone 4');
insert into ids (name, id) values ('taken', gen_random_uuid());
insert into public.shifts (id, household_id, provider_id, period, status, rate_cents) values
  (pg_temp.id('taken'), pg_temp.id('house'), tests.uid('provider_a'), '[infinity,infinity]', 'assigned', 1);
alter table public.shifts enable trigger shifts_05_period_limit;
select throws_ok(format($$insert into public.shifts (household_id, provider_id, period, status, rate_cents) values (%L, %L, %L, %L, 1)$$,
                        pg_temp.id('house'), tests.uid('provider_a'), v.period, v.status),
                 'P0001', 'shift_too_long', format('%s, in %s: not written', v.status, v.period))
  from (values ('assigned', '[-infinity,2031-01-06)'), ('assigned', '[2031-01-06,infinity]'), ('checked_in', '[infinity,infinity]')) v(status, period);
select throws_ok(format($$update public.shifts set status = 'assigned', provider_id = %L where id = %L$$, tests.uid('provider_a'), pg_temp.id('endless')),
                 'P0001', 'shift_too_long', 'and a shift that takes the days of a caregiver always has its dates');
select lives_ok(format('update public.shifts set status = %L where id = %L', s, pg_temp.id('taken')), format('one assigned before the rule can become %s', s))
  from unnest(array['checked_in', 'completed']) s;
select is_empty($$select conname from pg_constraint where conrelid = 'public.shifts'::regclass and not convalidated$$,
                'no check of the table asks for the dates, which would stop the return of a copy that has such a row');
delete from public.shifts where id = pg_temp.id('taken');
select tests.authenticate_as('client_a');
select is(pg_temp.give_up('endless'), 'canceled', 'the family can cancel a shift written without dates before this rule');
select lives_ok($$delete from public.care_recipients where first_name = 'Antigo'$$, 'and take out a person who was in one');

-- 3. A block between the family and the caregiver ------------------------------------------------------------------------
select tests.authenticate_as('client_a');
select pg_temp.write(v.name, v.week, v.notes)
  from (values ('pair', 1, null), ('only', 2, null), ('new', 3, null), ('kept', 4, 'Chave com a portaria'), ('done', 5, 'Almoço às 12h'),
               ('late', 6, 'Tocar a campainha'), ('off', 7, 'Interfone 12'), ('again', 8, null), ('nobody', 9, null),
               ('open_b', 10, null), ('open_bd', 11, null), ('agreed', 12, null)) v(name, week, notes);
select pg_temp.offer('pair', 'provider_c provider_d'), pg_temp.offer('only', 'provider_c'), pg_temp.offer('kept', 'provider_a'),
       pg_temp.offer('done', 'provider_d'), pg_temp.offer('late', 'provider_d');
select tests.authenticate_as('provider_a');
select is(pg_temp.accept('kept'), 'assigned', 'a caregiver accepts a shift before any block');
select is((select recipient_first_name from public.caregiver_shifts() where shift_id = pg_temp.id('kept')), 'Lúcia', 'and reads the first name of the person cared for');
select tests.authenticate_as('provider_d');
select is(pg_temp.accept('done') || ' ' || pg_temp.accept('late'), 'assigned assigned', 'and another one accepts two');
select tests.authenticate_as('client_a');
select is(pg_temp.annotate('kept', 'Chave com a vizinha'), 'Chave com a vizinha', 'the family corrects the notes of a shift that is ahead');
select public.block_provider(tests.uid('provider_c')), public.block_provider(tests.uid('provider_a'));

select tests.authenticate_as('provider_c');
select is((select count(*)::int from public.caregiver_shifts()), 0, 'across a block the offers of the family leave the caregiver''s list');
select throws_ok($$select public.accept_shift_offer(pg_temp.id('only'))$$, 'P0001', 'not_allowed', 'and cannot be accepted');
select tests.authenticate_as('client_a');
select is(pg_temp.offer('new', 'provider_d'), 1, 'the family goes on offering a shift to a caregiver without a block');
select is(pg_temp.annotate('new', 'Portão verde'), 'Portão verde', 'and writes its notes while nobody has it');
select throws_ok($$select pg_temp.offer('new', 'provider_c')$$, 'P0001', 'not_allowed', 'a new offer is refused across a block');
select tests.authenticate_as('provider_d');
select is(pg_temp.accept('pair'), 'assigned', 'who has no block accepts the shift that was offered to both');
select is(pg_temp.give_up('pair'), 'open', 'given up, it is open when nobody invited can take it');
select tests.clear_authentication();
select is(pg_temp.state('pair'), 'open: provider_c expired, provider_d declined', 'and is not offered again across the block');
select is((select count(*)::int from public.notifications n where n.user_id = tests.uid('provider_c') and n.template = 'plantao_oferecido'
              and n.params ->> 'shift_id' = pg_temp.id('pair')::text), 1, 'nor announced again');

-- The other direction: a professional blocks a client from a request that the client wrote
select tests.authenticate_as('client_a');
insert into public.requests (client_id, occupation_slug, neighborhood_id, description)
values (tests.uid('client_a'), 't-reparo', tests.neighborhood('t-bairro-1'), 'Trocar a fechadura da porta de entrada da casa.');
insert into ids (name, id) select 'request', id from public.requests where client_id = tests.uid('client_a');
select tests.authenticate_as('provider_e');
select public.block_request_author(pg_temp.id('request'));
select tests.authenticate_as('client_a');
select throws_ok($$select pg_temp.offer('new', 'provider_e')$$, 'P0001', 'not_allowed', 'a block made by the caregiver refuses the offer too');

-- What was already assigned goes on (DD63); its notes do not change while the block lasts
select tests.authenticate_as('provider_a');
select is((select status || ', ' || notes from public.caregiver_shifts() where shift_id = pg_temp.id('kept')), 'assigned, Chave com a vizinha',
          'the shift assigned before the block stays on the caregiver''s list, with its notes');
select tests.authenticate_as('client_a');
select is(pg_temp.annotate('kept', 'Outro texto'), 'not_allowed', 'the notes of an assigned shift do not change across a block');
select is(pg_temp.edit('Lúcia', $$first_name = 'Outro texto'$$), 'Outro texto', 'the family goes on writing its own register');
select tests.authenticate_as('provider_a');
select is((select recipient_first_name from public.caregiver_shifts() where shift_id = pg_temp.id('kept')), null, 'which the caregiver does not read across the block');
select tests.authenticate_as('client_a');
select pg_temp.edit('Outro texto', $$first_name = 'Lúcia'$$);
select tests.clear_authentication();
select pg_temp.move('kept', '-1 hour', '1 hour');
select tests.authenticate_as('provider_a');
select lives_ok($$select public.check_in(pg_temp.id('kept'), 'in')$$, 'across the block, the check-in of an assigned shift goes on');
select lives_ok($$select public.submit_daily_report(pg_temp.id('kept'), 'Almoço e lanche', 'Passeio na praça')$$, 'the daily report too');
select lives_ok($$select public.check_in(pg_temp.id('kept'), 'out')$$, 'and the check-out');
select tests.authenticate_as('client_a');
select public.unblock_user(tests.uid('provider_c'));
select tests.authenticate_as('provider_c');
select is(pg_temp.accept('only'), 'assigned', 'without the block, the offer that was open can be accepted');

-- 4. The notes of a shift that is over ---------------------------------------------------------------------------------
select tests.clear_authentication();
select pg_temp.move('done', '-1 hour', '1 hour'), pg_temp.move('late', '-30 days', '-29 days');
select tests.authenticate_as('provider_d');
select lives_ok($$select public.check_in(pg_temp.id('done'), 'in')$$, 'a shift starts');
select tests.authenticate_as('client_a');
select is(pg_temp.annotate('done', 'Almoço às 13h'), 'Almoço às 13h', 'its notes can be corrected while it is in progress');
select tests.authenticate_as('provider_d');
select lives_ok($$select public.check_in(pg_temp.id('done'), 'out')$$, 'and it ends');
select lives_ok($$select public.submit_daily_report(pg_temp.id('done'), 'Almoço')$$, 'the daily report is accepted after the end');
select tests.authenticate_as('client_a');
select is(pg_temp.give_up('off'), 'canceled', 'the family cancels another shift');
select is(pg_temp.annotate('done', 'Outro texto'), 'not_allowed', 'the notes of a finished shift stay as they were');
select is(pg_temp.annotate('done', 'Almoço às 13h'), 'Almoço às 13h', 'saving the same text is not a change');
select is(pg_temp.annotate('off', 'Outro texto'), 'not_allowed', 'the ones of a canceled shift too');
select is(pg_temp.annotate('late', 'Outro texto'), 'not_allowed', 'and the ones of a shift whose time has passed too');
select tests.clear_authentication();
select ok(not has_function_privilege('anon', to_regprocedure('private.guard_shift_notes()'), 'execute')
          and not has_function_privilege('authenticated', to_regprocedure('private.guard_shift_notes()'), 'execute')
          and not has_function_privilege('service_role', to_regprocedure('private.guard_shift_notes()'), 'execute'),
          'no API role runs the rule of the notes on its own');
select is((select count(*)::int from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r(name)
            where p.oid = to_regprocedure('private.expire_care_offers(uuid)') and not has_function_privilege(r.name, p.oid, 'execute')), 3,
          'nor ends the offers of a caregiver');

-- 5. The approval of the care occupation -------------------------------------------------------------------------------
select tests.authenticate_as('client_a');
select pg_temp.offer('again', 'provider_b provider_c provider_d'), pg_temp.offer('nobody', 'provider_b provider_c'),
       pg_temp.offer('open_b', 'provider_b'), pg_temp.offer('open_bd', 'provider_b provider_d'), pg_temp.offer('agreed', 'provider_b');
select tests.authenticate_as('provider_b');
select is(pg_temp.accept('agreed'), 'assigned', 'a caregiver takes a shift while approved');
select tests.authenticate_as('provider_c');
select is(pg_temp.accept('again') || ' ' || pg_temp.accept('nobody'), 'assigned assigned', 'another one takes two that were offered to more people');
select tests.authenticate_as('admin');
select public.admin_set_occupation_approval(tests.uid('provider_b'), 't-cuidado', false, 'Documento vencido');
select tests.clear_authentication();
-- Two sessions at the same time do not fit in this file, so this keeps the definition itself, without its comments
select ok(regexp_replace(pg_get_functiondef('private.expire_care_offers(uuid)'::regprocedure), '--[^\n]*', '', 'g')
          ~ 'from public\.shifts s\s[^;]*order by s\.id\s*for update of s;\s*update public\.shift_offers',
          'the shifts are locked before their offers end, so one that is being accepted at the same time stays assigned');
select is(regexp_count(regexp_replace(pg_get_functiondef('public.cancel_shifts_for_user_deletion(uuid)'::regprocedure), '--[^\n]*', '', 'g'),
                       'order by s\.id\s+for update of s'), 2, 'the deletion of an account takes the shifts in that same order, so the two wait for each other');
select ok(regexp_replace(pg_get_functiondef('public.caregiver_shifts()'::regprocedure), '--[^\n]*', '', 'g')
          ~ 'or \(o\.status is not distinct from ''offered'' and s\.status = ''offered''\s+and not private\.blocked_between',
          'the list of a caregiver asks about a block only for what was offered to them, not for every open offer');
select is(pg_temp.state('open_b'), 'open: provider_b expired', 'without the approval the open offer ends, and the shift is open again');
select is(pg_temp.state('open_bd'), 'offered: provider_b expired, provider_d offered', 'the offer to another caregiver goes on');
select is(pg_temp.state('agreed'), 'assigned: provider_b accepted', 'and so does the shift that was already assigned');
select tests.authenticate_as('provider_c');
select is(pg_temp.give_up('again') || ' ' || pg_temp.give_up('nobody'), 'offered open', 'given up, a shift goes back to who can still take it');
select tests.clear_authentication();
select is(pg_temp.state('again'), 'offered: provider_b expired, provider_c declined, provider_d offered', 'the shift given up is not offered to who lost the approval');
select is(pg_temp.state('nobody'), 'open: provider_b expired, provider_c declined', 'and it is open when there is nobody left to take it');
select tests.authenticate_as('provider_d');
select pg_temp.accept('again'), pg_temp.give_up('again');
select tests.clear_authentication();
select is(pg_temp.state('again'), 'open: provider_b expired, provider_c declined, provider_d declined', 'who gave it up once is not offered it again when the next one does');
select is(pg_temp.state('open_bd'), 'offered: provider_b expired, provider_d offered', 'and the offers of the other shifts stay as they were');
update public.shifts set status = 'no_show' where id = pg_temp.id('agreed');
select tests.authenticate_as('client_a');
select is(pg_temp.annotate('agreed', 'Outro texto'), 'not_allowed', 'the notes of a shift marked as an absence stay as they were');
select tests.clear_authentication();
select pg_temp.move('new', '-1 hour', '1 hour');
-- A second care occupation: the policy of this one also has a price per shift
update public.occupation_policies set price_units = '{hora,servico,plantao}' where occupation_slug = 't-reparo';
select tests.authenticate_as('admin');
select public.admin_set_occupation_approval(tests.uid('provider_d'), 't-cuidado', false, 'Documento vencido');
select tests.clear_authentication();
select is(pg_temp.state('open_bd'), 'offered: provider_b expired, provider_d offered', 'who has another approved care occupation keeps the offers');
delete from public.provider_occupations where provider_id = tests.uid('provider_d') and occupation_slug = 't-reparo';
select is(pg_temp.state('open_bd'), 'open: provider_b expired, provider_d expired', 'who takes the last one off the profile does not');
select is(pg_temp.state('new'), 'offered: provider_d expired', 'a shift whose time has come is not opened again');
insert into public.provider_occupations (provider_id, occupation_slug, approved) values (tests.uid('provider_d'), 't-reparo', true);

-- The server still clears the notes, in any state and with any period, when the family deletes the account
select tests.authenticate_service();
select public.anonymize_user(tests.uid('client_a'));
select tests.clear_authentication();
select is((select count(*)::int from public.shifts where household_id = pg_temp.id('house') and notes is not null), 0,
          'the deletion of the account clears the notes of every shift, also of an old one without an end');

-- 6. Teams: invitations ------------------------------------------------------------------------------------------------
select tests.authenticate_as('client_b');
insert into ids (name, id)
select v.name, (public.team_shifts_action('create_team', jsonb_build_object('name', v.name, 'unit', 'Unidade 1', 'sector', 'Recepção')) ->> 'id')::uuid
  from (values ('team'), ('other_team')) v(name);
select pg_temp.invite(v.name) from (values ('for_a'), ('for_c'), ('for_d'), ('for_e'), ('spare_1'), ('spare_2')) v(name);
select pg_temp.invite('elsewhere', 'other_team');
select tests.authenticate_as('provider_a');
select is(pg_temp.join_with('for_a'), pg_temp.id('team')::text, 'a professional joins with a code');
select tests.authenticate_as('provider_c');
select is(pg_temp.join_with('for_c'), pg_temp.id('team')::text, 'and another one');
select tests.authenticate_as('provider_e');
select is(pg_temp.join_with('for_e'), pg_temp.id('team')::text, 'and another one');
select tests.authenticate_as('provider_d');
select is(pg_temp.join_with('for_d'), pg_temp.id('team')::text, 'and another one');
select lives_ok($$select pg_temp.team('leave')$$, 'a professional leaves on their own');
select tests.clear_authentication();
select is(pg_temp.open_invites('team'), 2, 'the invitations of the others stay open');
select tests.authenticate_as('provider_d');
select is(pg_temp.join_with('spare_1'), pg_temp.id('team')::text, 'who left can come back with an open one');
select tests.authenticate_as('client_b');
select lives_ok($$select pg_temp.team('remove', jsonb_build_object('user_id', tests.uid('provider_d')))$$, 'the management removes somebody');
select tests.clear_authentication();
select is(pg_temp.open_invites('team') || ' ' || pg_temp.open_invites('other_team'), '0 1', 'the codes of that team end, the ones of another team do not');
select tests.authenticate_as('provider_d');
select is(pg_temp.join_with('spare_2'), 'team_invite_invalid', 'a code from before the removal is not valid any more');
select tests.authenticate_as('client_b');
select pg_temp.invite('for_d_again');
select tests.authenticate_as('provider_d');
select is(pg_temp.join_with('for_d_again'), pg_temp.id('team')::text, 'one that the management generates afterwards is valid');

-- 7. Teams: clock marks ------------------------------------------------------------------------------------------------
select tests.clear_authentication();
select pg_temp.book('quick', 1, 'provider_c', '-30 minutes', '30 minutes'), pg_temp.book('ahead', 2, 'provider_c'),
       pg_temp.book('long', 3, 'provider_e', '-50 minutes', '10 minutes'), pg_temp.book('next', 4, 'provider_e', '15 minutes', '2 hours'),
       pg_temp.book('third', 5, 'provider_a', '-50 minutes', '10 minutes');
select tests.authenticate_as('client_b');
update ids set code = pg_temp.clock('code', 'quick', '{"kind":"in"}')::jsonb ->> 'code' where name = 'quick';
select tests.authenticate_as('provider_c');
select is(pg_temp.clock('mark', 'quick', jsonb_build_object('kind', 'in', 'method', 'qr', 'code', (select code from ids where name = 'quick'))), '{}',
          'the entry is marked with the code of the management');
select tests.authenticate_as('client_b');
select pg_temp.clock('return', 'quick', '{"kind":"in","reason":"Confira a entrada"}');
select tests.authenticate_as('provider_c');
select is(pg_temp.mark('quick', 'in', '20 minutes') || pg_temp.mark('quick', 'out', '0'), '{}{}', 'sent back, it can be marked again, and then the exit');
select tests.authenticate_as('client_b');
select pg_temp.clock('return', 'quick', '{"kind":"out","reason":"Confira a saída"}');
select tests.authenticate_as('provider_c');
select pg_temp.mark('quick', 'out', '0');
select tests.authenticate_as('client_b');
select pg_temp.clock('return', 'quick', '{"kind":"in","reason":"Confira os dois"}');
select tests.clear_authentication();
select is((select string_agg((select string_agg(concat_ws(' ', m ->> 'kind', m ->> 'method'), ', ' order by m ->> 'kind')
                                from jsonb_array_elements(l.data -> 'marks') m where m ->> 'worked_at' is not null), ' | ' order by l.id)
             from public.audit_log l where l.action = 'team.return' and l.entity_id = pg_temp.id('quick')::text),
          'in qr | out manual | in manual, out manual', 'every mark sent back stays on record, with how and when it was made');
select ok(not exists (select 1 from public.audit_log l where l.entity_id = pg_temp.id('quick')::text and l.data::text like '%recepção%'),
          'the reason that was typed is not copied to that record');

-- Who started a shift registers its end, even if the approval was withdrawn meanwhile: agreed work follows the normal rules
select tests.authenticate_as('provider_e');
select is(pg_temp.mark('long', 'in', '50 minutes'), '{}', 'a professional starts a shift');
select tests.authenticate_as('provider_a');
select is(pg_temp.mark('third', 'in', '50 minutes'), '{}', 'and so does another one');
select tests.authenticate_as('admin');
select public.admin_set_occupation_approval(tests.uid('provider_e'), 't-cuidado', false, 'Documento vencido');
select public.admin_set_provider_status(tests.uid('provider_a'), 'suspended', 'Apuração em curso');
select tests.authenticate_as('provider_c');
select is(pg_temp.mark('long', 'out', '0'), 'not_allowed', 'a colleague does not register the end of the shift');
select tests.authenticate_as('provider_a');
select is(pg_temp.mark('third', 'out', '0'), '{}', 'who was suspended meanwhile registers the end of the shift');
select tests.authenticate_as('provider_e');
select is(pg_temp.mark('long', 'out', '0'), '{}', 'and so does who lost the approval of the occupation');
select is(pg_temp.mark('next', 'in', '0'), 'not_allowed', 'a shift that did not start still asks for the approval');
select tests.authenticate_as('client_b');
select is(pg_temp.clock('validate', 'long'), '{}', 'the management validates the hours');
select alike(pg_temp.clock('close', 'long'), '{"booking_id": "%"}', 'and closes the shift');

-- 8. Teams: the person who manages deletes the account -------------------------------------------------------------------
-- One shift only chosen, one that is over, one of the person who manages, and one of the team of somebody else
select pg_temp.book('chosen', 6, 'provider_c'), pg_temp.book('gone', 7, 'provider_c', '-3 days', '-2 days');
update private.team_shifts set status = 'assigned' where id = pg_temp.id('chosen');
insert into public.providers (id, display_name, slug, status) values (tests.uid('client_b'), 'Gestora de teste', 't-gestora', 'approved');
insert into public.provider_occupations (provider_id, occupation_slug, approved) values (tests.uid('client_b'), 't-cuidado', true);
select tests.create_user('manager_b');
select tests.authenticate_as('manager_b');
insert into ids (name, id) select 'their_team', (public.team_shifts_action('create_team', '{"name":"Outra","unit":"Unidade 2","sector":"Recepção"}') ->> 'id')::uuid;
select tests.clear_authentication();
insert into private.shift_members (team_id, user_id) values (pg_temp.id('their_team'), tests.uid('provider_c'));
insert into ids (name, id) values ('own', gen_random_uuid()), ('elsewhere_shift', gen_random_uuid());
insert into private.team_shifts (id, team_id, provider_id, occupation_slug, period, rate_cents, intermediated, status)
select pg_temp.id(v.name), pg_temp.id(v.team), tests.uid(v.who), 't-cuidado', tests.sp_period(tests.at(v.week, 0, '08:00'), 1), 50000, true, 'confirmed'
  from (values ('own', 'team', 'client_b', 40), ('elsewhere_shift', 'their_team', 'provider_c', 41)) v(name, team, who, week);
select tests.authenticate_service();
select public.anonymize_user(tests.uid('client_b'));
select tests.clear_authentication();
select is((select string_agg(split_part(u.email, '@', 1) || ' ' || i.name, ', ' order by u.email, i.name)
             from public.notifications n join auth.users u on u.id = n.user_id left join ids i on i.id::text = n.params ->> 'shift_id'
            where n.template = 'shift_canceled_by_deletion'),
          'provider_a third, provider_c ahead, provider_c chosen, provider_c quick, provider_e next', 'who still had a shift in the team is told, one notice for each shift');
select is((select array_agg(n.user_id order by n.cmin::text::bigint) from public.notifications n where n.template = 'shift_canceled_by_deletion'),
          (select array_agg(n.user_id order by n.user_id) from public.notifications n where n.template = 'shift_canceled_by_deletion'), 'in the order of their ids');
select ok(not exists (select 1 from private.shift_teams where id = pg_temp.id('team')), 'and the team goes with the account, as before');
-- The care line: the same person, whose sign-in is still there, registers a house and a shift and offers it to nobody
select tests.authenticate_as('client_b');
insert into public.households (id, name, neighborhood_id) values (md5('closed')::uuid, 'Casa de quem saiu', tests.neighborhood('t-bairro-1'));
insert into public.shifts (household_id, period, rate_cents, caregiver_payout_cents)
values (md5('closed')::uuid, tests.sp_period(tests.at(50, 0, '08:00'), 8), 20000, 20000);
insert into ids (name, id) select 'closed', id from public.shifts where household_id = md5('closed')::uuid;
select throws_ok($$select pg_temp.offer('closed', 'provider_d')$$, 'P0001', 'not_allowed', 'a family that closed the account offers no shift');

select * from finish();
rollback;
