-- PAR-508: an explicitly approved fleet may receive its contracted fare/wait share.
-- No rate, commission, cession, live gate or real PSP binding is seeded here.
-- PAR-404 tips remain payable to the driver. Existing commitments retain their old
-- driver destination; a new approval never rewrites a debt or a provider intent.

create table private.ride_fleet_receiving_authorizations (
 id uuid primary key default gen_random_uuid(), seq bigint generated always as identity unique,
 environment text not null references private.ride_network(environment),
 account_id uuid not null references private.ride_accounts(id) on delete cascade, wallet_id uuid not null,
 contract_ref text not null check(length(trim(contract_ref)) between 1 and 160),
 ownership_ref text not null check(length(trim(ownership_ref)) between 1 and 160),
 psp_ref text not null check(length(trim(psp_ref)) between 1 and 160),
 fiscal_ref text not null check(length(trim(fiscal_ref)) between 1 and 160),
 evidence_ref text not null check(length(trim(evidence_ref)) between 1 and 160),
 valid_until timestamptz not null check(isfinite(valid_until)),
 proposal_id uuid unique references private.ride_activation_proposals(id),
 created_at timestamptz not null default clock_timestamp(),
 revoked_at timestamptz, revoke_reason text,
 check(environment<>'live' or proposal_id is not null),
 check((revoked_at is null)=(revoke_reason is null)),
 check(revoke_reason is null or length(trim(revoke_reason)) between 1 and 300)
);
create index ride_fleet_receiving_account on private.ride_fleet_receiving_authorizations(account_id,environment,seq desc);
create index ride_fleet_receiving_wallet on private.ride_fleet_receiving_authorizations(environment,wallet_id);
alter table private.ride_fleet_receiving_authorizations enable row level security;
revoke all on private.ride_fleet_receiving_authorizations from public,anon,authenticated,service_role;

-- Terms are versioned. Revocation/shortening is allowed; identity and evidence never change.
create function private.guard_ride_fleet_receiving_authorization() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then
   -- An unused fleet may be removed by the existing account-erasure flow. A used
   -- authorization remains protected by the immutable commitment/intent FKs.
   if exists(select from private.ride_accounts where id=old.account_id) then raise exception 'ride_operation_conflict'; end if;
   return old;
 end if;
 if (new.id,new.seq,new.environment,new.account_id,new.wallet_id,new.contract_ref,new.ownership_ref,
   new.psp_ref,new.fiscal_ref,new.evidence_ref,new.proposal_id,new.created_at)
   is distinct from (old.id,old.seq,old.environment,old.account_id,old.wallet_id,old.contract_ref,old.ownership_ref,
   old.psp_ref,old.fiscal_ref,old.evidence_ref,old.proposal_id,old.created_at)
   or new.valid_until>old.valid_until or (old.revoked_at is not null and
     (new.revoked_at,new.revoke_reason) is distinct from (old.revoked_at,old.revoke_reason))
 then raise exception 'ride_operation_conflict'; end if;
 return new;
end $$;
create trigger ride_fleet_receiving_authorization_guard before update or delete on private.ride_fleet_receiving_authorizations
 for each row execute function private.guard_ride_fleet_receiving_authorization();

insert into private.ride_activation_domains(domain,label,position) values ('fleet_receiving','Recebimento da frota',90);
create function private.ride_fleet_receiving_target(p jsonb,p_extra text[]) returns uuid
language plpgsql immutable set search_path='' as $$
begin
 if p is null or jsonb_typeof(p)<>'object' or jsonb_typeof(p->'account_id') is distinct from 'string'
   or p->>'account_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or exists(select from jsonb_object_keys(p) k where k<>'account_id' and k<>all(p_extra)) then raise exception 'invalid_input'; end if;
 return (p->>'account_id')::uuid;
end $$;
create function private.ride_fleet_receiving_view(a private.ride_fleet_receiving_authorizations) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('account_id',a.account_id,'wallet_id',a.wallet_id,'contract_ref',a.contract_ref,
   'ownership_ref',a.ownership_ref,'psp_ref',a.psp_ref,'fiscal_ref',a.fiscal_ref,'evidence_ref',a.evidence_ref,
   'valid_until',private.ride_activation_ts(a.valid_until),'revoked_at',private.ride_activation_ts(a.revoked_at))
$$;
create function private.ride_activation_state_fleet_receiving(p jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
 select private.ride_fleet_receiving_view(a) from private.ride_fleet_receiving_authorizations a
 where a.environment='live' and a.account_id=private.ride_fleet_receiving_target(p->'target','{}') order by a.seq desc limit 1
$$;
create function private.ride_activation_check_fleet_receiving(p jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_account uuid:=private.ride_fleet_receiving_target(p->'target','{}'); x jsonb:=p->'payload'; a private.ride_accounts;
 v_wallet uuid; v_until timestamptz:=(p->>'valid_until')::timestamptz; v_payload jsonb;
begin
 if exists(select from jsonb_object_keys(x) k where k not in ('wallet_id','contract_ref','ownership_ref','psp_ref','fiscal_ref'))
   or exists(select from unnest(array['wallet_id','contract_ref','ownership_ref','psp_ref','fiscal_ref']) k where jsonb_typeof(x->k) is distinct from 'string')
   or x->>'wallet_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid_input'; end if;
 v_wallet:=(x->>'wallet_id')::uuid;
 select * into a from private.ride_accounts where id=v_account and kind='fleet' and environment='live';
 if not found or not private.ride_account_verified(a) then raise exception 'ride_fleet_receiving_required'; end if;
 -- A beneficiary cannot approve its own receiving arrangement, even if it is also an administrator.
 if exists(select from private.ride_account_members m where m.account_id=a.id and m.member_id=auth.uid() and m.status='active')
   then raise exception 'not_allowed'; end if;
 perform private.ride_activation_evidence(array[trim(x->>'contract_ref'),trim(x->>'ownership_ref'),trim(x->>'psp_ref'),trim(x->>'fiscal_ref')],v_until);
 if exists(select from private.ride_live_psp_corridors c where c.platform_wallet=v_wallet)
   or exists(select from private.ride_live_psp_wallets w where w.wallet_id=v_wallet)
   or exists(select from private.ride_withdrawal_terms w where w.environment='live' and w.wallet=v_wallet)
   or exists(select from private.ride_fleet_receiving_authorizations r where r.environment='live' and r.wallet_id=v_wallet and r.account_id<>a.id)
   then raise exception 'ride_activation_wallet_conflict'; end if;
 v_payload:=jsonb_build_object('wallet_id',v_wallet,'contract_ref',trim(x->>'contract_ref'),'ownership_ref',trim(x->>'ownership_ref'),
   'psp_ref',trim(x->>'psp_ref'),'fiscal_ref',trim(x->>'fiscal_ref'));
 return jsonb_build_object('target',jsonb_build_object('account_id',a.id),'payload',v_payload,
   'after',v_payload||jsonb_build_object('account_id',a.id,'evidence_ref',p->>'evidence_ref','valid_until',p->>'valid_until','revoked_at',null));
end $$;
create function private.ride_activation_apply_fleet_receiving(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_account uuid:=private.ride_fleet_receiving_target(p->'target','{}'); x jsonb:=p->'payload'; v_proposal uuid;
 n private.ride_fleet_receiving_authorizations;
begin
 -- The existing four-eyes dispatcher holds ride_activation, validates all evidence again,
 -- and refuses stale state. Keep the exact proposal as the authorization's provenance.
 select id into v_proposal from private.ride_activation_proposals where domain='fleet_receiving' and target=p->'target'
   and payload=x and status='pending' and proposer<>auth.uid();
 if v_proposal is null then raise exception 'not_allowed'; end if;
 if exists(select from private.ride_account_members m join private.ride_activation_proposals q on q.id=v_proposal
   where m.account_id=v_account and m.status='active' and m.member_id in (q.proposer,auth.uid())) then raise exception 'not_allowed'; end if;
 insert into private.ride_fleet_receiving_authorizations(environment,account_id,wallet_id,contract_ref,ownership_ref,psp_ref,fiscal_ref,
   evidence_ref,valid_until,proposal_id)
 values('live',v_account,(x->>'wallet_id')::uuid,x->>'contract_ref',x->>'ownership_ref',x->>'psp_ref',x->>'fiscal_ref',
   p->>'evidence_ref',(p->>'valid_until')::timestamptz,v_proposal) returning * into n;
 return private.ride_fleet_receiving_view(n);
end $$;
create function private.ride_activation_disable_fleet_receiving(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t jsonb:=p->'target'; v_account uuid:=private.ride_fleet_receiving_target(t,array['authorization_id','until']);
 a private.ride_fleet_receiving_authorizations; v_cut timestamptz:=private.ride_activation_cut(t); v_before jsonb;
begin
 if jsonb_typeof(t->'authorization_id') is distinct from 'string'
   or t->>'authorization_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid_input'; end if;
 select * into a from private.ride_fleet_receiving_authorizations where id=(t->>'authorization_id')::uuid
   and account_id=v_account and environment='live' for update;
 if not found then raise exception 'not_allowed'; end if;
 v_before:=private.ride_fleet_receiving_view(a);
 -- Stop the same destination/contract, including its renewals. No old version can bypass a stop.
 update private.ride_fleet_receiving_authorizations set valid_until=least(valid_until,v_cut),
   revoked_at=case when t ? 'until' then revoked_at else coalesce(revoked_at,now()) end,
   revoke_reason=case when t ? 'until' then revoke_reason else coalesce(revoke_reason,p->>'reason') end
 where environment='live' and account_id=a.account_id and wallet_id=a.wallet_id and contract_ref=a.contract_ref
   and (valid_until>v_cut or (not (t ? 'until') and revoked_at is null));
 select * into a from private.ride_fleet_receiving_authorizations where id=a.id;
 return jsonb_build_object('target',t,'before',v_before,'after',private.ride_fleet_receiving_view(a));
end $$;
create function private.ride_activation_live_fleet_receiving(p jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('accounts',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,
   'verified',private.ride_account_verified(a)) order by a.name,a.id) from private.ride_accounts a where a.kind='fleet' and a.environment='live'),'[]'),
   'authorizations',coalesce((select jsonb_agg(private.ride_fleet_receiving_view(a)||jsonb_build_object('id',a.id,'version',a.seq,
     'account_name',r.name,'active',a.revoked_at is null and a.valid_until>now() and private.ride_account_verified(r)) order by a.seq desc)
   from private.ride_fleet_receiving_authorizations a join private.ride_accounts r on r.id=a.account_id where a.environment='live'),'[]'))
$$;

-- The reviewed driver/vehicle commitment fixes the recipient. The wallet of an independent
-- driver continues to be bound by its existing PSP onboarding at payment preparation.
create table private.ride_leg_receiving (
 leg_id uuid primary key references public.ride_legs(id), environment text not null,
 driver_id uuid not null references private.ride_subjects(id), beneficiary text not null check(beneficiary in ('driver','fleet')),
 account_id uuid references private.ride_accounts(id), assignment_id uuid references private.ride_fleet_assignments(id),
 authorization_id uuid references private.ride_fleet_receiving_authorizations(id), wallet_id uuid,
 legacy boolean not null default false, frozen_at timestamptz not null default clock_timestamp(),
 check((beneficiary='fleet')=(account_id is not null)),check((beneficiary='fleet')=(authorization_id is not null)),
 check((beneficiary='fleet')=(wallet_id is not null)),check(beneficiary<>'fleet' or assignment_id is not null)
);
alter table private.ride_leg_receiving enable row level security;
revoke all on private.ride_leg_receiving from public,anon,authenticated,service_role;
-- O17/DD117 previously sent everything to the driver. Preserve every commitment already made.
insert into private.ride_leg_receiving(leg_id,environment,driver_id,beneficiary,legacy)
 select l.id,l.environment,l.driver_id,'driver',true from public.ride_legs l where l.driver_id is not null;
-- A payer may have opened an obligation before a driver was assigned. Preserve
-- that old driver destination too; only plans opened after this migration can
-- inherit a new fleet receiving arrangement.
alter table private.ride_order_plans add column receiving_legacy boolean not null default false;
update private.ride_order_plans set receiving_legacy=true;

create function private.ride_fleet_receiving_available(p_account uuid,p_env text,p_until timestamptz) returns uuid
language sql stable security definer set search_path='' as $$
 select r.id from private.ride_fleet_receiving_authorizations r join private.ride_accounts a on a.id=r.account_id
 where r.account_id=p_account and r.environment=p_env and a.environment=p_env and a.kind='fleet'
   and r.seq=(select max(v.seq) from private.ride_fleet_receiving_authorizations v where v.account_id=p_account and v.environment=p_env)
   and private.ride_account_verified(a) and r.revoked_at is null and r.valid_until>=greatest(now(),p_until)
   and not exists(select from private.ride_live_psp_corridors c where p_env='live' and c.platform_wallet=r.wallet_id)
   and not exists(select from private.ride_live_psp_wallets w where p_env='live' and w.wallet_id=r.wallet_id)
   and not exists(select from private.ride_order_test_wallets w where p_env='simulation' and (w.wallet_id=r.wallet_id or w.platform_wallet=r.wallet_id))
 order by r.seq desc limit 1
$$;
alter function private.ride_fleet_assignment(uuid,public.ride_legs) rename to ride_fleet_assignment_before_receiving;
create function private.ride_fleet_assignment(p_driver uuid,l public.ride_legs) returns uuid
language sql stable security definer set search_path='' as $$
 select s.id from private.ride_fleet_assignments s where s.id=private.ride_fleet_assignment_before_receiving(p_driver,l)
   and (s.beneficiary='driver' or exists(select from private.ride_order_plans p where p.leg_id=l.id and p.receiving_legacy)
     or (private.ride_fleet_receiving_available(s.account_id,l.environment,
     greatest(now(),upper(l.slot),upper(l.driver_slot))) is not null
     and not exists(select from private.ride_payment_orders o where o.leg_id=l.id and o.method='cash')))
$$;
create function private.freeze_ride_leg_receiving() returns trigger
language plpgsql security definer set search_path='' as $$
declare x private.ride_leg_vehicles; s private.ride_fleet_assignments; a private.ride_fleet_receiving_authorizations;
begin
 if exists(select from private.ride_leg_receiving where leg_id=new.id) then
   if exists(select from private.ride_financial_accounts where leg_id=new.id)
     or exists(select from private.ride_order_psp p join private.ride_payment_orders o on o.id=p.order_id where o.leg_id=new.id)
     or exists(select from private.ride_live_charges where leg_id=new.id) then raise exception 'ride_operation_conflict'; end if;
   delete from private.ride_leg_receiving where leg_id=new.id;
 end if;
 if new.driver_id is null then return null; end if;
 select * into x from private.ride_leg_vehicles where leg_id=new.id;
 if exists(select from private.ride_order_plans p where p.leg_id=new.id and p.receiving_legacy) then
   insert into private.ride_leg_receiving(leg_id,environment,driver_id,beneficiary,assignment_id,legacy)
   values(new.id,new.environment,new.driver_id,'driver',x.assignment_id,true);
   return null;
 end if;
 if found then
   select * into strict s from private.ride_fleet_assignments where id=x.assignment_id;
   if s.beneficiary='fleet' then
     select * into a from private.ride_fleet_receiving_authorizations where id=private.ride_fleet_receiving_available(s.account_id,new.environment,
       greatest(now(),upper(new.slot),upper(new.driver_slot))) for share;
     if not found or a.revoked_at is not null or a.valid_until<greatest(now(),upper(new.slot),upper(new.driver_slot))
       then raise exception 'ride_fleet_receiving_required'; end if;
     insert into private.ride_leg_receiving(leg_id,environment,driver_id,beneficiary,account_id,assignment_id,authorization_id,wallet_id)
     values(new.id,new.environment,new.driver_id,'fleet',s.account_id,s.id,a.id,a.wallet_id);
     return null;
   end if;
 end if;
 insert into private.ride_leg_receiving(leg_id,environment,driver_id,beneficiary,assignment_id)
 values(new.id,new.environment,new.driver_id,'driver',x.assignment_id);
 return null;
end $$;

-- Runs after freeze_ride_vehicle, which records the reviewed cession.
create trigger snapshot_ride_receiving after update of driver_id on public.ride_legs for each row
 when(new.driver_id is distinct from old.driver_id) execute function private.freeze_ride_leg_receiving();

-- A renewal may authorize the SAME frozen wallet and contract again. A different wallet
-- or contract is only for new commitments; no current lookup replaces the frozen recipient.
create function private.ride_fleet_receiving_permission(r private.ride_leg_receiving) returns uuid
language sql stable security definer set search_path='' as $$
 select n.id from private.ride_fleet_receiving_authorizations n
 join private.ride_fleet_receiving_authorizations original on original.id=r.authorization_id
 join private.ride_accounts a on a.id=r.account_id
 where n.account_id=r.account_id and n.environment=r.environment and n.wallet_id=r.wallet_id
   and n.contract_ref=original.contract_ref and n.revoked_at is null and n.valid_until>now()
   and private.ride_account_verified(a)
   and not exists(select from private.ride_live_psp_corridors c where r.environment='live' and c.platform_wallet=r.wallet_id)
   and not exists(select from private.ride_live_psp_wallets w where r.environment='live' and w.wallet_id=r.wallet_id)
   and not exists(select from private.ride_order_test_wallets w where r.environment='simulation' and (w.wallet_id=r.wallet_id or w.platform_wallet=r.wallet_id))
 order by n.seq desc limit 1
$$;

-- Each provider intent records the recipient inherited from the commitment. Existing rows
-- remain driver rows, even when a cession had declared a future fleet arrangement.
alter table private.ride_order_psp add column beneficiary text not null default 'driver' check(beneficiary in ('driver','fleet')),
 add column fleet_account_id uuid references private.ride_accounts(id),
 add column fleet_authorization_id uuid references private.ride_fleet_receiving_authorizations(id),
 add column send_authorization_id uuid references private.ride_fleet_receiving_authorizations(id);
alter table private.ride_live_charges add column beneficiary text not null default 'driver' check(beneficiary in ('driver','fleet')),
 add column fleet_account_id uuid references private.ride_accounts(id),
 add column fleet_authorization_id uuid references private.ride_fleet_receiving_authorizations(id),
 add column send_authorization_id uuid references private.ride_fleet_receiving_authorizations(id);

alter function private.ride_order_binding(public.ride_legs,private.ride_payment_orders) rename to ride_order_binding_driver;
create function private.ride_order_binding(l public.ride_legs,o private.ride_payment_orders)
returns table(customer text,wallet uuid) language sql stable set search_path='' as $$
 select b.customer,b.wallet from private.ride_order_binding_driver(l,o) b
 where o.component='tip' or not exists(select from private.ride_leg_receiving r where r.leg_id=l.id and r.beneficiary='fleet')
 union all
 select c.customer_ref,r.wallet_id from private.ride_leg_receiving r,private.ride_sandbox_customers c,private.ride_sandbox_psp g
 where r.leg_id=l.id and r.environment='simulation' and l.environment='simulation' and r.beneficiary='fleet'
   and o.component<>'tip' and g.enabled and c.payer_id=o.payer and private.ride_fleet_receiving_permission(r) is not null
 union all
 select c.customer_ref,r.wallet_id from private.ride_leg_receiving r,private.ride_live_psp_customers c,private.ride_live_psp_corridors g
 where r.leg_id=l.id and r.environment='live' and l.environment='live' and r.beneficiary='fleet' and o.component<>'tip'
   and c.payer_id=o.payer and g.origin=l.origin and g.destination=l.destination and g.platform_wallet<>r.wallet_id
   and least(c.valid_until,g.valid_until)>now() and private.ride_fleet_receiving_permission(r) is not null
$$;
create function private.freeze_ride_order_receiving() returns trigger language plpgsql security definer set search_path='' as $$
declare o private.ride_payment_orders; r private.ride_leg_receiving;
begin
 if tg_op='UPDATE' then
   if (new.order_id,new.environment,new.contract_id,new.customer_ref,new.wallet,new.amount_cents,new.split_cents,new.method,
       new.beneficiary,new.fleet_account_id,new.fleet_authorization_id)
     is distinct from (old.order_id,old.environment,old.contract_id,old.customer_ref,old.wallet,old.amount_cents,old.split_cents,old.method,
       old.beneficiary,old.fleet_account_id,old.fleet_authorization_id) then raise exception 'ride_operation_conflict'; end if;
   return new;
 end if;
 select * into strict o from private.ride_payment_orders where id=new.order_id;
 select * into r from private.ride_leg_receiving where leg_id=o.leg_id;
 if r.beneficiary='fleet' and o.component<>'tip' then
   if r.wallet_id is distinct from new.wallet or private.ride_fleet_receiving_permission(r) is null then raise exception 'ride_fleet_receiving_required'; end if;
   new.beneficiary:='fleet';new.fleet_account_id:=r.account_id;new.fleet_authorization_id:=r.authorization_id;
 end if;
 return new;
end $$;
-- After allocate_funded_split: the amount, like the destination, freezes only after its existing allocation.
create trigger freeze_ride_order_receiving before insert or update on private.ride_order_psp
 for each row execute function private.freeze_ride_order_receiving();

create or replace function public.ride_claim_order_send(p_order uuid,p_environment text) returns boolean
language plpgsql security definer set search_path='' as $$
declare s private.ride_order_psp; o private.ride_payment_orders; l public.ride_legs; r private.ride_leg_receiving; permission uuid;
begin
 perform private.ride_activation_lock();
 select * into o from private.ride_payment_orders where id=p_order for update;
 select * into s from private.ride_order_psp where order_id=o.id and environment=p_environment and environment=private.ride_env() for update;
 if not found or s.sent or s.payment_id is not null then return false; end if;
 select * into l from public.ride_legs where id=o.leg_id;
 if private.ride_method(l,o.method) is distinct from s.contract_id or not private.ride_active_user(o.payer) or not private.ride_active_user(l.driver_id)
   then return false; end if;
 if s.beneficiary='fleet' then
   select * into r from private.ride_leg_receiving where leg_id=l.id and beneficiary='fleet'
     and account_id=s.fleet_account_id and authorization_id=s.fleet_authorization_id and wallet_id=s.wallet;
   if not found then return false; end if;
   permission:=private.ride_fleet_receiving_permission(r);
   if permission is null or not exists(select from private.ride_order_binding(l,o) b where (b.customer,b.wallet)=(s.customer_ref,s.wallet)) then return false; end if;
 elsif not exists(select from private.ride_order_binding_driver(l,o) b where (b.customer,b.wallet)=(s.customer_ref,s.wallet)) then return false;
 end if;
 update private.ride_order_psp set sent=true,send_authorization_id=permission where order_id=o.id;
 return true;
end $$;

create function private.guard_ride_leg_receiving() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' or exists(select from public.ride_legs l where l.id=old.leg_id and l.driver_id is not distinct from old.driver_id)
   or exists(select from private.ride_financial_accounts where leg_id=old.leg_id) then raise exception 'ride_operation_conflict'; end if;
 return old;
end $$;
create trigger ride_leg_receiving_guard before update or delete on private.ride_leg_receiving
 for each row execute function private.guard_ride_leg_receiving();
create function private.guard_ride_fleet_cash_order() returns trigger language plpgsql set search_path='' as $$
begin
 -- A split authorization is not an authorization for a driver to collect cash for the fleet.
 if new.method='cash' and exists(select from private.ride_leg_receiving r where r.leg_id=new.leg_id and r.beneficiary='fleet')
   then raise exception 'ride_fleet_receiving_required'; end if;
 return new;
end $$;
create trigger ride_fleet_cash_order_guard before insert or update of method on private.ride_payment_orders
 for each row execute function private.guard_ride_fleet_cash_order();

-- Legacy O16 Pix uses the same frozen recipient; its existing account/source lock
-- remains exclusive with O17 orders. Both paths use the exact Asaas wallet already
-- checked by their existing Edge contracts, including refunds and provider replays.
create function private.ride_live_receiving_binding(l public.ride_legs)
returns table(customer text,wallet uuid,contract_ref text) language sql stable set search_path='' as $$
 select cu.customer_ref,w.wallet_id,g.contract_ref
 from private.ride_live_psp_customers cu,private.ride_live_psp_wallets w,private.ride_live_psp_corridors g
 where cu.payer_id=l.payer_id and w.driver_id=l.driver_id and g.origin=l.origin and g.destination=l.destination
   and least(cu.valid_until,w.valid_until,g.valid_until)>now() and w.wallet_id<>g.platform_wallet
   and not exists(select from private.ride_leg_receiving r where r.leg_id=l.id and r.beneficiary='fleet')
 union all
 select cu.customer_ref,r.wallet_id,g.contract_ref
 from private.ride_live_psp_customers cu,private.ride_leg_receiving r,private.ride_live_psp_corridors g
 where cu.payer_id=l.payer_id and r.leg_id=l.id and r.environment='live' and r.beneficiary='fleet'
   and g.origin=l.origin and g.destination=l.destination and r.wallet_id<>g.platform_wallet
   and least(cu.valid_until,g.valid_until)>now() and private.ride_fleet_receiving_permission(r) is not null
$$;
create or replace function private.ride_live_psp_permitted(l public.ride_legs) returns boolean
language sql stable security definer set search_path='' as $$
 select private.ride_env()='live' and l.environment='live' and l.status='completed'
   and private.ride_active_user(l.payer_id) and private.ride_active_user(l.driver_id)
   and private.ride_activation_network_current()
   and exists(select from private.ride_live_finance_release where enabled and until_at>now())
   and exists(select from private.ride_network where environment='live' and module_enabled and monetization_enabled)
   and private.ride_area_allowed('live',l.origin,'monetize') and private.ride_area_allowed('live',l.destination,'monetize')
   and exists(select from private.ride_live_receiving_binding(l))
$$;
create function private.freeze_ride_live_receiving() returns trigger language plpgsql security definer set search_path='' as $$
declare r private.ride_leg_receiving;
begin
 if tg_op='UPDATE' then
   if (new.leg_id,new.operation_id,new.payer_id,new.customer_ref,new.wallet,new.contract_ref,new.amount_cents,new.driver_cents,new.extras_cents,
       new.beneficiary,new.fleet_account_id,new.fleet_authorization_id)
     is distinct from (old.leg_id,old.operation_id,old.payer_id,old.customer_ref,old.wallet,old.contract_ref,old.amount_cents,old.driver_cents,old.extras_cents,
       old.beneficiary,old.fleet_account_id,old.fleet_authorization_id) then raise exception 'ride_operation_conflict'; end if;
   return new;
 end if;
 select * into r from private.ride_leg_receiving where leg_id=new.leg_id;
 if r.beneficiary='fleet' then
   if r.wallet_id is distinct from new.wallet or private.ride_fleet_receiving_permission(r) is null then raise exception 'ride_fleet_receiving_required'; end if;
   new.beneficiary:='fleet';new.fleet_account_id:=r.account_id;new.fleet_authorization_id:=r.authorization_id;
 end if;
 return new;
end $$;
create trigger freeze_ride_live_receiving before insert or update on private.ride_live_charges
 for each row execute function private.freeze_ride_live_receiving();
create or replace function public.ride_live_prepare_charge(p_leg uuid,p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c private.ride_live_charges; l public.ride_legs; a jsonb; binding record;
begin
 select * into l from public.ride_legs where id=p_leg and payer_id=p_user and environment='live' and status='completed' for update;
 if not found or private.ride_env()<>'live' or not private.ride_active_user(p_user) then raise exception 'not_allowed'; end if;
 select * into c from private.ride_live_charges where leg_id=p_leg;
 if not found then
   if not private.ride_live_psp_permitted(l) then raise exception 'ride_feature_disabled'; end if;
   a:=public.claim_ride_live_account(p_leg);
   select * into strict binding from private.ride_live_receiving_binding(l);
   insert into private.ride_live_charges(leg_id,payer_id,customer_ref,wallet,contract_ref,amount_cents,driver_cents,extras_cents)
   values(l.id,l.payer_id,binding.customer,binding.wallet,binding.contract_ref,(a->>'fare_cents')::int,
     (a->>'driver_cents')::int,(a->>'extras_cents')::int) returning * into c;
 end if;
 return jsonb_build_object('leg_id',l.id,'customer',c.customer_ref,'wallet',c.wallet,'driver_cents',c.driver_cents,'extras_cents',c.extras_cents,
   'amount_cents',c.amount_cents,'payment_id',c.external_id,'create',not c.send_claimed and c.external_id is null);
end $$;
create or replace function public.ride_live_claim_send(p_leg uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare c private.ride_live_charges; l public.ride_legs; r private.ride_leg_receiving; permission uuid;
begin
 perform private.ride_activation_lock();
 select * into l from public.ride_legs where id=p_leg for update;
 select * into c from private.ride_live_charges where leg_id=p_leg for update;
 if not found or c.send_claimed or c.external_id is not null or not private.ride_live_psp_permitted(l)
   or not exists(select from private.ride_live_receiving_binding(l) b where (b.customer,b.wallet,b.contract_ref)=(c.customer_ref,c.wallet,c.contract_ref))
   then return false; end if;
 if c.beneficiary='fleet' then
   select * into r from private.ride_leg_receiving where leg_id=l.id and beneficiary='fleet' and account_id=c.fleet_account_id
     and authorization_id=c.fleet_authorization_id and wallet_id=c.wallet;
   if not found then return false; end if;
   permission:=private.ride_fleet_receiving_permission(r);
   if permission is null then return false; end if;
 end if;
 perform public.claim_ride_live_account(p_leg);
 update private.ride_live_charges set send_claimed=true,send_authorization_id=permission,updated_at=now() where leg_id=p_leg;
 return true;
end $$;

-- The older simulation-only charge has no split at all. Fleet rehearsals must use
-- the split-capable order path, so it cannot silently claim a driver-only book.
alter function public.ride_sandbox_prepare_charge(uuid,uuid) set schema private;
alter function private.ride_sandbox_prepare_charge(uuid,uuid) rename to ride_sandbox_prepare_before_receiving;
create function public.ride_sandbox_prepare_charge(p_leg uuid,p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from private.ride_leg_receiving r where r.leg_id=p_leg and r.beneficiary='fleet') then raise exception 'ride_fleet_receiving_required'; end if;
 return private.ride_sandbox_prepare_before_receiving(p_leg,p_user);
end $$;
create or replace function public.ride_sandbox_payment_view(p_leg uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select private.ride_sandbox_payment_view(p_leg)
 where not exists(select from private.ride_order_plans where leg_id=p_leg)
   and not exists(select from private.ride_leg_receiving where leg_id=p_leg and beneficiary='fleet')
$$;

-- Receipts/finance keep their existing role checks. The historical driver_* names
-- remain accounting compatibility fields, but the interface names the fare payee.
alter function private.ride_settlement_snapshot(uuid) rename to ride_settlement_before_receiving;
create function private.ride_settlement_snapshot(p_leg uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select private.ride_settlement_before_receiving(p_leg)||jsonb_build_object('beneficiary',
   coalesce((select beneficiary from private.ride_leg_receiving where leg_id=p_leg),'driver'))
$$;
alter function public.ride_order_receipt(uuid) set schema private;
alter function private.ride_order_receipt(uuid) rename to ride_order_receipt_before_receiving;
create function public.ride_order_receipt(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb:=private.ride_order_receipt_before_receiving(p_order); recipient text;
begin
 if result is null then return null; end if;
 select case when o.component='tip' then 'driver' else coalesce(s.beneficiary,r.beneficiary,'driver') end into recipient
 from private.ride_payment_orders o left join private.ride_order_psp s on s.order_id=o.id
 left join private.ride_leg_receiving r on r.leg_id=o.leg_id where o.id=p_order;
 return result||jsonb_build_object('beneficiary',recipient);
end $$;

-- A fleet's share is not personal driver income or a driver withdrawal balance.
-- Events already carry the order operation; tips and their exact reversals stay with
-- the driver. No duplicate payout is posted to establish this reporting distinction.
create function private.ride_event_is_driver(e private.ride_financial_events) returns boolean
language sql stable set search_path='' as $$
 select not exists(select from private.ride_leg_receiving r where r.leg_id=e.leg_id and r.beneficiary='fleet')
   or e.kind='tip_earned' or exists(select from private.ride_order_events v join private.ride_payment_orders o on o.id=v.order_id
     where v.operation_id=e.operation_id and o.leg_id=e.leg_id and o.component='tip')
$$;
alter function private.ride_driver_event_amounts(private.ride_financial_events) rename to ride_driver_event_amounts_before_receiving;
create function private.ride_driver_event_amounts(e private.ride_financial_events)
returns table(income bigint,paid bigint,extras bigint) language sql stable set search_path='' as $$
 select case when private.ride_event_is_driver(e) then m.income else 0 end,
   case when private.ride_event_is_driver(e) then m.paid else 0 end,
   case when private.ride_event_is_driver(e) then m.extras else 0 end
 from private.ride_driver_event_amounts_before_receiving(e) m
$$;
create or replace view private.ride_driver_book_entries with (security_invoker=true) as
select a.driver_id,a.environment,e.leg_id,e.operation_id,e.recorded_at at_time,e.kind,
  case when private.ride_event_is_driver(e) then e.amount_cents else 0 end::bigint gross,
  movement.income,movement.paid,case when private.ride_event_is_driver(e) then e.fee_delta else 0 end::bigint fee,movement.extras,0::bigint reward
from private.ride_financial_events e join private.ride_financial_accounts a using(leg_id)
cross join lateral private.ride_driver_event_amounts(e) movement
union all
select l.driver_id,l.environment,c.leg_id,c.leg_id,c.opened_at,'cancel_pending',null,0,0,0,0,0
from private.ride_interruption_costs c join public.ride_legs l on l.id=c.leg_id
union all
select l.driver_id,l.environment,c.leg_id,c.operation_id,c.reviewed_at,'cancel_cost',c.cost_cents,c.cost_cents,0,0,0,0
from private.ride_interruption_costs c join public.ride_legs l on l.id=c.leg_id where c.reviewed_at is not null
union all
select l.driver_id,l.environment,d.leg_id,d.operation_id,d.recorded_at,'cancel_payout',d.amount_cents,0,d.amount_cents,0,0,0
from private.ride_cost_disbursements d join public.ride_legs l on l.id=d.leg_id
union all
select a.driver_id,a.environment,r.leg_id,r.operation_id,r.recorded_at,r.kind,r.cents,0,
  case r.kind when 'reward_payout' then r.cents when 'reward_payout_reversal' then -r.cents else 0 end,0,0,
  case r.kind when 'reward' then r.cents when 'reward_reversal' then -r.cents else 0 end
from private.ride_driver_rewards r join private.ride_financial_accounts a using(leg_id);
create or replace function private.ride_wallet_available(p_driver uuid,p_env text) returns bigint
language sql stable set search_path='' as $$
 select coalesce((select sum(o.driver_paid-o.driver_returned) from private.ride_payment_orders o join public.ride_legs l on l.id=o.leg_id
    join private.ride_order_psp s on s.order_id=o.id join private.ride_withdrawal_terms t on t.driver_id=p_driver and t.environment=p_env and t.wallet=s.wallet
    where l.driver_id=p_driver and l.environment=p_env and s.beneficiary='driver'),0)
   -coalesce((select sum(w.gross_cents) from private.ride_withdrawals w join private.ride_withdrawal_terms t
      on t.driver_id=w.driver_id and t.environment=w.environment and t.wallet=w.wallet
      where w.driver_id=p_driver and w.environment=p_env and w.status<>'failed'),0)
   +coalesce((select sum(least(0,b.balance)) from (
      select e.leg_id,sum(m.income-m.paid) balance from private.ride_financial_events e
      join private.ride_financial_accounts a using(leg_id) cross join lateral private.ride_driver_event_amounts(e) m
      where a.driver_id=p_driver and a.environment=p_env and a.settlement_source='orders' group by e.leg_id) b),0)
$$;

-- Keep the existing fleet projection (date/vehicle/state, no passenger or route),
-- with confirmed PSP credits separated from the quoted contractual share.
alter function public.ride_fleet_overview(uuid,date) set schema private;
alter function private.ride_fleet_overview(uuid,date) rename to ride_fleet_overview_before_receiving;
create function public.ride_fleet_overview(p_account uuid,p_month date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb:=private.ride_fleet_overview_before_receiving(p_account,p_month); rows jsonb;
begin
 select coalesce(jsonb_agg(jsonb_build_object('date',private.sp_date(l.pickup_at),'status',l.status,'vehicle_id',x.vehicle_id,
   'driver_cents',case when s.beneficiary='fleet' then l.driver_cents end,'beneficiary',coalesce(r.beneficiary,'driver'),
   'legacy',coalesce(r.legacy,true),'psp_paid_cents',case when r.beneficiary='fleet' then
     coalesce((select sum(o.driver_paid-o.driver_returned) from private.ride_payment_orders o join private.ride_order_psp p on p.order_id=o.id
       where o.leg_id=l.id and p.beneficiary='fleet' and p.fleet_account_id=p_account),0)
     +coalesce((select c.paid_to_driver-c.returned_by_driver from private.ride_live_charges c
       where c.leg_id=l.id and c.beneficiary='fleet' and c.fleet_account_id=p_account),0) else null end)
   order by private.sp_date(l.pickup_at),l.pickup_at,l.id),'[]') into rows
 from private.ride_leg_vehicles x join public.ride_legs l on l.id=x.leg_id
 join private.ride_fleet_assignments s on s.id=x.assignment_id left join private.ride_leg_receiving r on r.leg_id=l.id
 where x.account_id=p_account and private.ride_month(l.pickup_at)=(result->>'month')::date;
 return result||jsonb_build_object('legs',rows);
end $$;

-- Reciprocal protection: a later PSP corridor cannot select a fleet receiver as
-- the charging platform wallet. Runtime bindings also enforce this after backend provisioning.
alter function private.ride_activation_check_psp(jsonb) rename to ride_activation_check_psp_before_fleet_receiving;
create function private.ride_activation_check_psp(p jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb:=private.ride_activation_check_psp_before_fleet_receiving(p);
begin
 if result->'target'->>'scope'='corridor' and exists(select from private.ride_fleet_receiving_authorizations a
   where a.environment='live' and a.wallet_id=(result->'payload'->>'platform_wallet')::uuid)
   then raise exception 'ride_activation_wallet_conflict'; end if;
 return result;
end $$;
-- Backend onboarding must keep these roles separate too. The same activation
-- lock orders provisioning against approval, not only two console requests.
create function private.lock_ride_fleet_wallet_provisioning() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform private.ride_activation_lock();
 return null;
end $$;
create function private.guard_ride_fleet_wallet_role() returns trigger
language plpgsql security definer set search_path='' as $$
declare env text; wallets uuid[];
begin
 if tg_table_name='ride_live_psp_wallets' then env:='live';wallets:=array[new.wallet_id];
 elsif tg_table_name='ride_live_psp_corridors' then env:='live';wallets:=array[new.platform_wallet];
 elsif tg_table_name='ride_order_test_wallets' then env:='simulation';wallets:=array[new.wallet_id,new.platform_wallet];
 else env:=new.environment;wallets:=array[new.wallet]; end if;
 if exists(select from private.ride_fleet_receiving_authorizations a where a.environment=env and a.wallet_id=any(wallets))
   then raise exception 'ride_activation_wallet_conflict'; end if;
 return new;
end $$;
-- Acquire the common lock before UPDATE takes any row lock. A row trigger would
-- invert the console's activation -> corridor order during concurrent provisioning.
create trigger fleet_wallet_provisioning before insert or update on private.ride_live_psp_wallets
 for each statement execute function private.lock_ride_fleet_wallet_provisioning();
create trigger fleet_wallet_provisioning before insert or update on private.ride_live_psp_corridors
 for each statement execute function private.lock_ride_fleet_wallet_provisioning();
create trigger fleet_wallet_provisioning before insert or update on private.ride_order_test_wallets
 for each statement execute function private.lock_ride_fleet_wallet_provisioning();
create trigger fleet_wallet_provisioning before insert or update on private.ride_withdrawal_terms
 for each statement execute function private.lock_ride_fleet_wallet_provisioning();
create trigger fleet_wallet_role before insert or update of wallet_id on private.ride_live_psp_wallets
 for each row execute function private.guard_ride_fleet_wallet_role();
create trigger fleet_wallet_role before insert or update of platform_wallet on private.ride_live_psp_corridors
 for each row execute function private.guard_ride_fleet_wallet_role();
create trigger fleet_wallet_role before insert or update of wallet_id,platform_wallet on private.ride_order_test_wallets
 for each row execute function private.guard_ride_fleet_wallet_role();
create trigger fleet_wallet_role before insert or update of wallet,environment on private.ride_withdrawal_terms
 for each row execute function private.guard_ride_fleet_wallet_role();

revoke all on function public.ride_sandbox_prepare_charge(uuid,uuid),public.ride_order_receipt(uuid),public.ride_fleet_overview(uuid,date)
 from public,anon,authenticated,service_role;
grant execute on function public.ride_sandbox_prepare_charge(uuid,uuid) to service_role;
grant execute on function public.ride_order_receipt(uuid),public.ride_fleet_overview(uuid,date) to authenticated;
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private'
   and p.proname in ('guard_ride_fleet_receiving_authorization','ride_fleet_receiving_target','ride_fleet_receiving_view',
     'ride_activation_state_fleet_receiving','ride_activation_check_fleet_receiving','ride_activation_apply_fleet_receiving',
     'ride_activation_disable_fleet_receiving','ride_activation_live_fleet_receiving','ride_fleet_receiving_available',
     'ride_fleet_assignment_before_receiving','ride_fleet_assignment','freeze_ride_leg_receiving','guard_ride_leg_receiving',
     'guard_ride_fleet_cash_order','ride_fleet_receiving_permission','ride_order_binding_driver','ride_order_binding',
     'freeze_ride_order_receiving','ride_live_receiving_binding','freeze_ride_live_receiving','ride_sandbox_prepare_before_receiving',
     'ride_settlement_before_receiving','ride_settlement_snapshot','ride_order_receipt_before_receiving','ride_event_is_driver',
     'ride_driver_event_amounts_before_receiving','ride_driver_event_amounts','ride_fleet_overview_before_receiving',
     'ride_activation_check_psp_before_fleet_receiving','ride_activation_check_psp','guard_ride_fleet_wallet_role',
     'lock_ride_fleet_wallet_provisioning') loop
   execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
