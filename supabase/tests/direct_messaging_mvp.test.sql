create extension if not exists pgtap with schema extensions;

begin;

select extensions.plan(21);

insert into auth.users (id, email, raw_user_meta_data)
values
  (
    '30000000-0000-0000-0000-000000000001',
    'chat-a@example.test',
    '{"display_name":"Chat A"}'
  ),
  (
    '30000000-0000-0000-0000-000000000002',
    'chat-b@example.test',
    '{"display_name":"Chat B"}'
  ),
  (
    '30000000-0000-0000-0000-000000000003',
    'chat-c@example.test',
    '{"display_name":"Chat C"}'
  )
on conflict (id) do nothing;

insert into private.phone_contact_requests (
  requester_id,
  recipient_id,
  status,
  responded_at
)
values (
  '30000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000002',
  'accepted',
  now()
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000001', true);

select extensions.is(
  (select count(*)::integer
   from public.get_or_create_direct_conversation('30000000-0000-0000-0000-000000000002')),
  1,
  'an accepted contact can start a direct conversation'
);

select public.get_or_create_direct_conversation('30000000-0000-0000-0000-000000000002');

select extensions.is(
  (select count(*)::integer
   from public.conversations
   where participant_low = '30000000-0000-0000-0000-000000000001'
     and participant_high = '30000000-0000-0000-0000-000000000002'),
  1,
  'repeated start requests return one conversation'
);

reset role;

select extensions.is(
  (select count(*)::integer
   from public.conversation_members
   where conversation_id = (
     select id
     from public.conversations
     where participant_low = '30000000-0000-0000-0000-000000000001'
       and participant_high = '30000000-0000-0000-0000-000000000002'
   )),
  2,
  'a direct conversation has exactly two members'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000001', true);

select extensions.is(
  (select display_name
   from public.list_my_conversations()
   where other_user_id = '30000000-0000-0000-0000-000000000002'),
  'Chat B',
  'the inbox returns only the other participant profile'
);

select extensions.is(
  (select count(*)::integer
   from public.send_message(
     (select conversation_id
      from public.list_my_conversations()
      where other_user_id = '30000000-0000-0000-0000-000000000002'),
     'Hello from A'
   )),
  1,
  'a participant can send a message through the trusted operation'
);

select extensions.is(
  (select body
   from public.list_conversation_messages(
     (select conversation_id
      from public.list_my_conversations()
      where other_user_id = '30000000-0000-0000-0000-000000000002')
   )),
  'Hello from A',
  'sent messages persist and appear in history'
);

select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000002', true);

select extensions.is(
  (select count(*)::integer
   from public.list_conversation_messages(
     (select conversation_id
      from public.list_my_conversations()
      where other_user_id = '30000000-0000-0000-0000-000000000001')
   )),
  1,
  'the other participant can read the same message'
);

select extensions.is(
  (select unread_count
   from public.list_my_conversations()
   where other_user_id = '30000000-0000-0000-0000-000000000001'),
  1,
  'the inbox counts unread incoming messages'
);

select public.mark_conversation_read(
  (select conversation_id
   from public.list_my_conversations()
   where other_user_id = '30000000-0000-0000-0000-000000000001')
);

select extensions.is(
  (select unread_count
   from public.list_my_conversations()
   where other_user_id = '30000000-0000-0000-0000-000000000001'),
  0,
  'opening a conversation clears its unread count'
);

select extensions.is(
  (select count(*)::integer
   from public.send_message(
     (select conversation_id
      from public.list_my_conversations()
      where other_user_id = '30000000-0000-0000-0000-000000000001'),
     'Hello from B'
   )),
  1,
  'the recipient can reply in the same conversation'
);

select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000001', true);

select extensions.is(
  (select count(*)::integer
   from public.list_conversation_messages(
     (select conversation_id
      from public.list_my_conversations()
      where other_user_id = '30000000-0000-0000-0000-000000000002')
   )),
  2,
  'both participants see persistent conversation history'
);

select extensions.is(
  (select unread_count
   from public.list_my_conversations()
   where other_user_id = '30000000-0000-0000-0000-000000000002'),
  1,
  'a new reply increments the sender inbox unread count'
);

select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);

select extensions.is(
  (select count(*)::integer
   from public.conversations
   where id = (
     select conversation_id
     from public.list_my_conversations()
     where other_user_id = '30000000-0000-0000-0000-000000000001'
   )),
  0,
  'an unrelated user cannot list another conversation'
);

select extensions.is(
  (select count(*)::integer
   from public.messages
   where conversation_id = (
     select id
     from public.conversations
     where participant_low = '30000000-0000-0000-0000-000000000001'
       and participant_high = '30000000-0000-0000-0000-000000000002'
   )),
  0,
  'row-level security hides private messages from unrelated users'
);

select extensions.throws_ok(
  $$select * from public.send_message(
    (select id
     from public.conversations
     where participant_low = '30000000-0000-0000-0000-000000000001'
       and participant_high = '30000000-0000-0000-0000-000000000002'),
    'Unauthorized'
  )$$,
  'P0002',
  'Conversation not found.',
  'an unrelated user cannot send to a guessed conversation'
);

select extensions.throws_ok(
  $$select * from public.get_or_create_direct_conversation('30000000-0000-0000-0000-000000000001')$$,
  'P0002',
  'An accepted contact request is required.',
  'a conversation cannot be started without an accepted request'
);

select extensions.ok(
  not has_table_privilege('authenticated', 'public.messages', 'INSERT'),
  'authenticated clients cannot insert messages directly'
);

select extensions.ok(
  not has_table_privilege('authenticated', 'public.conversations', 'INSERT'),
  'authenticated clients cannot create conversations directly'
);

select extensions.ok(
  not has_table_privilege('authenticated', 'public.conversations', 'UPDATE'),
  'authenticated clients cannot alter conversation participants'
);

select extensions.ok(
  not has_table_privilege('anon', 'public.messages', 'SELECT'),
  'anonymous clients cannot read messages'
);

select extensions.ok(
  not has_function_privilege('anon', 'public.send_message(uuid,text)', 'EXECUTE'),
  'anonymous clients cannot send messages'
);

select * from extensions.finish();
rollback;
