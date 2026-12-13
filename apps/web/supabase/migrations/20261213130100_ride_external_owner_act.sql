-- Owner's act of 13/12/2026 (D17 accepted, DD146): the list of other ride apps is turned on in the
-- live environment, for the three apps, WITHOUT estimate values, valid until 13/12/2027.
--
-- The console asks a second finance administrator to approve a live proposal. This deployment has
-- one owner and he decided it himself, so the act is written here, dated and audited, instead of
-- by a proposal. It only runs where the deployment is the live one: a rehearsal deployment, the
-- local database and the test database stay as 20261212090000 left them, everything off.
-- It never writes an estimate and never touches a row that is already on.
-- To undo: "Desligar a lista" in /admin/corridas/liberacao, which is immediate.
do $$
declare v_ref constant text:='aceite-do-dono-D17-2026-12-13'; v_until constant timestamptz:='2027-12-13T03:00:00Z';
 v_switch boolean; v_apps text[];
begin
 if (select d.environment from private.ride_deployment d where d.singleton) is distinct from 'live' then return; end if;
 update private.ride_network set external_apps_enabled=true,external_apps_ref=v_ref,external_apps_until=v_until
   where environment='live' and not external_apps_enabled;
 v_switch:=found;
 with changed as (
   update private.ride_external_apps set enabled=true,evidence_ref=v_ref,valid_until=v_until,updated_at=now()
   where environment='live' and not enabled returning code)
 select array_agg(code order by code) into v_apps from changed;
 if v_switch or v_apps is not null then
   perform private.audit('ride.external_apps_owner_act','ride_network','live',jsonb_build_object('environment','live',
     'switch_turned_on',v_switch,'apps_turned_on',coalesce(to_jsonb(v_apps),'[]'::jsonb),'evidence_ref',v_ref,
     'valid_until',v_until,'estimate',false,'decision','D17'));
 end if;
end $$;
