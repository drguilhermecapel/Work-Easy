-- Plan SC-03 (docs/operacao/plano/SC-03.md): the shortcuts of the simple Home.
--   * featured_occupations: up to 6 occupation slugs, public, read by loadPublicSettings. The empty list means
--     the launch cell's occupations (config/launchCell.ts, plan decision 20). The app ignores a slug the
--     catalogue does not have, so a typo hides one shortcut and never breaks the page.
-- Written by the owner through admin_set_setting like the other keys; the type is enforced at rest, the same way
-- as service_recurring_commission_enabled (20261127000201), so a direct call cannot store anything else.
insert into public.platform_settings (key, value) values ('featured_occupations', '[]'::jsonb)
on conflict (key) do nothing;

alter table public.platform_settings add constraint featured_occupations_shape check (
  key <> 'featured_occupations'
  or (jsonb_typeof(value) = 'array' and jsonb_array_length(value) <= 6
      and jsonb_path_match(value, '!exists($[*] ? (@.type() != "string"))'))
);
