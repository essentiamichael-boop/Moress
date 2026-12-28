create extension if not exists pgtap with schema extensions;

begin;

select extensions.plan(16);

insert into auth.users (id, email, raw_user_meta_data)
values
  (
    '20000000-0000-0000-0000-000000000001',
    'phone-a@example.test',
    '{"display_name":"Phone A"}'
  ),
  (
    '20000000-0000-0000-0000-000000000002',
    'phone-b@example.test',
    '{"display_name":"Phone B"}'
  )
on conflict (id) do nothing;

insert into private.phone_discovery (user_id, phone_e164)
values
  ('20000000-0000-0000-0000-000000000001', '+15557654321'),
  ('20000000-0000-0000-0000-000000000002', '+15551234567')
on conflict (user_id) do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-000000000001', true);

select extensions.is(
  (select count(*)::integer from public.search_phone_discovery('+1 (555) 123-4567')),
  1,
  'phone search normalizes formatting and finds an opted-in account'
);

select extensions.is(
  (select display_name from public.search_phone_discovery('+15551234567')),
  'Phone B',
  'phone search returns the minimal profile name'
);

select extensions.ok(
  (select not (pg_catalog.to_jsonb(result) ? 'phone_e164')
   from public.search_phone_discovery('+15551234567') as result),
  'phone search does not return the stored phone number'
);

select extensions.is(
  (select count(*)::integer from public.search_phone_discovery('+15557654321')),
  0,
  'phone search never returns the signed-in user'
);

select extensions.is(
  (select count(*)::integer from public.search_phone_discovery('+15550000000')),
  0,
  'phone search returns no result for an unknown number'
);

select extensions.is(
  (select phone_number from public.get_my_phone_discovery()),
  '+15557654321',
  'a user can retrieve only their own discoverable number'
);

select public.set_my_phone_discovery('+1 (555) 999-0000');

select extensions.is(
  (select phone_number from public.get_my_phone_discovery()),
  '+15559990000',
  'saved phone numbers are normalized to E.164'
);

select public.remove_my_phone_discovery();

select extensions.is(
  (select count(*)::integer from public.get_my_phone_discovery()),
  0,
  'a user can remove their number from discovery'
);

select extensions.is(
  (select count(*)::integer from public.send_phone_contact_request('+1 555 123 4567')),
  1,
  'a user can send a contact request to an exact phone match'
);

select extensions.is(
  (select count(*)::integer
   from public.list_phone_contact_requests()
   where direction = 'outgoing' and status = 'pending'),
  1,
  'the requester sees their pending outgoing request'
);

select extensions.ok(
  not has_table_privilege('authenticated', 'private.phone_discovery', 'SELECT'),
  'authenticated users cannot read phone numbers directly'
);

select extensions.ok(
  not has_function_privilege('anon', 'public.search_phone_discovery(text)', 'EXECUTE'),
  'anonymous users cannot search phone numbers'
);

select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-000000000002', true);

select extensions.is(
  (select count(*)::integer
   from public.list_phone_contact_requests()
   where direction = 'incoming' and status = 'pending'),
  1,
  'only the recipient sees the incoming request'
);

select public.respond_phone_contact_request(
  (select request_id
   from public.list_phone_contact_requests()
   where direction = 'incoming' and status = 'pending'),
  true
);

select extensions.is(
  (select count(*)::integer
   from public.list_phone_contact_requests()
   where direction = 'incoming' and status = 'accepted'),
  1,
  'the recipient can accept a contact request'
);

select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-000000000001', true);

select extensions.is(
  (select count(*)::integer
   from public.list_phone_contact_requests()
   where direction = 'outgoing' and status = 'accepted'),
  1,
  'the requester sees the accepted request status'
);

select extensions.throws_ok(
  $$select public.respond_phone_contact_request(
    (select request_id
     from public.list_phone_contact_requests()
     where direction = 'outgoing' and status = 'accepted'),
    true
  )$$,
  'P0002',
  'Pending request not found.',
  'the requester cannot respond to their own request'
);

select * from extensions.finish();
rollback;
