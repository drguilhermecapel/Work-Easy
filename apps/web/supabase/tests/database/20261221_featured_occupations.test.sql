-- Plan SC-03: the shortcuts of the simple Home are a public list of at most 6 occupation slugs.
begin;
select plan(5);

select is((select value from public.platform_settings where key = 'featured_occupations'), '[]'::jsonb,
          'starts empty: the Home shows the launch cell''s occupations');

select lives_ok($$ update public.platform_settings set value = '["diarista", "passadeira"]'::jsonb
                    where key = 'featured_occupations' $$,
                'a list of slugs is accepted');
select throws_ok($$ update public.platform_settings set value = '["a","b","c","d","e","f","g"]'::jsonb
                     where key = 'featured_occupations' $$,
                 '23514', null, 'more than 6 shortcuts is refused');
select throws_ok($$ update public.platform_settings set value = '[1, "diarista"]'::jsonb
                     where key = 'featured_occupations' $$,
                 '23514', null, 'anything but text is refused');

select tests.authenticate_anon();
select is((select count(*)::int from public.platform_settings where key = 'featured_occupations'), 1,
          'a visitor reads the shortcuts');
select tests.clear_authentication();

select * from finish();
rollback;
