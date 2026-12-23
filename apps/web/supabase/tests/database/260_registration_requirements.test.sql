begin;
select plan(9);
-- FD-08: what a registration asks, as data, equal to what the server and the screens ask today.
select tests.setup_fixture();

select is((select array_agg(requirement_key order by position) from public.registration_requirements where country = 'BR' and role = 'provider'),
  array['display_name', 'occupation', 'neighborhood', 'phone', 'documento', 'selfie', 'cadastro_fiscal'], 'what a professional is asked');
select is((select array_agg(requirement_key order by requirement_key) from public.registration_requirements
    where role = 'driver' and kind in ('document', 'selfie')),
  (select array_agg(m[1] order by m[1]) from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') m
    where c.conrelid = 'private.ride_dossier_files'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%driver_photo%'),
  'the files of the driver are the ones the dossier accepts');
select is((select count(*)::int from public.occupation_policies where occupation_slug not like 't-%' and not verification @> '{documento_selfie,cadastro_fiscal}'), 0,
  'the two steps listed for everyone are in every occupation');
select is((select count(*)::int from public.registration_requirements where country <> 'BR' or occupation_slug is not null or not required), 0,
  'only Brazil, only what is asked of everyone');
select throws_ok($$insert into public.registration_requirements (country, role, requirement_key, kind, position)
  values ('BR', 'driver', 'insurance', 'document', 30)$$, '23505', null, 'a requirement is listed once');
select throws_ok($$insert into public.registration_requirements (country, role, requirement_key, kind, position)
  values ('PT', 'provider', 'selfie', 'video', 1)$$, '23514', null, 'of a known kind');

select tests.authenticate_anon();
select is((select count(*)::int from public.registration_requirements), 21, 'a visitor reads the list before having an account');
select throws_ok($$delete from public.registration_requirements$$, '42501', null, 'and changes nothing');
select tests.authenticate_as('admin');
select throws_ok($$update public.registration_requirements set required = false$$, '42501', null, 'nor does an administrator, from the screen');

select * from finish();
rollback;
