-- The development migrations start in simulation. An authorized production
-- deployment must explicitly select live before serving the new API. This
-- maintenance-only helper never authorizes quoting, dispatch or money.
create function private.prepare_ride_live_deployment()
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  current_environment text;
begin
  select environment into strict current_environment
    from private.ride_deployment where singleton for update;
  perform 1 from private.ride_network for share;
  if current_environment = 'live' then
    return jsonb_build_object('environment', 'live', 'changed', false);
  end if;
  if exists (select 1 from private.ride_network
             where module_enabled or quote_enabled or dispatch_enabled or monetization_enabled) then
    raise exception 'ride_network_must_be_closed';
  end if;
  -- Keep the existing environment pin. No rehearsal account or itinerary is
  -- deleted or re-labelled to make a production deployment pass.
  if exists (select 1 from public.ride_drivers)
     or exists (select 1 from private.ride_quotes)
     or exists (select 1 from private.ride_route_cases) then
    raise exception 'ride_environment_in_use';
  end if;
  update private.ride_deployment set environment = 'live' where singleton;
  return jsonb_build_object('environment', 'live', 'changed', true);
end;
$$;
revoke all on function private.prepare_ride_live_deployment() from public, anon, authenticated, service_role;
