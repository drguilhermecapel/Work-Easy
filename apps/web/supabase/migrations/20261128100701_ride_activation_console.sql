-- O17 follow-up · "Liberação do turno" console. The live activation tables had no admin screen:
-- the team wrote each row through the backend. Finance administrators now record them through
-- RPCs with four eyes: whatever enables or widens something in live is a proposal by one admin
-- that takes effect only when a different active finance admin approves it, seeing the state
-- before and after; the proposal expires after 72 h and every rule is checked again at approval.
-- Turning something off in live is immediate, by one admin, audited. Every live enabling row
-- needs a real (non-rehearsal) evidence reference and a finite validity. Domains are registered
-- in private.ride_activation_domains; each one supplies five functions private.ride_activation_<op>_<domain>(jsonb) (op: check, state,
-- apply, disable, live) that the dispatcher private.ride_activation_call runs by name. This file
-- registers "area", "modality" and "network". Nothing is seeded in live and nothing is enabled.

-- ── Evidence rule ──
-- A real reference: 1..160 characters, not starting (accent- and case-insensitively) with ficticio, ensaio or test(e).
-- The text is first brought to compatibility decomposition (NFKD), so fullwidth letters and
-- ligatures become plain letters and every accent becomes a combining mark; combining marks and
-- invisible format characters are then dropped before the comparison.
create function private.ride_activation_fold(p text) returns text language sql immutable set search_path='' as $$
 select regexp_replace(normalize(p,NFKD),'[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f\u00ad\u034f\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]','','g')
$$;
create function private.ride_activation_real_ref(p text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(length(trim(p)) between 1 and 160 and private.ride_activation_fold(p) !~* '^[^a-z0-9]*(ficticio|ensaio|test)',false)
$$;
-- The rule is enforced by the console RPCs, not as table constraints: earlier pgTAP files write
-- live rows directly with rehearsal references inside their rolled-back runs.
-- The live network switches gain the reference and validity of the act that turned them on.
alter table private.ride_network add column release_ref text check(release_ref is null or length(trim(release_ref)) between 1 and 160),
 add column release_until timestamptz;

-- ── Tables ──
create table private.ride_activation_domains(
 domain text primary key check(domain ~ '^[a-z][a-z_]{1,23}$'),
 label text not null check(length(trim(label)) between 1 and 80),
 position smallint not null unique);
insert into private.ride_activation_domains(domain,label,position) values
 ('area','Áreas do corredor',10),('modality','Modalidades da praça',20),('network','Chaves da rede',30);
create table private.ride_activation_proposals(
 id uuid primary key default gen_random_uuid(),
 domain text not null references private.ride_activation_domains(domain),
 target jsonb not null check(jsonb_typeof(target)='object' and octet_length(target::text)<=500),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=4000),
 before jsonb check(before is null or octet_length(before::text)<=8000),
 after jsonb not null check(octet_length(after::text)<=8000),
 evidence_ref text not null check(length(trim(evidence_ref)) between 1 and 160),
 valid_until timestamptz not null check(isfinite(valid_until)),
 proposer uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected','expired','withdrawn')),
 approver uuid references public.profiles(id),
 decided_at timestamptz,
 decision_note text check(decision_note is null or length(trim(decision_note)) between 1 and 300),
 result jsonb check(result is null or octet_length(result::text)<=8000),
 check(expires_at=created_at+interval '72 hours'),
 check((status='pending')=(decided_at is null)),
 check(status not in ('approved','rejected') or (approver is not null and approver<>proposer)),
 check(status in ('approved','rejected') or approver is null),
 check((status='approved')=(result is not null)));
-- One pending proposal per target: the approver always compares against the current state.
create unique index ride_activation_one_pending on private.ride_activation_proposals(domain,target) where status='pending';
create index ride_activation_decided on private.ride_activation_proposals(decided_at desc) where status<>'pending';
-- Immediate stops, kept beside the audit so the console can show them.
create table private.ride_activation_stops(
 id uuid primary key default gen_random_uuid(),
 domain text not null references private.ride_activation_domains(domain),
 target jsonb not null check(jsonb_typeof(target)='object' and octet_length(target::text)<=500),
 before jsonb check(before is null or octet_length(before::text)<=8000),
 after jsonb check(after is null or octet_length(after::text)<=8000),
 reason text not null check(length(trim(reason)) between 1 and 300),
 actor uuid not null references public.profiles(id),
 stopped_at timestamptz not null default now());
create index ride_activation_stops_at on private.ride_activation_stops(stopped_at desc);
create table private.ride_activation_requests(
 actor uuid not null,key uuid not null,kind text not null,input jsonb not null,result jsonb not null,
 created_at timestamptz not null default now(),primary key(actor,key));
do $$ declare t text; begin
 foreach t in array array['ride_activation_domains','ride_activation_proposals','ride_activation_stops','ride_activation_requests'] loop
   execute format('alter table private.%I enable row level security',t);
   execute format('revoke all on private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- A proposal keeps what was proposed; only a pending one is decided, once.
create function private.guard_ride_activation_proposal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' or old.status<>'pending' or (new.id,new.domain,new.target,new.payload,new.before,new.after,new.evidence_ref,new.valid_until,
    new.proposer,new.created_at,new.expires_at) is distinct from (old.id,old.domain,old.target,old.payload,old.before,old.after,old.evidence_ref,
    old.valid_until,old.proposer,old.created_at,old.expires_at) then raise exception 'not_allowed'; end if;
 return new;
end $$;
create trigger ride_activation_proposal_guard before update or delete on private.ride_activation_proposals
 for each row execute function private.guard_ride_activation_proposal();
create function private.guard_ride_activation_stop() returns trigger language plpgsql security definer set search_path='' as $$
begin raise exception 'not_allowed'; end $$;
create trigger ride_activation_stop_guard before update or delete on private.ride_activation_stops
 for each row execute function private.guard_ride_activation_stop();

-- ── Helpers ──
create function private.ride_activation_admin() returns uuid language plpgsql stable security definer set search_path='' as $$
begin
 perform private.require_ride_finance_admin();
 if not private.ride_active_user(auth.uid()) then raise exception 'not_allowed'; end if;
 return auth.uid();
end $$;
-- A finance administrator with an active profile, as private.ride_activation_admin requires of the caller.
create function private.ride_activation_admin_ok(p_uid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select p_uid is not null and exists(select from public.admins a where a.user_id=p_uid) and private.ride_active_user(p_uid)
$$;
-- The optional "until" of a disable target: shorten to an instant ahead; absent means now.
create function private.ride_activation_cut(p_target jsonb) returns timestamptz language plpgsql stable set search_path='' as $$
declare v timestamptz;
begin
 if not p_target ? 'until' then return now(); end if;
 if jsonb_typeof(p_target->'until') is distinct from 'string' or length(p_target->>'until')>40 then raise exception 'invalid_input'; end if;
 begin v:=(p_target->>'until')::timestamptz; exception when others then raise exception 'invalid_input'; end;
 if not isfinite(v) or v<=now() then raise exception 'invalid_input'; end if;
 return v;
end $$;
create function private.ride_activation_text(p text,p_max int) returns boolean language sql immutable set search_path='' as $$
 select coalesce(length(trim(p)) between 1 and p_max,false)
$$;
-- Canonical instant in the jsonb states, so states compare equal whatever the session time zone.
create function private.ride_activation_ts(p timestamptz) returns text language sql stable set search_path='' as $$
 select case when p is null then null when not isfinite(p) then p::text else to_char(p at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end
$$;
-- Live enabling: every reference real and a validity ahead, within 24 months.
create function private.ride_activation_evidence(p_refs text[],p_until timestamptz) returns void language plpgsql stable set search_path='' as $$
begin
 if p_until is null or not isfinite(p_until) or p_until<=now() or p_until>now()+interval '24 months'
    or exists(select from unnest(p_refs) r where not private.ride_activation_real_ref(r)) then
   raise exception 'ride_activation_evidence_required'; end if;
end $$;
create function private.ride_activation_lock() returns void language sql security definer set search_path='' as $$
 select pg_advisory_xact_lock(hashtextextended('ride_activation',0))
$$;
create function private.ride_activation_replay(p_uid uuid,p_key uuid,p_kind text,p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.ride_activation_requests;
begin
 if p_key is null then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_uid::text||p_key::text,0));
 select * into r from private.ride_activation_requests where actor=p_uid and key=p_key;
 if not found then return null; end if;
 if r.kind<>p_kind or r.input<>p_input then raise exception 'idempotency_conflict'; end if;
 return r.result;
end $$;
create function private.ride_activation_remember(p_uid uuid,p_key uuid,p_kind text,p_input jsonb,p_result jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 insert into private.ride_activation_requests(actor,key,kind,input,result) values(p_uid,p_key,p_kind,p_input,p_result);
 return p_result;
end $$;
-- What the live network needs before each switch.
create function private.ride_activation_readiness() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'area_quote',exists(select from private.ride_area_authorizations a where a.until_at>now() and a.quote_enabled),
  'area_dispatch',exists(select from private.ride_area_authorizations a where a.until_at>now() and a.quote_enabled and a.dispatch_enabled),
  'area_monetization',exists(select from private.ride_area_authorizations a where a.until_at>now() and a.quote_enabled and a.monetization_enabled),
  'modality_car',exists(select from private.ride_market_modalities m where m.environment='live' and m.modality='car' and m.status='authorized'
     and m.valid_until>now() and 'passenger'=any(m.roles)),
  'finance_release',exists(select from private.ride_live_finance_release f where f.enabled and f.until_at>now()),
  -- Two live areas with quote in force (possibly the same one) and a live insurance policy in
  -- force in each direction between them: without a policy in force no driver enters the shift.
  'safety_policy',exists(select from private.ride_area_authorizations a join private.ride_area_authorizations b on true
     where a.until_at>now() and a.quote_enabled and b.until_at>now() and b.quote_enabled
     and exists(select from private.ride_safety_policies s where s.environment='live' and s.origin=a.area and s.destination=b.area and s.period @> now())
     and exists(select from private.ride_safety_policies s where s.environment='live' and s.origin=b.area and s.destination=a.area and s.period @> now())))
$$;

-- ── Dispatcher ──
-- Runs private.ride_activation_<op>_<domain>(jsonb) for a registered domain. The name is built
-- from a fixed op list and a registered, pattern-checked domain, and quoted with %I.
create function private.ride_activation_call(p_op text,p_domain text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_fn text; r jsonb;
begin
 if p_op is null or p_op not in ('check','state','apply','disable','live') or p_domain is null
    or not exists(select from private.ride_activation_domains d where d.domain=p_domain) then raise exception 'ride_activation_domain_unknown'; end if;
 v_fn:='ride_activation_'||p_op||'_'||p_domain;
 if to_regprocedure(format('private.%I(jsonb)',v_fn)) is null then raise exception 'ride_activation_domain_unknown'; end if;
 execute format('select private.%I($1)',v_fn) into r using p;
 return r;
end $$;
-- The common rules, then the rules of the domain. Answers the normalized envelope:
-- {target, payload, after, evidence_ref, valid_until}.
create function private.ride_activation_checked(p_domain text,p_target jsonb,p_payload jsonb,p_evidence_ref text,p_valid_until timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_ev text:=trim(p_evidence_ref); c jsonb;
begin
 if p_target is null or jsonb_typeof(p_target)<>'object' or octet_length(p_target::text)>500
    or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>4000 or v_ev is null or v_ev='' then
   raise exception 'invalid_input'; end if;
 perform private.ride_activation_evidence(array[v_ev],p_valid_until);
 c:=private.ride_activation_call('check',p_domain,jsonb_build_object('target',p_target,'payload',p_payload,'evidence_ref',v_ev,
   'valid_until',private.ride_activation_ts(p_valid_until)));
 if c is null or jsonb_typeof(c->'target')<>'object' or jsonb_typeof(c->'payload')<>'object' or jsonb_typeof(c->'after')<>'object' then
   raise exception 'ride_activation_domain_unknown'; end if;
 return jsonb_build_object('target',c->'target','payload',c->'payload','after',c->'after','evidence_ref',v_ev,
   'valid_until',private.ride_activation_ts(p_valid_until));
end $$;
-- Applies an approved proposal: every rule again, the state still the one the approver saw.
create function private.ride_activation_apply(p_proposal uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.ride_activation_proposals; c jsonb;
begin
 select * into strict r from private.ride_activation_proposals where id=p_proposal;
 -- Four eyes means two current administrators: a proposer who lost the role no longer counts.
 if not private.ride_activation_admin_ok(r.proposer) then raise exception 'ride_activation_proposer_inactive'; end if;
 c:=private.ride_activation_checked(r.domain,r.target,r.payload,r.evidence_ref,r.valid_until);
 if c->'after' is distinct from r.after or private.ride_activation_call('state',r.domain,c) is distinct from r.before then
   raise exception 'ride_activation_stale'; end if;
 return private.ride_activation_call('apply',r.domain,c);
end $$;
create function private.ride_activation_sweep() returns void language plpgsql security definer set search_path='' as $$
declare r record;
begin
 for r in update private.ride_activation_proposals set status='expired',decided_at=now() where status='pending' and expires_at<=now()
   returning id,domain loop
   perform private.audit('ride.activation_expired','ride_activation_proposals',r.id::text,jsonb_build_object('domain',r.domain));
 end loop;
 -- A proposal whose proposer is no longer an active finance admin is withdrawn.
 for r in update private.ride_activation_proposals set status='withdrawn',decided_at=now()
   where status='pending' and not private.ride_activation_admin_ok(proposer) returning id,domain loop
   perform private.audit('ride.activation_withdrawn','ride_activation_proposals',r.id::text,jsonb_build_object('domain',r.domain,'reason','proposer_inactive'));
 end loop;
end $$;
create function private.ride_activation_view(r private.ride_activation_proposals,p_uid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',r.id,'domain',r.domain,'label',(select d.label from private.ride_activation_domains d where d.domain=r.domain),
  'target',r.target,'payload',r.payload,'before',r.before,'after',r.after,'evidence_ref',r.evidence_ref,
  'valid_until',private.ride_activation_ts(r.valid_until),'proposer_label',(select p.full_name from public.profiles p where p.id=r.proposer),
  'mine',r.proposer=p_uid,'created_at',private.ride_activation_ts(r.created_at),'expires_at',private.ride_activation_ts(r.expires_at),
  'status',case when r.status='pending' and r.expires_at<=now() then 'expired' else r.status end,
  'approver_label',(select p.full_name from public.profiles p where p.id=r.approver),
  'decided_at',private.ride_activation_ts(r.decided_at),'decision_note',r.decision_note)
$$;
create function private.ride_activation_stop_view(s private.ride_activation_stops) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',s.id,'domain',s.domain,'target',s.target,'before',s.before,'after',s.after,'reason',s.reason,
  'actor_label',(select p.full_name from public.profiles p where p.id=s.actor),'stopped_at',private.ride_activation_ts(s.stopped_at))
$$;

-- ── Domain "area": private.ride_area_authorizations (live only) ──
-- target {area}; payload {legal_ref, privacy_ref, ops_ref, quote_enabled, dispatch_enabled, monetization_enabled};
-- the validity is until_at. Dispatch and monetization ride on quote.
create function private.ride_activation_area_state(p_area text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('area',a.area,'legal_ref',a.legal_ref,'privacy_ref',a.privacy_ref,'ops_ref',a.ops_ref,
  'until_at',private.ride_activation_ts(a.until_at),'quote_enabled',a.quote_enabled,'dispatch_enabled',a.dispatch_enabled,
  'monetization_enabled',a.monetization_enabled) from private.ride_area_authorizations a where a.area=p_area
$$;
create function private.ride_activation_check_area(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_area text:=trim(p->'target'->>'area'); x jsonb:=p->'payload';
 v_legal text:=trim(x->>'legal_ref'); v_privacy text:=trim(x->>'privacy_ref'); v_ops text:=trim(x->>'ops_ref'); q boolean; d boolean; m boolean;
begin
 if not private.ride_activation_text(v_area,120) or exists(select from jsonb_object_keys(p->'target') k where k<>'area')
    or exists(select from unnest(array['quote_enabled','dispatch_enabled','monetization_enabled']) k where jsonb_typeof(x->k) is distinct from 'boolean')
    or exists(select from jsonb_object_keys(x) k where k not in ('legal_ref','privacy_ref','ops_ref','quote_enabled','dispatch_enabled','monetization_enabled')) then
   raise exception 'invalid_input'; end if;
 q:=(x->>'quote_enabled')::boolean; d:=(x->>'dispatch_enabled')::boolean; m:=(x->>'monetization_enabled')::boolean;
 if (d or m) and not q then raise exception 'ride_activation_switch_order'; end if;
 perform private.ride_activation_evidence(array[v_legal,v_privacy,v_ops],(p->>'valid_until')::timestamptz);
 return jsonb_build_object('target',jsonb_build_object('area',v_area),
  'payload',jsonb_build_object('legal_ref',v_legal,'privacy_ref',v_privacy,'ops_ref',v_ops,'quote_enabled',q,'dispatch_enabled',d,'monetization_enabled',m),
  'after',jsonb_build_object('area',v_area,'legal_ref',v_legal,'privacy_ref',v_privacy,'ops_ref',v_ops,'until_at',p->>'valid_until',
    'quote_enabled',q,'dispatch_enabled',d,'monetization_enabled',m));
end $$;
create function private.ride_activation_state_area(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_activation_area_state(p->'target'->>'area')
$$;
create function private.ride_activation_apply_area(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare x jsonb:=p->'payload'; v_area text:=p->'target'->>'area';
begin
 insert into private.ride_area_authorizations(area,legal_ref,privacy_ref,ops_ref,until_at,quote_enabled,dispatch_enabled,monetization_enabled)
 values(v_area,x->>'legal_ref',x->>'privacy_ref',x->>'ops_ref',(p->>'valid_until')::timestamptz,(x->>'quote_enabled')::boolean,
   (x->>'dispatch_enabled')::boolean,(x->>'monetization_enabled')::boolean)
 on conflict(area) do update set legal_ref=excluded.legal_ref,privacy_ref=excluded.privacy_ref,ops_ref=excluded.ops_ref,until_at=excluded.until_at,
   quote_enabled=excluded.quote_enabled,dispatch_enabled=excluded.dispatch_enabled,monetization_enabled=excluded.monetization_enabled;
 return private.ride_activation_area_state(v_area);
end $$;
-- target {area, switch?, until?}: with neither, every switch of the area goes off now; switch
-- 'quote' (all), 'dispatch' or 'monetization' turns off only that one; until (an instant ahead)
-- brings the validity forward. Never turns anything on and never extends.
create function private.ride_activation_disable_area(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=coalesce(p->'target','null'); v_area text; v_sw text; v_cut timestamptz; v_before jsonb; q boolean; d boolean; m boolean; n jsonb;
begin
 if jsonb_typeof(t) is distinct from 'object' or exists(select from jsonb_object_keys(t) k where k not in ('area','switch','until'))
    or jsonb_typeof(t->'area') is distinct from 'string' or (t ? 'switch' and (jsonb_typeof(t->'switch') is distinct from 'string'
      or t->>'switch' not in ('quote','dispatch','monetization'))) then raise exception 'invalid_input'; end if;
 v_area:=trim(t->>'area'); v_sw:=t->>'switch';
 if not private.ride_activation_text(v_area,120) then raise exception 'invalid_input'; end if;
 if t ? 'until' then v_cut:=private.ride_activation_cut(t); end if;
 q:=coalesce(v_sw='quote',v_cut is null); d:=q or coalesce(v_sw='dispatch',false); m:=q or coalesce(v_sw='monetization',false);
 perform from private.ride_area_authorizations where area=v_area for update;
 v_before:=private.ride_activation_area_state(v_area);
 if v_before is null then raise exception 'ride_activation_not_found'; end if;
 update private.ride_area_authorizations set quote_enabled=quote_enabled and not q,dispatch_enabled=dispatch_enabled and not d,
   monetization_enabled=monetization_enabled and not m,until_at=case when v_cut is not null and until_at>v_cut then v_cut else until_at end
  where area=v_area and ((quote_enabled and q) or (dispatch_enabled and d) or (monetization_enabled and m) or (v_cut is not null and until_at>v_cut));
 n:=jsonb_build_object('area',v_area);
 if v_sw is not null then n:=n||jsonb_build_object('switch',v_sw); end if;
 if v_cut is not null then n:=n||jsonb_build_object('until',private.ride_activation_ts(v_cut)); end if;
 return jsonb_build_object('target',n,'before',v_before,'after',private.ride_activation_area_state(v_area));
end $$;
create function private.ride_activation_live_area(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(private.ride_activation_area_state(a.area) order by a.area),'[]'::jsonb)
 from (select x.area from private.ride_area_authorizations x order by x.area limit 200) a
$$;

-- ── Domain "modality": the live row of private.ride_market_modalities ──
-- target {market, modality}; payload {open_from, open_until ("HH:MM" or both null), roles};
-- authorization_ref is the evidence reference and valid_until the validity. Only a modality
-- with an operational flow is authorized. Turning off returns the row to inventory.
create function private.ride_activation_modality_state(p_market text,p_modality text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('market',m.market,'modality',m.modality,'label',d.label,'operational',d.operational,'status',m.status,
  'authorization_ref',m.authorization_ref,'valid_until',private.ride_activation_ts(m.valid_until),
  'open_from',to_char(m.open_from,'HH24:MI'),'open_until',to_char(m.open_until,'HH24:MI'),'roles',to_jsonb(m.roles))
 from private.ride_market_modalities m join private.ride_modalities d on d.code=m.modality
 where m.environment='live' and m.market=p_market and m.modality=p_modality
$$;
create function private.ride_activation_check_modality(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_market text:=trim(p->'target'->>'market'); v_mod text:=trim(p->'target'->>'modality'); x jsonb:=p->'payload';
 v_from text; v_until text; v_roles text[]; v_before jsonb;
begin
 if not private.ride_activation_text(v_market,40) or not private.ride_activation_text(v_mod,24)
    or exists(select from jsonb_object_keys(p->'target') k where k not in ('market','modality'))
    or exists(select from jsonb_object_keys(x) k where k not in ('open_from','open_until','roles'))
    or jsonb_typeof(x->'roles') is distinct from 'array'
    or exists(select from jsonb_array_elements(x->'roles') e where jsonb_typeof(e)<>'string' or e#>>'{}' not in ('passenger','driver'))
    or coalesce(jsonb_typeof(x->'open_from'),'null') not in ('null','string') or coalesce(jsonb_typeof(x->'open_until'),'null') not in ('null','string') then
   raise exception 'invalid_input'; end if;
 v_from:=nullif(x->>'open_from',''); v_until:=nullif(x->>'open_until','');
 select array_agg(distinct e order by e) into v_roles from jsonb_array_elements_text(x->'roles') e;
 if v_roles is null or (v_from is null)<>(v_until is null)
    or (v_from is not null and (v_from !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or v_until !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or v_from=v_until)) then
   raise exception 'invalid_input'; end if;
 v_before:=private.ride_activation_modality_state(v_market,v_mod);
 if v_before is null then raise exception 'ride_activation_not_found'; end if;
 if not (v_before->>'operational')::boolean then raise exception 'ride_activation_not_operational'; end if;
 return jsonb_build_object('target',jsonb_build_object('market',v_market,'modality',v_mod),
  'payload',jsonb_build_object('open_from',v_from,'open_until',v_until,'roles',to_jsonb(v_roles)),
  'after',v_before||jsonb_build_object('status','authorized','authorization_ref',p->>'evidence_ref','valid_until',p->>'valid_until',
    'open_from',v_from,'open_until',v_until,'roles',to_jsonb(v_roles)));
end $$;
create function private.ride_activation_state_modality(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_activation_modality_state(p->'target'->>'market',p->'target'->>'modality')
$$;
create function private.ride_activation_apply_modality(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare x jsonb:=p->'payload'; v_market text:=p->'target'->>'market'; v_mod text:=p->'target'->>'modality';
begin
 update private.ride_market_modalities set status='authorized',authorization_ref=p->>'evidence_ref',valid_until=(p->>'valid_until')::timestamptz,
   open_from=(x->>'open_from')::time,open_until=(x->>'open_until')::time,roles=array(select jsonb_array_elements_text(x->'roles'))
 where environment='live' and market=v_market and modality=v_mod;
 return private.ride_activation_modality_state(v_market,v_mod);
end $$;
-- target {market, modality, until?}: without until the row returns to inventory now; with until
-- (an instant ahead) only the validity is brought forward.
create function private.ride_activation_disable_modality(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=coalesce(p->'target','null'); v_market text; v_mod text; v_cut timestamptz; v_before jsonb; n jsonb;
begin
 if jsonb_typeof(t) is distinct from 'object' or exists(select from jsonb_object_keys(t) k where k not in ('market','modality','until'))
    or jsonb_typeof(t->'market') is distinct from 'string' or jsonb_typeof(t->'modality') is distinct from 'string' then raise exception 'invalid_input'; end if;
 v_market:=trim(t->>'market'); v_mod:=trim(t->>'modality');
 if not private.ride_activation_text(v_market,40) or not private.ride_activation_text(v_mod,24) then raise exception 'invalid_input'; end if;
 if t ? 'until' then v_cut:=private.ride_activation_cut(t); end if;
 perform from private.ride_market_modalities where environment='live' and market=v_market and modality=v_mod for update;
 v_before:=private.ride_activation_modality_state(v_market,v_mod);
 if v_before is null then raise exception 'ride_activation_not_found'; end if;
 if v_cut is null then
   update private.ride_market_modalities set status='inventory' where environment='live' and market=v_market and modality=v_mod and status<>'inventory';
 else
   update private.ride_market_modalities set valid_until=v_cut where environment='live' and market=v_market and modality=v_mod
     and status<>'inventory' and (valid_until is null or valid_until>v_cut);
 end if;
 n:=jsonb_build_object('market',v_market,'modality',v_mod);
 if v_cut is not null then n:=n||jsonb_build_object('until',private.ride_activation_ts(v_cut)); end if;
 return jsonb_build_object('target',n,'before',v_before,'after',private.ride_activation_modality_state(v_market,v_mod));
end $$;
create function private.ride_activation_live_modality(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(private.ride_activation_modality_state(m.market,m.modality) order by m.market,d.position),'[]'::jsonb)
 from private.ride_market_modalities m join private.ride_modalities d on d.code=m.modality where m.environment='live'
$$;

-- ── Domain "network": the live row of private.ride_network ──
-- target {}; payload {module_enabled, quote_enabled, dispatch_enabled, monetization_enabled};
-- release_ref is the evidence reference and release_until the validity. Switches go in order
-- (module, quote, dispatch, monetization) and each needs what it runs on: a live area for the
-- capability, the economic car modality authorized, and the finance release for monetization.
create function private.ride_activation_network_state() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('module_enabled',n.module_enabled,'quote_enabled',n.quote_enabled,'dispatch_enabled',n.dispatch_enabled,
  'monetization_enabled',n.monetization_enabled,'release_ref',n.release_ref,'release_until',private.ride_activation_ts(n.release_until))
 from private.ride_network n where n.environment='live'
$$;
create function private.ride_activation_check_network(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare x jsonb:=p->'payload'; v_mod boolean; q boolean; d boolean; m boolean; r jsonb:=private.ride_activation_readiness();
begin
 if exists(select from jsonb_object_keys(p->'target'))
    or exists(select from unnest(array['module_enabled','quote_enabled','dispatch_enabled','monetization_enabled']) k where jsonb_typeof(x->k) is distinct from 'boolean')
    or exists(select from jsonb_object_keys(x) k where k not in ('module_enabled','quote_enabled','dispatch_enabled','monetization_enabled')) then
   raise exception 'invalid_input'; end if;
 v_mod:=(x->>'module_enabled')::boolean; q:=(x->>'quote_enabled')::boolean; d:=(x->>'dispatch_enabled')::boolean; m:=(x->>'monetization_enabled')::boolean;
 if (q and not v_mod) or (d and not q) or (m and not d) then raise exception 'ride_activation_switch_order'; end if;
 if (q and not (r->>'area_quote')::boolean) or (d and not (r->>'area_dispatch')::boolean) or (m and not (r->>'area_monetization')::boolean) then
   raise exception 'ride_activation_needs_area'; end if;
 if q and not (r->>'modality_car')::boolean then raise exception 'ride_activation_needs_modality'; end if;
 if q and not (r->>'safety_policy')::boolean then raise exception 'ride_activation_needs_safety'; end if;
 if m and not (r->>'finance_release')::boolean then raise exception 'ride_activation_needs_finance'; end if;
 return jsonb_build_object('target','{}'::jsonb,
  'payload',jsonb_build_object('module_enabled',v_mod,'quote_enabled',q,'dispatch_enabled',d,'monetization_enabled',m),
  'after',jsonb_build_object('module_enabled',v_mod,'quote_enabled',q,'dispatch_enabled',d,'monetization_enabled',m,
    'release_ref',p->>'evidence_ref','release_until',p->>'valid_until'));
end $$;
create function private.ride_activation_state_network(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_activation_network_state()
$$;
create function private.ride_activation_apply_network(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare x jsonb:=p->'payload';
begin
 update private.ride_network set module_enabled=(x->>'module_enabled')::boolean,quote_enabled=(x->>'quote_enabled')::boolean,
   dispatch_enabled=(x->>'dispatch_enabled')::boolean,monetization_enabled=(x->>'monetization_enabled')::boolean,
   release_ref=p->>'evidence_ref',release_until=(p->>'valid_until')::timestamptz
 where environment='live';
 return private.ride_activation_network_state();
end $$;
-- target {switch?, until?}: with neither, every switch goes off now; switch (module, quote,
-- dispatch, monetization) turns off that one and the ones that run on it, keeping the earlier
-- ones; until (an instant ahead) brings the validity of the act forward.
create function private.ride_activation_disable_network(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=coalesce(p->'target','null'); v_sw text; v_cut timestamptz; v_from int; v_before jsonb; n jsonb:='{}';
begin
 if jsonb_typeof(t) is distinct from 'object' or exists(select from jsonb_object_keys(t) k where k not in ('switch','until'))
    or (t ? 'switch' and (jsonb_typeof(t->'switch') is distinct from 'string'
      or t->>'switch' not in ('module','quote','dispatch','monetization'))) then raise exception 'invalid_input'; end if;
 v_sw:=t->>'switch';
 if t ? 'until' then v_cut:=private.ride_activation_cut(t); end if;
 -- The first switch to turn off: 1 module .. 4 monetization; 5 keeps every switch.
 v_from:=case v_sw when 'module' then 1 when 'quote' then 2 when 'dispatch' then 3 when 'monetization' then 4
   else case when v_cut is null then 1 else 5 end end;
 perform from private.ride_network where environment='live' for update;
 v_before:=private.ride_activation_network_state();
 update private.ride_network set module_enabled=module_enabled and v_from>1,quote_enabled=quote_enabled and v_from>2,
   dispatch_enabled=dispatch_enabled and v_from>3,monetization_enabled=monetization_enabled and v_from>4,
   release_until=case when v_cut is not null and (release_until is null or release_until>v_cut) then v_cut else release_until end
  where environment='live' and ((module_enabled and v_from<=1) or (quote_enabled and v_from<=2) or (dispatch_enabled and v_from<=3)
    or (monetization_enabled and v_from<=4) or (v_cut is not null and (release_until is null or release_until>v_cut)));
 if v_sw is not null then n:=n||jsonb_build_object('switch',v_sw); end if;
 if v_cut is not null then n:=n||jsonb_build_object('until',private.ride_activation_ts(v_cut)); end if;
 return jsonb_build_object('target',n,'before',v_before,'after',private.ride_activation_network_state());
end $$;
create function private.ride_activation_live_network(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_activation_network_state()||jsonb_build_object('readiness',private.ride_activation_readiness())
$$;

-- ── Runtime gates of a released network ──
-- The act that turned the live switches on lasts only until release_until: once it passes,
-- every reader of the live switches treats them as off. A network released through this
-- console (release_ref set) also needs, for each trip, the economic car modality authorized in
-- the trip's market through the trip and, to dispatch, a live insurance policy in force for the
-- direction through the trip, so stopping the car modality or the policy stops new trips too.
-- Rows written before this console (no release reference, no validity) keep their old reading.
create function private.ride_activation_network_current() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select n.release_until is null or n.release_until>now() from private.ride_network n where n.environment='live'),false)
$$;
create function private.ride_activation_release_covers(p_origin text,p_destination text,p_until timestamptz,p_dispatch boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select (n.release_until is null or n.release_until>=greatest(now(),p_until)) and (n.release_ref is null or (
     exists(select from private.ride_market_modalities m where m.environment='live' and m.modality='car' and m.status='authorized'
       and 'passenger'=any(m.roles) and m.valid_until>=greatest(now(),p_until)
       and m.market=(private.ride_market_for('live',p_origin,p_destination)).code)
     and (not p_dispatch or exists(select from private.ride_safety_policies s where s.environment='live' and s.origin=p_origin
       and s.destination=p_destination and s.period @> now() and not upper_inf(s.period) and upper(s.period)>=greatest(now(),p_until)))))
  from private.ride_network n where n.environment='live'),false)
$$;
alter function private.ride_scope_covers(text,text,timestamptz,boolean,boolean) rename to ride_scope_covers_before_activation;
create function private.ride_scope_covers(p_origin text,p_destination text,p_until timestamptz,p_dispatch boolean,p_fee boolean) returns boolean
language sql stable set search_path='' as $$
 select private.ride_scope_covers_before_activation(p_origin,p_destination,p_until,p_dispatch,p_fee)
   and private.ride_activation_release_covers(p_origin,p_destination,p_until,p_dispatch)
$$;
alter function private.require_ride_feature(text) rename to require_ride_feature_before_activation;
create function private.require_ride_feature(p_feature text) returns uuid language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature_before_activation(p_feature);
begin
 if private.ride_env()='live' and not private.ride_activation_network_current() then raise exception 'ride_feature_disabled'; end if;
 return v_uid;
end $$;
alter function private.ride_method(public.ride_legs,text) rename to ride_method_before_activation;
create function private.ride_method(l public.ride_legs,m text) returns uuid language sql stable set search_path='' as $$
 select private.ride_method_before_activation(l,m) where l.environment<>'live' or private.ride_activation_network_current()
$$;
alter function private.ride_live_psp_permitted(public.ride_legs) rename to ride_live_psp_permitted_before_activation;
create function private.ride_live_psp_permitted(l public.ride_legs) returns boolean language sql stable security definer set search_path='' as $$
 select private.ride_live_psp_permitted_before_activation(l) and private.ride_activation_network_current()
$$;

-- ── Public RPCs ──
-- The live state of each domain, the pending proposals and the last decisions and stops.
create function public.admin_ride_activation_overview() returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.ride_activation_admin();
begin
 perform private.ride_activation_lock();
 perform private.ride_activation_sweep();
 return jsonb_build_object('environment',private.ride_env(),
  'active_admins',(select count(*) from public.admins a join public.profiles p on p.id=a.user_id and p.deleted_at is null),
  'domains',(select jsonb_agg(jsonb_build_object('domain',d.domain,'label',d.label,'live',private.ride_activation_call('live',d.domain,'{}'::jsonb))
     order by d.position) from private.ride_activation_domains d),
  'readiness',private.ride_activation_readiness(),
  'finance_release',(select jsonb_build_object('enabled',f.enabled,'evidence_ref',f.evidence_ref,'until_at',private.ride_activation_ts(f.until_at))
     from private.ride_live_finance_release f),
  'pending',coalesce((select jsonb_agg(private.ride_activation_view(r,v_uid) order by r.created_at,r.id)
     from (select x.* from private.ride_activation_proposals x where x.status='pending' order by x.created_at,x.id limit 100) r),'[]'::jsonb),
  'decisions',coalesce((select jsonb_agg(private.ride_activation_view(r,v_uid) order by r.decided_at desc,r.id)
     from (select x.* from private.ride_activation_proposals x where x.status<>'pending' order by x.decided_at desc,x.id limit 20) r),'[]'::jsonb),
  'stops',coalesce((select jsonb_agg(private.ride_activation_stop_view(s) order by s.stopped_at desc,s.id)
     from (select x.* from private.ride_activation_stops x order by x.stopped_at desc,x.id limit 20) s),'[]'::jsonb));
end $$;
create function public.admin_ride_activation_propose(p_key uuid,p_domain text,p_target jsonb,p_payload jsonb,p_evidence_ref text,p_valid_until timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.ride_activation_admin(); v_r jsonb; c jsonb; v_before jsonb; n private.ride_activation_proposals;
 v_input jsonb:=jsonb_build_object('domain',p_domain,'target',p_target,'payload',p_payload,'evidence_ref',p_evidence_ref,
   'valid_until',private.ride_activation_ts(p_valid_until));
begin
 v_r:=private.ride_activation_replay(v_uid,p_key,'propose',v_input);
 if v_r is not null then return v_r; end if;
 perform private.ride_activation_lock();
 perform private.ride_activation_sweep();
 c:=private.ride_activation_checked(p_domain,p_target,p_payload,p_evidence_ref,p_valid_until);
 v_before:=private.ride_activation_call('state',p_domain,c);
 if v_before is not distinct from c->'after' then raise exception 'ride_activation_no_change'; end if;
 if exists(select from private.ride_activation_proposals x where x.domain=p_domain and x.target=c->'target' and x.status='pending') then
   raise exception 'ride_activation_pending_exists'; end if;
 insert into private.ride_activation_proposals(domain,target,payload,before,after,evidence_ref,valid_until,proposer,expires_at)
 values(p_domain,c->'target',c->'payload',v_before,c->'after',c->>'evidence_ref',p_valid_until,v_uid,now()+interval '72 hours') returning * into n;
 perform private.audit('ride.activation_proposed','ride_activation_proposals',n.id::text,jsonb_build_object('domain',n.domain,'target',n.target,
   'payload',n.payload,'evidence',n.evidence_ref,'until',n.valid_until));
 return private.ride_activation_remember(v_uid,p_key,'propose',v_input,private.ride_activation_view(n,v_uid));
end $$;
-- A different active finance admin approves (applying the change) or rejects with a note.
create function public.admin_ride_activation_decide(p_key uuid,p_proposal uuid,p_approve boolean,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.ride_activation_admin(); v_r jsonb; r private.ride_activation_proposals; v_after jsonb; v_note text:=nullif(trim(p_note),'');
 v_input jsonb:=jsonb_build_object('proposal',p_proposal,'approve',p_approve,'note',p_note);
begin
 v_r:=private.ride_activation_replay(v_uid,p_key,'decide',v_input);
 if v_r is not null then return v_r; end if;
 if p_proposal is null or p_approve is null or length(v_note)>300 or (not p_approve and v_note is null) then raise exception 'invalid_input'; end if;
 perform private.ride_activation_lock();
 select * into r from private.ride_activation_proposals where id=p_proposal for update;
 if not found then raise exception 'ride_activation_not_found'; end if;
 if r.status<>'pending' then raise exception 'ride_activation_not_pending'; end if;
 if r.expires_at<=now() then raise exception 'ride_activation_expired'; end if;
 if r.proposer=v_uid then raise exception 'ride_activation_own_proposal'; end if;
 if not private.ride_activation_admin_ok(r.proposer) then raise exception 'ride_activation_proposer_inactive'; end if;
 if p_approve then v_after:=private.ride_activation_apply(r.id); end if;
 update private.ride_activation_proposals set status=case when p_approve then 'approved' else 'rejected' end,approver=v_uid,decided_at=now(),
   decision_note=v_note,result=v_after where id=r.id returning * into r;
 perform private.audit(case when p_approve then 'ride.activation_approved' else 'ride.activation_rejected' end,'ride_activation_proposals',r.id::text,
   jsonb_build_object('domain',r.domain,'target',r.target,'before',r.before,'after',v_after,'note',v_note,'proposer',r.proposer));
 return private.ride_activation_remember(v_uid,p_key,'decide',v_input,private.ride_activation_view(r,v_uid));
end $$;
create function public.admin_ride_activation_withdraw(p_key uuid,p_proposal uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.ride_activation_admin(); v_r jsonb; r private.ride_activation_proposals; v_input jsonb:=jsonb_build_object('proposal',p_proposal);
begin
 v_r:=private.ride_activation_replay(v_uid,p_key,'withdraw',v_input);
 if v_r is not null then return v_r; end if;
 if p_proposal is null then raise exception 'invalid_input'; end if;
 perform private.ride_activation_lock();
 select * into r from private.ride_activation_proposals where id=p_proposal for update;
 if not found then raise exception 'ride_activation_not_found'; end if;
 if r.proposer<>v_uid then raise exception 'not_allowed'; end if;
 if r.status<>'pending' then raise exception 'ride_activation_not_pending'; end if;
 update private.ride_activation_proposals set status='withdrawn',decided_at=now() where id=r.id returning * into r;
 perform private.audit('ride.activation_withdrawn','ride_activation_proposals',r.id::text,jsonb_build_object('domain',r.domain,'target',r.target));
 return private.ride_activation_remember(v_uid,p_key,'withdraw',v_input,private.ride_activation_view(r,v_uid));
end $$;
-- Stopping never waits: one finance admin turns the target off at once, with a reason.
create function public.admin_ride_activation_disable(p_key uuid,p_domain text,p_target jsonb,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.ride_activation_admin(); v_r jsonb; o jsonb; s private.ride_activation_stops; v_reason text:=trim(p_reason);
 v_input jsonb:=jsonb_build_object('domain',p_domain,'target',p_target,'reason',p_reason);
begin
 v_r:=private.ride_activation_replay(v_uid,p_key,'disable',v_input);
 if v_r is not null then return v_r; end if;
 if not private.ride_activation_text(v_reason,300) or p_target is null or jsonb_typeof(p_target)<>'object' or octet_length(p_target::text)>500 then
   raise exception 'invalid_input'; end if;
 perform private.ride_activation_lock();
 o:=private.ride_activation_call('disable',p_domain,jsonb_build_object('target',p_target,'reason',v_reason));
 insert into private.ride_activation_stops(domain,target,before,after,reason,actor)
 values(p_domain,o->'target',o->'before',o->'after',v_reason,v_uid) returning * into s;
 perform private.audit('ride.activation_disabled','ride_activation_stops',s.id::text,jsonb_build_object('domain',p_domain,'target',s.target,
   'before',s.before,'after',s.after,'reason',v_reason,'changed',s.before is distinct from s.after));
 return private.ride_activation_remember(v_uid,p_key,'disable',v_input,
   private.ride_activation_stop_view(s)||jsonb_build_object('changed',s.before is distinct from s.after));
end $$;

-- ── Grants ──
revoke all on function private.ride_activation_real_ref(text),private.guard_ride_activation_proposal(),private.guard_ride_activation_stop(),
 private.ride_activation_admin(),private.ride_activation_text(text,int),private.ride_activation_ts(timestamptz),
 private.ride_activation_evidence(text[],timestamptz),private.ride_activation_lock(),private.ride_activation_replay(uuid,uuid,text,jsonb),
 private.ride_activation_remember(uuid,uuid,text,jsonb,jsonb),private.ride_activation_readiness(),private.ride_activation_call(text,text,jsonb),
 private.ride_activation_checked(text,jsonb,jsonb,text,timestamptz),private.ride_activation_apply(uuid),private.ride_activation_sweep(),
 private.ride_activation_view(private.ride_activation_proposals,uuid),private.ride_activation_stop_view(private.ride_activation_stops),
 private.ride_activation_area_state(text),private.ride_activation_modality_state(text,text),private.ride_activation_network_state(),
 private.ride_activation_fold(text),private.ride_activation_admin_ok(uuid),private.ride_activation_cut(jsonb),
 private.ride_activation_network_current(),private.ride_activation_release_covers(text,text,timestamptz,boolean),
 private.ride_scope_covers(text,text,timestamptz,boolean,boolean),private.ride_scope_covers_before_activation(text,text,timestamptz,boolean,boolean),
 private.require_ride_feature(text),private.require_ride_feature_before_activation(text),
 private.ride_method(public.ride_legs,text),private.ride_method_before_activation(public.ride_legs,text),
 private.ride_live_psp_permitted(public.ride_legs),private.ride_live_psp_permitted_before_activation(public.ride_legs)
 from public,anon,authenticated,service_role;
do $$ declare d text; o text; begin
 foreach d in array array['area','modality','network'] loop
   foreach o in array array['check','state','apply','disable','live'] loop
     execute format('revoke all on function private.%I(jsonb) from public,anon,authenticated,service_role','ride_activation_'||o||'_'||d);
   end loop;
 end loop;
end $$;
do $$ declare f regprocedure; begin
 foreach f in array array['public.admin_ride_activation_overview()','public.admin_ride_activation_propose(uuid,text,jsonb,jsonb,text,timestamptz)',
   'public.admin_ride_activation_decide(uuid,uuid,boolean,text)','public.admin_ride_activation_withdraw(uuid,uuid)',
   'public.admin_ride_activation_disable(uuid,text,jsonb,text)']::regprocedure[] loop
   execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
   execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
