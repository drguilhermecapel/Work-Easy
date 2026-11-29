-- Maintenance connection only. Called after migrations by the production workflow.
-- This selects the production environment; each operational gate retains its value.
select private.prepare_ride_live_deployment();
