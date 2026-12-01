-- Prepare the O17 São Paulo economic car pilot. The denominator and freeze are shared
-- by all platforms/modalities of a journey. Check and fill it under the same lock as manual edits.
create function public.admin_o17_prepare_first_window(
  p_key uuid, p_market text, p_platform text, p_capabilities jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.o17_admin();
  input jsonb := jsonb_build_object('market',p_market,'platform',p_platform,'capabilities',p_capabilities);
  previous_result jsonb;
  expected_pars constant text[] := array[
    'PAR-101','PAR-102','PAR-103','PAR-104','PAR-105','PAR-106','PAR-107',
    'PAR-201','PAR-202','PAR-203','PAR-206','PAR-207',
    'PAR-301','PAR-302','PAR-303','PAR-304','PAR-305','PAR-306','PAR-307','PAR-308',
    'PAR-401','PAR-402','PAR-406','PAR-407','PAR-408'
  ];
  capability record;
  added integer := 0;
begin
  previous_result := private.o17_replay(actor,p_key,'prepare_first_window',input);
  if previous_result is not null then return previous_result; end if;

  if p_market is null or p_market not in ('corrida_avulsa','transporte_prestador')
      or p_platform is null or p_platform not in ('web','android','ios','todas')
      or jsonb_typeof(p_capabilities) is distinct from 'array' then
    raise exception 'invalid_input';
  end if;
  if jsonb_array_length(p_capabilities) <> 25 or exists (
    select from jsonb_array_elements(p_capabilities) as items(item)
    where jsonb_typeof(item) is distinct from 'object'
      or jsonb_typeof(item->'subcapability') is distinct from 'string'
      or not private.o17_text(item->>'subcapability',1,120)
  ) then raise exception 'invalid_input'; end if;
  if (select array_agg(item->>'par' order by item->>'par') from jsonb_array_elements(p_capabilities) as items(item))
       is distinct from expected_pars or exists (
    select from jsonb_array_elements(p_capabilities) as items(item)
    where item - 'par' - 'subcapability' <> '{}'::jsonb
  ) then raise exception 'invalid_input'; end if;

  perform private.o17_lock_journey('BR','São Paulo',p_market);
  if private.o17_frozen('BR','São Paulo',p_market) then raise exception 'o17_criteria_frozen'; end if;

  -- Every active row already counted by the future freeze must belong to the proposed 25.
  -- An exclusion on the chosen PAR and slice needs individual review, even when its label changed.
  if exists (
    select from private.o17_criteria c
    left join jsonb_to_recordset(p_capabilities) as wanted(par text, subcapability text)
      on wanted.par = c.par_id and lower(trim(wanted.subcapability)) = lower(trim(c.subcapability))
        and c.platform = p_platform and c.modality = 'car'
    where c.country = 'BR' and lower(trim(c.city)) = 'são paulo' and c.market = p_market
      and ((not c.excluded and wanted.par is null)
        or (c.excluded and c.platform = p_platform and c.modality = 'car' and c.par_id = any(expected_pars)))
  ) then raise exception 'o17_pilot_draft_conflict'; end if;

  for capability in
    select wanted.* from jsonb_to_recordset(p_capabilities) as wanted(par text, subcapability text)
    where not exists (
      select from private.o17_criteria c
      where c.country = 'BR' and lower(trim(c.city)) = 'são paulo' and c.market = p_market
        and c.platform = p_platform and c.modality = 'car' and c.par_id = wanted.par
    ) order by wanted.par
  loop
    perform public.admin_o17_save_criterion(gen_random_uuid(),null,capability.par,capability.subcapability,
      'BR','São Paulo',p_market,p_platform,'car');
    added := added + 1;
  end loop;
  return private.o17_remember(actor,p_key,'prepare_first_window',input,
    jsonb_build_object('added',added,'existing',25-added));
end $$;

revoke all on function public.admin_o17_prepare_first_window(uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.admin_o17_prepare_first_window(uuid,text,text,jsonb) to authenticated;
