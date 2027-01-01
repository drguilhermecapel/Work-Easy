-- DD256: every service of the catalog takes requests and registrations.
-- featured_occupations named the only open ones (DD241, DD246: diarista and passadeira); the screens showed the others
-- as "em breve", with a waiting list. The empty list opens them all. Nothing else changes: what the law asks of each
-- occupation stays in occupation_policies, the team still approves each professional, and who drives for the rides
-- still waits for the rides (DD238).
with changed as (
  select s.key, s.value as old
    from public.platform_settings s
   where s.key = 'featured_occupations' and s.value <> '[]'::jsonb),
saved as (
  update public.platform_settings s set value = '[]'::jsonb from changed c where c.key = s.key returning s.key)
select private.audit('setting.changed', 'platform_setting', c.key,
                     jsonb_build_object('from', c.old, 'to', '[]'::jsonb, 'decision', 'DD256'))
  from changed c join saved using (key);
