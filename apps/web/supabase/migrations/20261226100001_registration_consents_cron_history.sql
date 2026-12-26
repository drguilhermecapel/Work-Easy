-- Two repairs (DD239).
--
-- 1. Whoever sends a registration to review has accepted the terms and the privacy policy and declared to be 18 or more.
--    The screens already ask it (TermsGate); the server did not, so a direct call went around it. The server does not know
--    which edition is current: it asks for the last answer to each question, whatever the edition.
-- 2. The history of the scheduler grew without end: 235 thousand lines and half of the database on 26/12/2026.

-- 1 ---------------------------------------------------------------------------
create function private.required_consents_given(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(bool_and(coalesce((
           select c.granted from public.consents c
            where c.user_id = p_user and c.purpose = r.purpose
            order by c.at desc, c.created_at desc limit 1), false)), false)
    from unnest('{terms,privacy,age_declaration}'::public.consent_purpose[]) as r(purpose)
$$;
revoke all on function private.required_consents_given(uuid) from public, anon, authenticated;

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
  if not private.required_consents_given(v_uid) then
    raise exception 'terms_required' using errcode = 'P0001';
  end if;

  update public.providers set status = 'pending_review' where id = v_uid;
  perform private.audit('provider.submitted', 'provider', v_uid::text, '{}'::jsonb);
  return 'pending_review';
end;
$$;

-- 2 ---------------------------------------------------------------------------
-- In the place of workeasy-offer-expiry-history, which cleaned the lines of one job. A failure stays 30 days, to be read.
select cron.unschedule('workeasy-offer-expiry-history');
select cron.schedule('workeasy-cron-history', '20 5 * * *',
  $$delete from cron.job_run_details where coalesce(end_time, start_time) < now() - case when status = 'failed' then interval '30 days' else interval '3 days' end$$);
