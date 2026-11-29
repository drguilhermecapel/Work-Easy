-- Administrator membership alone must not revive an erased account. Access JWTs
-- can outlive a deletion request, and a restored membership may outlive its profile.
-- Keep the public API and its grants: policies call this helper too.
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.admins a
    join public.profiles p on p.id = a.user_id and p.deleted_at is null
    where a.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;
