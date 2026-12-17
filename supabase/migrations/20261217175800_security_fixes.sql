-- Security advisor fixes.
-- Applied by hand in the Supabase SQL Editor (not through the migration runner),
-- so it does not appear in the project's migration history.

-- public.rls_auto_enable() is a Supabase helper; it does not need to be callable through the API.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

-- private.join_attempts is only touched by join_store() (security definer).
create policy join_attempts_no_direct_access on private.join_attempts
  for all to authenticated, anon using (false) with check (false);
