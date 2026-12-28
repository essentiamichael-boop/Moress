create extension if not exists pgtap with schema extensions;

begin;

select extensions.plan(6);

insert into auth.users (id, email)
values
  ('10000000-0000-0000-0000-000000000001', 'profile-a@example.test'),
  ('10000000-0000-0000-0000-000000000002', 'profile-b@example.test')
on conflict (id) do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);

select extensions.is(
  (select count(*)::integer from public.profiles),
  1,
  'a signed-in user can read only their own profile'
);

select extensions.is(
  (select count(*)::integer from public.profiles where id = '10000000-0000-0000-0000-000000000002'),
  0,
  'a signed-in user cannot read another profile'
);

select extensions.is(
  (select count(*)::integer from public.user_settings),
  1,
  'a signed-in user can read their own settings'
);

select extensions.is(
  (select count(*)::integer from public.user_settings where user_id = '10000000-0000-0000-0000-000000000002'),
  0,
  'a signed-in user cannot read another user settings'
);

select extensions.ok(
  not has_table_privilege('anon', 'public.profiles', 'SELECT'),
  'anonymous users have no profile table access'
);

select extensions.ok(
  not has_table_privilege('anon', 'public.user_settings', 'SELECT'),
  'anonymous users have no settings table access'
);

select * from extensions.finish();
rollback;
