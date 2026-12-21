-- Plan QT-03: each document is asked for when it starts to matter, and the server decides when that is. No
-- requirement is removed. Everything sits behind the internal switch progressive_verification_enabled (starts off);
-- while it is off, sending the registration and approving an occupation work as before.
--
-- Stages of a verification step (private.verification_stage):
--   entrada   = needed to send the registration for review: photo document and selfie;
--   aprovacao = needed, accepted, before the occupation is approved and receives requests: everything else;
--   repasse   = tax registration, fulfilled by the receiving account. payments-create already refuses to charge for a
--               provider without that account, so nothing is charged before it exists.
--
-- The photo document and the selfie may arrive as two files (provider_documents.part). A file without a part covers
-- both, as every file sent so far; a file with a part covers only its part, with the switch on or off.

insert into public.platform_settings (key, value, internal)
values ('progressive_verification_enabled', 'false'::jsonb, true)
on conflict (key) do nothing;
alter table public.platform_settings add constraint progressive_verification_flag_boolean
  check (key <> 'progressive_verification_enabled' or jsonb_typeof(value) = 'boolean');

alter table public.provider_documents
  add column part text,
  add constraint provider_documents_part
    check (part is null or (step = 'documento_selfie' and part in ('documento', 'selfie')));

-- 1. Stage of a step ------------------------------------------------------------
create function private.verification_stage(p_step public.verification_step) returns text
language sql immutable set search_path = '' as $$
  select case p_step when 'documento_selfie' then 'entrada' when 'cadastro_fiscal' then 'repasse' else 'aprovacao' end
$$;

-- 2. Whether the documents of a provider in these statuses cover a step ------------
create function private.verification_step_covered(
  p_provider uuid, p_step public.verification_step, p_statuses public.document_status[], p_with_file boolean
) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case when p_step = 'documento_selfie'
                       then bool_or(d.part is null) or (bool_or(d.part = 'documento') and bool_or(d.part = 'selfie'))
                       else count(*) > 0 end, false)
    from public.provider_documents d
   where d.provider_id = p_provider and d.step = p_step and d.status = any (p_statuses)
     and (not p_with_file or exists (select from storage.objects o
                                      where o.bucket_id = 'provider-documents' and o.name = d.storage_path))
$$;

-- 3. Sending the registration (same rule as 20261019000003, except for the stage and the parts) ------------
create or replace function public.submit_provider_for_review()
returns public.provider_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status public.provider_status;
  v_progressive boolean := private.setting_bool('progressive_verification_enabled', false);
  v_missing public.verification_step[];
begin
  select status into v_status from public.providers where id = v_uid for update;
  if v_status is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if v_status <> 'draft' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(distinct step), '{}') into v_missing
    from (
      select unnest(p.verification) as step
        from public.provider_occupations po
        join public.occupation_policies p on p.occupation_slug = po.occupation_slug
       where po.provider_id = v_uid
    ) required
   where (not v_progressive or private.verification_stage(required.step) = 'entrada')
     -- a record without the uploaded file does not count
     and not private.verification_step_covered(v_uid, required.step, '{submitted,accepted}', true);

  if cardinality(v_missing) > 0 then
    raise exception 'documents_missing' using errcode = 'P0001', detail = array_to_string(v_missing, ',');
  end if;

  update public.providers set status = 'pending_review' where id = v_uid;
  perform private.audit('provider.submitted', 'provider', v_uid::text, '{}'::jsonb);
  return 'pending_review';
end;
$$;

-- 4. Steps that keep an occupation from being approved (same callers as before) ------------
create or replace function private.occupation_missing_steps(p_provider uuid, p_occupation text)
returns public.verification_step[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(required.step), '{}')
    from (
      select unnest(p.verification) as step
        from public.occupation_policies p where p.occupation_slug = p_occupation
    ) required
   where not private.verification_step_covered(p_provider, required.step, '{accepted}', false)
     and not (private.verification_stage(required.step) = 'repasse'
              and private.setting_bool('progressive_verification_enabled', false));
$$;

-- 5. The plan of a provider, read by its owner and by administrators ------------
-- State of one step, or of one part of documento_selfie: {"state": ..., "rejection_reason": ...}.
create function private.verification_document_state(p_provider uuid, p_step public.verification_step, p_part text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with own as (
    select d.status, d.rejection_reason, d.created_at,
           exists (select from storage.objects o
                    where o.bucket_id = 'provider-documents' and o.name = d.storage_path) as has_file
      from public.provider_documents d
     where d.provider_id = p_provider and d.step = p_step and (p_part is null or d.part is null or d.part = p_part)
  ), summary as (
    select case when bool_or(status = 'accepted') then 'accepted'
                when bool_or(status = 'submitted' and has_file) then 'submitted'
                when bool_or(status = 'rejected') then 'rejected'
                else 'missing' end as state
      from own
  )
  select jsonb_build_object('state', s.state, 'rejection_reason',
           case when s.state = 'rejected' then (select o.rejection_reason from own o where o.status = 'rejected'
                                                 order by o.created_at desc limit 1) end)
    from summary s
$$;

create function public.provider_verification_plan(p_provider uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_provider uuid := coalesce(p_provider, auth.uid());
  v_progressive boolean := private.setting_bool('progressive_verification_enabled', false);
  v_steps jsonb := '[]'::jsonb;
  v_row record;
  v_parts jsonb;
  v_whole jsonb;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if v_provider <> auth.uid() then perform private.require_admin(); end if;
  if not exists (select from public.providers p where p.id = v_provider) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  for v_row in
    select required.step,
           case when v_progressive then private.verification_stage(required.step) else 'entrada' end as stage,
           jsonb_agg(required.occupation_slug order by required.is_primary desc, required.occupation_slug) as occupations
      from (select unnest(p.verification) as step, po.occupation_slug, po.is_primary
              from public.provider_occupations po
              join public.occupation_policies p on p.occupation_slug = po.occupation_slug
             where po.provider_id = v_provider) required
     group by required.step
     order by array_position(array['entrada', 'aprovacao', 'repasse'],
                             case when v_progressive then private.verification_stage(required.step) else 'entrada' end),
              required.step
  loop
    v_parts := '[]'::jsonb;
    if v_row.stage = 'repasse' then
      -- An active receiving account (payments-create asks for its wallet before any charge)
      v_whole := jsonb_build_object('rejection_reason', null, 'state',
        case when exists (select from public.provider_payment_accounts a
                           where a.provider_id = v_provider and a.status = 'active' and a.asaas_wallet_id is not null) then 'accepted' else 'missing' end);
    elsif v_row.step = 'documento_selfie' then
      v_parts := jsonb_build_array(
        jsonb_build_object('part', 'documento') || private.verification_document_state(v_provider, v_row.step, 'documento'),
        jsonb_build_object('part', 'selfie') || private.verification_document_state(v_provider, v_row.step, 'selfie'));
      -- Something refused comes first, then something not sent; accepted only when both parts are
      select e.value - 'part' into v_whole from jsonb_array_elements(v_parts) e
       order by array_position(array['rejected', 'missing', 'submitted', 'accepted'], e.value ->> 'state') limit 1;
    else
      v_whole := private.verification_document_state(v_provider, v_row.step, null);
    end if;
    v_steps := v_steps || (jsonb_build_object('step', v_row.step, 'stage', v_row.stage,
                                              'occupations', v_row.occupations, 'parts', v_parts) || v_whole);
  end loop;
  return jsonb_build_object('progressive', v_progressive, 'steps', v_steps);
end $$;

-- ── Grants ──
revoke all on function private.verification_stage(public.verification_step),
  private.verification_step_covered(uuid, public.verification_step, public.document_status[], boolean),
  private.verification_document_state(uuid, public.verification_step, text)
  from public, anon, authenticated, service_role;
revoke all on function public.provider_verification_plan(uuid) from public, anon, authenticated, service_role;
grant execute on function public.provider_verification_plan(uuid) to authenticated;
