-- O17 catalog completion (PAR-603, 605, 607, 608, 609): widen the reviewed list of
-- codes allowed to carry an operational flow. This file only changes the schema fact;
-- each PAR migration (20261128100501..05) gives its own codes a flow and seeds the
-- fictitious simulation authorization. Live keeps every new code in inventory.
alter table private.ride_modalities drop constraint ride_modalities_flow_pinned;
alter table private.ride_modalities add constraint ride_modalities_flow_pinned check((not operational and flow is null) or (operational and flow is not null
 and code in ('car','assist','wav','reserve','airport','van','shuttle_seat','hourly','intercity',
   'taxi','moto','shared','route_share','transit_info','transit_ticket','bike','scooter','boat','rental','autonomous')));
