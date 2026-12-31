-- Lets the notify function (and nobody else) look up one of a person's own devices for a test notification.
create function public.push_test_target(p_user uuid, p_endpoint text)
returns table (p256dh text, auth text)
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select s.p256dh, s.auth from private.push_subscriptions s
  where s.user_id = p_user and s.endpoint = p_endpoint;
$$;
revoke all on function public.push_test_target(uuid, text) from public, anon, authenticated;
grant execute on function public.push_test_target(uuid, text) to service_role;
