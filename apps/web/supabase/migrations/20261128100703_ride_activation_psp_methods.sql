-- O17 follow-up · "Liberação do turno", domains "psp" and "method" (contract of 20261128100701).
-- psp: the live PSP corridor direction (private.ride_live_psp_corridors: contract reference,
-- platform wallet as stored today, validity) and the live finance release
-- (private.ride_live_finance_release: enabled, evidence_ref, until_at). method: the live Pix
-- release of a corridor direction (private.ride_method_releases, environment 'live').
-- Enabling or extending is a four-eyes proposal; turning off or shortening is immediate: the
-- disable target may carry "until" (an instant ahead) to shorten instead of stopping now.
-- Only pix is accepted in live: card needs an acquiring profile and brands this console does
-- not record, and the other methods stay refused. No API key, token, secret, customer or driver
-- wallet id is accepted or stored here. Nothing is seeded and nothing is enabled.

insert into private.ride_activation_domains(domain,label,position) values
 ('psp','PSP e liberação financeira',70),('method','Meios de pagamento',80);

-- ── Shared helpers ──
-- A corridor end: a trimmed area name, as in private.ride_area_authorizations.
create function private.ride_activation_end(p jsonb,k text) returns text language plpgsql immutable set search_path='' as $$
begin
 if jsonb_typeof(p->k) is distinct from 'string' or not private.ride_activation_text(p->>k,120) then raise exception 'invalid_input'; end if;
 return trim(p->>k);
end $$;
-- ── Domain "psp" ──
-- target {scope:'finance'} → payload {}; the evidence is evidence_ref and the validity until_at.
-- target {scope:'corridor', origin, destination} → payload {contract_ref, platform_wallet};
-- the validity is valid_until. A corridor needs both ends authorized for monetization in live,
-- and its platform wallet must not be any driver's wallet (the split would pay itself).
create function private.ride_activation_finance_state() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('enabled',f.enabled,'evidence_ref',f.evidence_ref,'until_at',private.ride_activation_ts(f.until_at))
 from private.ride_live_finance_release f
$$;
create function private.ride_activation_corridor_state(p_origin text,p_destination text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('origin',c.origin,'destination',c.destination,'contract_ref',c.contract_ref,'platform_wallet',c.platform_wallet::text,
  'valid_until',private.ride_activation_ts(c.valid_until)) from private.ride_live_psp_corridors c where c.origin=p_origin and c.destination=p_destination
$$;
-- Normalized target: {scope:'finance'} or {scope:'corridor',origin,destination}; extra keys allowed are listed.
create function private.ride_activation_psp_target(p jsonb,p_extra text[]) returns jsonb language plpgsql immutable set search_path='' as $$
begin
 if p is null or jsonb_typeof(p)<>'object' or jsonb_typeof(p->'scope') is distinct from 'string' then raise exception 'invalid_input'; end if;
 if p->>'scope'='finance' then
   if exists(select from jsonb_object_keys(p) k where k<>'scope' and k<>all(p_extra)) then raise exception 'invalid_input'; end if;
   return '{"scope":"finance"}'::jsonb;
 elsif p->>'scope'='corridor' then
   if exists(select from jsonb_object_keys(p) k where k not in ('scope','origin','destination') and k<>all(p_extra)) then raise exception 'invalid_input'; end if;
   return jsonb_build_object('scope','corridor','origin',private.ride_activation_end(p,'origin'),'destination',private.ride_activation_end(p,'destination'));
 end if;
 raise exception 'invalid_input';
end $$;
create function private.ride_activation_check_psp(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t jsonb:=private.ride_activation_psp_target(p->'target','{}'); x jsonb:=p->'payload'; v_contract text; v_wallet text;
begin
 if t->>'scope'='finance' then
   if exists(select from jsonb_object_keys(x)) then raise exception 'invalid_input'; end if;
   return jsonb_build_object('target',t,'payload','{}'::jsonb,
    'after',jsonb_build_object('enabled',true,'evidence_ref',p->>'evidence_ref','until_at',p->>'valid_until'));
 end if;
 if exists(select from jsonb_object_keys(x) k where k not in ('contract_ref','platform_wallet'))
    or jsonb_typeof(x->'contract_ref') is distinct from 'string' or jsonb_typeof(x->'platform_wallet') is distinct from 'string'
    or trim(x->>'platform_wallet') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
   raise exception 'invalid_input'; end if;
 v_contract:=trim(x->>'contract_ref'); v_wallet:=trim(x->>'platform_wallet')::uuid::text;
 perform private.ride_activation_evidence(array[v_contract],(p->>'valid_until')::timestamptz);
 if not private.ride_area_allowed('live',t->>'origin','monetize') or not private.ride_area_allowed('live',t->>'destination','monetize') then
   raise exception 'ride_activation_needs_area'; end if;
 if exists(select from private.ride_live_psp_wallets w where w.wallet_id=v_wallet::uuid) then raise exception 'ride_activation_wallet_conflict'; end if;
 return jsonb_build_object('target',t,'payload',jsonb_build_object('contract_ref',v_contract,'platform_wallet',v_wallet),
  'after',jsonb_build_object('origin',t->>'origin','destination',t->>'destination','contract_ref',v_contract,'platform_wallet',v_wallet,
    'valid_until',p->>'valid_until'));
end $$;
create function private.ride_activation_state_psp(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select case when p->'target'->>'scope'='finance' then private.ride_activation_finance_state()
   else private.ride_activation_corridor_state(p->'target'->>'origin',p->'target'->>'destination') end
$$;
create function private.ride_activation_apply_psp(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=p->'target'; x jsonb:=p->'payload';
begin
 if t->>'scope'='finance' then
   update private.ride_live_finance_release set enabled=true,evidence_ref=p->>'evidence_ref',until_at=(p->>'valid_until')::timestamptz;
   return private.ride_activation_finance_state();
 end if;
 insert into private.ride_live_psp_corridors(origin,destination,contract_ref,platform_wallet,valid_until)
 values(t->>'origin',t->>'destination',x->>'contract_ref',(x->>'platform_wallet')::uuid,(p->>'valid_until')::timestamptz)
 on conflict(origin,destination) do update set contract_ref=excluded.contract_ref,platform_wallet=excluded.platform_wallet,valid_until=excluded.valid_until;
 return private.ride_activation_corridor_state(t->>'origin',t->>'destination');
end $$;
-- Off: the finance release disabled (or its until_at brought forward); the corridor's validity
-- brought to now (or to "until"). Never extends anything.
create function private.ride_activation_disable_psp(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=private.ride_activation_psp_target(p->'target',array['until']); v_cut timestamptz:=private.ride_activation_cut(p->'target');
 v_shorten boolean:=p->'target' ? 'until'; v_before jsonb; v_after jsonb;
begin
 if v_shorten then t:=t||jsonb_build_object('until',private.ride_activation_ts(v_cut)); end if;
 if t->>'scope'='finance' then
   perform from private.ride_live_finance_release for update;
   v_before:=private.ride_activation_finance_state();
   if v_shorten then
     update private.ride_live_finance_release set until_at=v_cut where enabled and until_at>v_cut;
   else
     update private.ride_live_finance_release set enabled=false where enabled;
   end if;
   v_after:=private.ride_activation_finance_state();
 else
   perform from private.ride_live_psp_corridors where origin=t->>'origin' and destination=t->>'destination' for update;
   v_before:=private.ride_activation_corridor_state(t->>'origin',t->>'destination');
   if v_before is null then raise exception 'ride_activation_not_found'; end if;
   update private.ride_live_psp_corridors set valid_until=v_cut where origin=t->>'origin' and destination=t->>'destination' and valid_until>v_cut;
   v_after:=private.ride_activation_corridor_state(t->>'origin',t->>'destination');
 end if;
 return jsonb_build_object('target',t,'before',v_before,'after',v_after);
end $$;
create function private.ride_activation_live_psp(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('finance',private.ride_activation_finance_state(),
  'corridors',coalesce((select jsonb_agg(private.ride_activation_corridor_state(c.origin,c.destination)||jsonb_build_object('active',c.valid_until>now())
     order by c.origin,c.destination) from (select x.* from private.ride_live_psp_corridors x order by x.origin,x.destination limit 200) c),'[]'::jsonb))
$$;

-- ── Domain "method": the live release of a payment method on a corridor direction ──
-- target {origin, destination, method}; payload {}; evidence_ref and the end of validity come
-- from the proposal. Only 'pix' is accepted. It needs the live PSP corridor of the same direction
-- in force for the whole validity. The state is the release in force now; extending updates that
-- row in place (open orders keep their release), otherwise a row starts now.
create function private.ride_activation_method_state(p_origin text,p_destination text,p_method text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('origin',r.origin,'destination',r.destination,'method',r.method,'evidence_ref',r.evidence_ref,
  'valid_until',private.ride_activation_ts(upper(r.validity)))
 from private.ride_method_releases r where r.environment='live' and r.origin=p_origin and r.destination=p_destination and r.method=p_method
   and r.validity @> now()
$$;
create function private.ride_activation_method_target(p jsonb,p_extra text[]) returns jsonb language plpgsql immutable set search_path='' as $$
begin
 if p is null or jsonb_typeof(p)<>'object' or jsonb_typeof(p->'method') is distinct from 'string'
    or exists(select from jsonb_object_keys(p) k where k not in ('origin','destination','method') and k<>all(p_extra)) then raise exception 'invalid_input'; end if;
 return jsonb_build_object('origin',private.ride_activation_end(p,'origin'),'destination',private.ride_activation_end(p,'destination'),'method',trim(p->>'method'));
end $$;
create function private.ride_activation_check_method(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t jsonb:=private.ride_activation_method_target(p->'target','{}'); v_until timestamptz:=(p->>'valid_until')::timestamptz;
begin
 if exists(select from jsonb_object_keys(p->'payload')) then raise exception 'invalid_input'; end if;
 if t->>'method'<>'pix' then raise exception 'ride_activation_method_unsupported'; end if;
 if not exists(select from private.ride_live_psp_corridors c where c.origin=t->>'origin' and c.destination=t->>'destination'
     and c.valid_until>now() and c.valid_until>=v_until) then raise exception 'ride_activation_needs_corridor'; end if;
 -- A release scheduled ahead (written outside the console) would overlap: refuse.
 if exists(select from private.ride_method_releases r where r.environment='live' and r.origin=t->>'origin' and r.destination=t->>'destination'
     and r.method=t->>'method' and lower(r.validity)>now()) then raise exception 'invalid_input'; end if;
 return jsonb_build_object('target',t,'payload','{}'::jsonb,
  'after',t||jsonb_build_object('evidence_ref',p->>'evidence_ref','valid_until',p->>'valid_until'));
end $$;
create function private.ride_activation_state_method(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_activation_method_state(p->'target'->>'origin',p->'target'->>'destination',p->'target'->>'method')
$$;
create function private.ride_activation_apply_method(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=p->'target'; v_until timestamptz:=(p->>'valid_until')::timestamptz;
begin
 update private.ride_method_releases set evidence_ref=p->>'evidence_ref',validity=tstzrange(lower(validity),v_until)
 where environment='live' and origin=t->>'origin' and destination=t->>'destination' and method=t->>'method' and validity @> now();
 if not found then
   insert into private.ride_method_releases(environment,origin,destination,method,evidence_ref,validity)
   values('live',t->>'origin',t->>'destination',t->>'method',p->>'evidence_ref',tstzrange(now(),v_until));
 end if;
 return private.ride_activation_method_state(t->>'origin',t->>'destination',t->>'method');
end $$;
-- Off: every live release of the direction and method still running after the cut instant
-- (now, or "until") ends there: the release in force is cut, and each release scheduled to
-- start at or after the cut is removed (or, when an order already refers to it, reduced to its
-- first instant). Any method may be stopped, not only pix. The before/after show the release in
-- force and the ones scheduled ahead.
create function private.ride_activation_method_stop_state(p_origin text,p_destination text,p_method text) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(private.ride_activation_method_state(p_origin,p_destination,p_method),
   jsonb_build_object('origin',p_origin,'destination',p_destination,'method',p_method,'evidence_ref',null,'valid_until',null))
  ||jsonb_build_object('scheduled',coalesce((select jsonb_agg(jsonb_build_object('evidence_ref',r.evidence_ref,
     'valid_from',private.ride_activation_ts(lower(r.validity)),'valid_until',private.ride_activation_ts(upper(r.validity))) order by lower(r.validity))
   from private.ride_method_releases r where r.environment='live' and r.origin=p_origin and r.destination=p_destination and r.method=p_method
     and lower(r.validity)>now()),'[]'::jsonb))
$$;
create function private.ride_activation_disable_method(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=private.ride_activation_method_target(p->'target',array['until']); v_cut timestamptz:=private.ride_activation_cut(p->'target');
 r private.ride_method_releases; v_before jsonb;
begin
 if p->'target' ? 'until' then t:=t||jsonb_build_object('until',private.ride_activation_ts(v_cut)); end if;
 perform from private.ride_method_releases x where x.environment='live' and x.origin=t->>'origin' and x.destination=t->>'destination'
   and x.method=t->>'method' order by x.id for update;
 if not found then raise exception 'ride_activation_not_found'; end if;
 v_before:=private.ride_activation_method_stop_state(t->>'origin',t->>'destination',t->>'method');
 for r in select * from private.ride_method_releases x where x.environment='live' and x.origin=t->>'origin' and x.destination=t->>'destination'
   and x.method=t->>'method' and upper(x.validity)>v_cut order by lower(x.validity) loop
   if lower(r.validity)<v_cut then update private.ride_method_releases set validity=tstzrange(lower(validity),v_cut) where id=r.id;
   elsif exists(select from private.ride_payment_orders o where o.release_id=r.id) then
     update private.ride_method_releases set validity=tstzrange(lower(validity),lower(validity),'[]') where id=r.id and not (upper(validity)=lower(validity));
   else delete from private.ride_method_releases where id=r.id; end if;
 end loop;
 return jsonb_build_object('target',t,'before',v_before,'after',private.ride_activation_method_stop_state(t->>'origin',t->>'destination',t->>'method'));
end $$;
create function private.ride_activation_live_method(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('origin',r.origin,'destination',r.destination,'method',r.method,'evidence_ref',r.evidence_ref,
   'valid_from',private.ride_activation_ts(lower(r.validity)),'valid_until',private.ride_activation_ts(upper(r.validity)),'active',r.validity @> now())
   order by r.origin,r.destination,r.method,upper(r.validity) desc),'[]'::jsonb)
 from (select x.* from private.ride_method_releases x where x.environment='live' and upper(x.validity)>now()-interval '30 days'
   order by upper(x.validity) desc limit 200) r
$$;

-- ── Grants ──
revoke all on function private.ride_activation_end(jsonb,text),private.ride_activation_finance_state(),
 private.ride_activation_corridor_state(text,text),private.ride_activation_psp_target(jsonb,text[]),
 private.ride_activation_method_state(text,text,text),private.ride_activation_method_target(jsonb,text[]),
 private.ride_activation_method_stop_state(text,text,text)
 from public,anon,authenticated,service_role;
do $$ declare d text; o text; begin
 foreach d in array array['psp','method'] loop
   foreach o in array array['check','state','apply','disable','live'] loop
     execute format('revoke all on function private.%I(jsonb) from public,anon,authenticated,service_role','ride_activation_'||o||'_'||d);
   end loop;
 end loop;
end $$;
