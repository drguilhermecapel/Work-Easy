-- O20 IA-03.2. An offline comparison against the current search, using one
-- synthetic page. The candidate is transaction-local and has no API caller.
begin;
select plan(13);
select tests.setup_fixture();

create function pg_temp.shadow_providers(p_occupation text, p_area uuid, p_day date, p_minutes int)
returns table (slug text, search_position bigint, reasons text[])
language sql stable
as $$
  select result.slug, result.ordinality, array[
    'ocupacao_aprovada', 'bairro_atendido', 'pedidos_ativos', 'servico_ativo', 'janela_compativel'
  ] || case when private.requires_registry(p_occupation) then array['registro_confirmado'] else array[]::text[] end
    from public.search_providers(p_occupation, p_area, 100, 0) with ordinality as result
    join public.providers provider on provider.id = result.provider_id
   where p_area is not null
     and result.provider_id <> (select auth.uid())
     and provider.accepts_platform_requests
     and not private.is_care_occupation(p_occupation)
     and (not private.requires_registry(p_occupation) or result.registry_status = 'confirmed')
     and exists (
       select from public.services service
        where service.provider_id = provider.id and service.occupation_slug = p_occupation and service.active
     )
     and exists (
       select from unnest(public.available_slots(provider.id, p_day, p_minutes)) as slot(period)
        where not exists (
          select from public.shifts shift
           where shift.provider_id = provider.id and shift.status in ('assigned', 'checked_in')
             and shift.period && slot.period
        )
     )
   order by result.ordinality;
$$;

insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit, active) values
  (tests.uid('provider_a'), 't-reparo', 'Reparo A', 6000, 'hora', true),
  (tests.uid('provider_c'), 't-reparo', 'Reparo C', 6000, 'hora', true),
  (tests.uid('provider_d'), 't-reparo', 'Reparo D', 6000, 'hora', false),
  (tests.uid('provider_e'), 't-reparo', 'Reparo E', 6000, 'hora', true),
  (tests.uid('provider_b'), 't-medico', 'Sessão B', 6000, 'sessao', true);

insert into public.availability (provider_id, weekday, start_time, end_time)
select tests.uid(provider), 1, '09:00'::time, '10:00'::time
  from unnest(array['provider_a','provider_b','provider_c','provider_d']) as providers(provider);

-- Evaluate the public search as the synthetic client. The offline query also
-- inspects source rows as the test owner, keeping the same client JWT.
select tests.authenticate_as('client_a');
select is((select count(*) from public.search_providers('t-reparo', tests.neighborhood('t-bairro-1'))),
          4::bigint, 'the current directory lists all four approved providers');
set local role none;

select set_eq(
  $$select slug from pg_temp.shadow_providers('t-reparo', tests.neighborhood('t-bairro-1'), tests.future_monday(2), 60)$$,
  $$values ('t-ana'::text), ('t-carla'::text)$$,
  'the candidate keeps providers with both a service and a calendar window');

select results_eq(
  $$select slug from pg_temp.shadow_providers('t-reparo', tests.neighborhood('t-bairro-1'), tests.future_monday(2), 60)
     order by search_position$$,
  $$select slug from public.search_providers('t-reparo', tests.neighborhood('t-bairro-1')) with ordinality
     where slug in ('t-ana','t-carla') order by ordinality$$,
  'the eligible providers retain their current relative order even without reviews');

select is((select count(*) from pg_temp.shadow_providers('t-reparo', tests.neighborhood('t-bairro-1'), tests.future_monday(2), 60)
            where reasons = array['ocupacao_aprovada','bairro_atendido','pedidos_ativos','servico_ativo','janela_compativel']),
          2::bigint, 'the output contains only the positive checks that qualified each candidate');

select is_empty($$select * from pg_temp.shadow_providers('t-reparo', tests.neighborhood('t-bairro-2'), tests.future_monday(2), 60)$$,
                'a neighborhood with no offer returns an empty list');
select is_empty($$select * from pg_temp.shadow_providers('t-reparo', null, tests.future_monday(2), 60)$$,
                'a missing neighborhood does not expand the selection');

update public.providers set accepts_platform_requests = false where id = tests.uid('provider_c');
select is((select slug from pg_temp.shadow_providers('t-reparo', tests.neighborhood('t-bairro-1'), tests.future_monday(2), 60)),
          't-ana', 'a provider who pauses platform requests is omitted');
update public.providers set accepts_platform_requests = true where id = tests.uid('provider_c');

insert into public.user_blocks (blocker_id, blocked_id, origin) values (tests.uid('client_a'), tests.uid('provider_c'), 'provider');
select is((select slug from pg_temp.shadow_providers('t-reparo', tests.neighborhood('t-bairro-1'), tests.future_monday(2), 60)),
          't-ana', 'the existing search removes a blocked relationship');
delete from public.user_blocks where blocker_id = tests.uid('client_a');

insert into public.time_off (provider_id, period) values (tests.uid('provider_c'), tests.sp_period(tests.at(2, 0, '09:00'), 1));
select is((select slug from pg_temp.shadow_providers('t-reparo', tests.neighborhood('t-bairro-1'), tests.future_monday(2), 60)),
          't-ana', 'time off consumes the only compatible slot');
delete from public.time_off where provider_id = tests.uid('provider_c');

insert into public.households (id, owner_id, name) values (md5('h215')::uuid, tests.uid('client_b'), 'Casa de teste');
insert into public.shifts (household_id, period, rate_cents, status, provider_id)
values (md5('h215')::uuid, tests.sp_period(tests.at(2, 0, '09:00'), 1), 30000, 'assigned', tests.uid('provider_c'));
select is(cardinality(public.available_slots(tests.uid('provider_c'), tests.future_monday(2), 60)), 1,
          'the public calendar still protects another household’s shift');
select is((select slug from pg_temp.shadow_providers('t-reparo', tests.neighborhood('t-bairro-1'), tests.future_monday(2), 60)),
          't-ana', 'the internal candidate omits a slot already held by a care shift');

select is_empty($$select * from pg_temp.shadow_providers('t-medico', tests.neighborhood('t-bairro-2'), tests.future_monday(2), 60)$$,
                'a reported professional registration still awaits confirmation');
select tests.authenticate_as('admin');
select public.admin_set_registry_status(tests.uid('provider_b'), 't-medico', 'confirmed', 'Registro fictício conferido');
select tests.authenticate_as('client_a');
set local role none;
select is((select reasons[6] from pg_temp.shadow_providers('t-medico', tests.neighborhood('t-bairro-2'), tests.future_monday(2), 60)),
          'registro_confirmado', 'a verified professional registration is supported by its source');

select * from finish();
rollback;
