-- Read-only helpers. No existing table or function changes.
begin;

-- Last seen follows the same "who can see when you're online" choice.
create or replace function public.get_presence(p_user_id uuid)
returns table (online boolean, last_seen timestamptz)
language sql stable security definer set search_path = pg_catalog as $$
  select p.online_until > now(), least(p.online_until, now())
  from private.user_presence p
  left join public.user_settings s on s.user_id = p.user_id
  where auth.uid() is not null
    and p.user_id = p_user_id
    and (coalesce(s.online_status_visibility, 'my_contacts') = 'everyone'
      or (coalesce(s.online_status_visibility, 'my_contacts') = 'my_contacts' and exists (
        select 1 from private.phone_contact_requests q
        where q.status = 'accepted'
          and ((q.requester_id = auth.uid() and q.recipient_id = p.user_id)
            or (q.recipient_id = auth.uid() and q.requester_id = p.user_id)))));
$$;

-- For each of my chats whose newest message is mine: when it was sent, delivered and read.
create or replace function public.get_chat_ticks()
returns table (conversation_id uuid, sent_at timestamptz, delivered_at timestamptz, read_at timestamptz)
language sql stable security definer set search_path = pg_catalog as $$
  select mine.conversation_id, latest.created_at, r.delivered_at, r.read_at
  from public.conversation_members mine
  join lateral (
    select m.sender_id, m.created_at from public.messages m
    where m.conversation_id = mine.conversation_id
    order by m.created_at desc, m.id desc limit 1
  ) latest on latest.sender_id = mine.user_id
  left join public.message_receipts r
    on r.conversation_id = mine.conversation_id and r.user_id <> mine.user_id
  where mine.user_id = auth.uid();
$$;

revoke all on function public.get_presence(uuid), public.get_chat_ticks() from public, anon, authenticated;
grant execute on function public.get_presence(uuid), public.get_chat_ticks() to authenticated;

commit;
