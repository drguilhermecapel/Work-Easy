-- Plan LO-07: where a provider's registration came from (the recruiting channel of O02, section 4), to know
-- which channel works. The value comes from ?origem= in the link of the QR card or message, is kept on the
-- device and is recorded once, when the registration is created. It is not personal data of anyone else.
--
-- It lives in a private table, not in public.providers: clients with a booking can read the provider's row
-- (providers_select_counterpart), and the channel is internal. Only the administration reads it, in the
-- review queue (admin_provider_queue) and in kpis.sql (Q17).

create table private.provider_signup_sources (
  provider_id uuid primary key references public.providers (id) on delete cascade,
  source text not null check (source in (
    'indicacao',       -- 1. personal network and referrals
    'portaria',        -- 2. doormen, caretakers and building managers, with a card or QR
    'comercio',        -- 2. local shops, with a card or QR
    'grupo-bairro',    -- 3. neighborhood groups, with the administrator's permission
    'escola',          -- 4. training schools
    'cate-sebrae',     -- 5. CATe and Sebrae
    'perfil-publico'   -- 7. public profiles, one by one
  )),
  created_at timestamptz not null default now()
);
revoke all on private.provider_signup_sources from public, anon, authenticated, service_role;

-- Records the channel of the caller's own registration. Only once, and only in the first day after the
-- registration was created; later calls change nothing and answer false.
create function public.record_signup_source(p_source text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_created timestamptz;
  v_count int;
begin
  if v_uid is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_source is null or p_source not in ('indicacao', 'portaria', 'comercio', 'grupo-bairro', 'escola', 'cate-sebrae', 'perfil-publico') then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  select p.created_at into v_created from public.providers p where p.id = v_uid;
  if v_created is null or v_created < now() - interval '1 day' then
    return false;
  end if;
  insert into private.provider_signup_sources (provider_id, source) values (v_uid, p_source)
    on conflict (provider_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;

revoke all on function public.record_signup_source(text) from public, anon, authenticated, service_role;
grant execute on function public.record_signup_source(text) to authenticated;

-- The channel of a registration, for administrators only (the queue view runs as the caller).
create function private.signup_source_of(p_provider uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.source from private.provider_signup_sources s
   where s.provider_id = p_provider and (select public.is_admin())
$$;
revoke all on function private.signup_source_of(uuid) from public, anon, authenticated, service_role;
grant execute on function private.signup_source_of(uuid) to authenticated;

-- The review queue gains the channel, as its last column (same definition as 20261019000011_admin.sql).
create or replace view public.admin_provider_queue
with (security_invoker = true)
as
select p.id as provider_id,
       p.display_name,
       p.slug,
       p.status,
       p.created_at,
       pf.full_name,
       pf.phone,
       (select coalesce(array_agg(po.occupation_slug order by po.is_primary desc, po.occupation_slug), '{}')
          from public.provider_occupations po where po.provider_id = p.id) as occupations,
       (select count(*) from public.provider_occupations po
         where po.provider_id = p.id and po.registry_status = 'informed') as registries_to_review,
       (select count(*) from public.provider_occupations po
         where po.provider_id = p.id and not po.approved) as occupations_to_approve,
       (select count(*) from public.provider_documents d
         where d.provider_id = p.id and d.status = 'submitted') as documents_submitted,
       (select count(*) from public.provider_documents d
         where d.provider_id = p.id and d.status = 'accepted') as documents_accepted,
       (select count(*) from public.provider_documents d
         where d.provider_id = p.id and d.status = 'rejected') as documents_rejected,
       private.signup_source_of(p.id) as signup_source
  from public.providers p
  join public.profiles pf on pf.id = p.id
 where (p.status = 'pending_review'
        or (p.status = 'approved'
            and exists (select 1 from public.provider_occupations po where po.provider_id = p.id and not po.approved)))
   and (select public.is_admin())
 order by p.created_at;
