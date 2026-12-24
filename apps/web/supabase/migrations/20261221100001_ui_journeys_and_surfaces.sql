-- FD-03 (docs/operacao/plano/FD-03.md): switches for the new, simpler screens.
--   * ui_journeys: one mode per journey (off, opt_in, on). Starts all off: nothing changes for anyone.
--   * surface_*: parts of the product that can leave the menu without being deleted. Start true (shown, as today).
--   * min_client_build: oldest native build allowed to run; 0 = no floor.
-- All public (internal = false), read by loadPublicSettings like the other switches.
insert into public.platform_settings (key, value) values
  ('ui_journeys', '{"cliente":"off","trabalho":"off","corrida":"off","motorista":"off"}'::jsonb),
  ('surface_staffing', 'true'::jsonb),
  ('surface_ride_extras', 'true'::jsonb),
  ('surface_ensaio', 'true'::jsonb),
  ('surface_prototypes', 'true'::jsonb),
  ('min_client_build', '0'::jsonb)
on conflict (key) do nothing;
