begin;

create or replace function private.message_body_max_length()
returns integer
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
  select 4000;
$$;

revoke all on function private.message_body_max_length() from public, anon, authenticated;

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  participant_low uuid not null references auth.users (id) on delete cascade,
  participant_high uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  constraint conversations_distinct_participants check (participant_low < participant_high),
  constraint conversations_participant_pair_unique unique (participant_low, participant_high)
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index conversation_members_user_conversation_idx
  on public.conversation_members (user_id, conversation_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  constraint messages_body_length check (
    body = btrim(body)
    and char_length(body) between 1 and private.message_body_max_length()
  )
);

create index messages_conversation_cursor_idx
  on public.messages (conversation_id, created_at desc, id desc);

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

revoke all on table public.conversations from public, anon, authenticated;
revoke all on table public.conversation_members from public, anon, authenticated;
revoke all on table public.messages from public, anon, authenticated;

grant select on table public.conversations to authenticated;
grant select on table public.conversation_members to authenticated;
grant select on table public.messages to authenticated;

create or replace function private.is_current_user_conversation_participant(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1
    from public.conversations as conversation
    where conversation.id = p_conversation_id
      and auth.uid() in (conversation.participant_low, conversation.participant_high)
  );
$$;

revoke all on function private.is_current_user_conversation_participant(uuid) from public, anon, authenticated;
grant execute on function private.is_current_user_conversation_participant(uuid) to authenticated;

create policy conversations_select_participant
  on public.conversations
  for select
  to authenticated
  using (
    participant_low = (select auth.uid())
    or participant_high = (select auth.uid())
  );

create policy conversation_members_select_self
  on public.conversation_members
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy messages_select_participant
  on public.messages
  for select
  to authenticated
  using (
    private.is_current_user_conversation_participant(conversation_id)
    and exists (
      select 1
      from public.conversation_members as member
      where member.conversation_id = messages.conversation_id
        and member.user_id = (select auth.uid())
    )
  );

create or replace function public.get_or_create_direct_conversation(p_other_user_id uuid)
returns table (
  conversation_id uuid,
  other_user_id uuid,
  display_name text,
  username text
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_low_user_id uuid;
  v_high_user_id uuid;
  v_conversation_id uuid;
  v_display_name text;
  v_username text;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  if p_other_user_id is null or p_other_user_id = v_user_id then
    raise exception using errcode = '22023', message = 'Choose another user to start a conversation.';
  end if;

  select profile.display_name, profile.username
  into v_display_name, v_username
  from public.profiles as profile
  where profile.id = p_other_user_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Contact not found.';
  end if;

  if not exists (
    select 1
    from private.phone_contact_requests as request
    where request.status = 'accepted'
      and (
        (request.requester_id = v_user_id and request.recipient_id = p_other_user_id)
        or (request.requester_id = p_other_user_id and request.recipient_id = v_user_id)
      )
  ) then
    raise exception using errcode = 'P0002', message = 'An accepted contact request is required.';
  end if;

  v_low_user_id := least(v_user_id, p_other_user_id);
  v_high_user_id := greatest(v_user_id, p_other_user_id);

  insert into public.conversations (participant_low, participant_high)
  values (v_low_user_id, v_high_user_id)
  on conflict (participant_low, participant_high) do nothing;

  select conversation.id
  into v_conversation_id
  from public.conversations as conversation
  where conversation.participant_low = v_low_user_id
    and conversation.participant_high = v_high_user_id;

  insert into public.conversation_members (conversation_id, user_id)
  values
    (v_conversation_id, v_low_user_id),
    (v_conversation_id, v_high_user_id)
  on conflict (conversation_id, user_id) do nothing;

  return query
    select v_conversation_id, p_other_user_id, v_display_name, v_username;
end;
$$;

create or replace function public.list_my_conversations()
returns table (
  conversation_id uuid,
  other_user_id uuid,
  display_name text,
  username text,
  last_message_body text,
  last_message_at timestamptz,
  unread_count integer
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  return query
    select
      conversation.id,
      profile.id,
      profile.display_name,
      profile.username,
      latest.body,
      latest.created_at,
      unread.message_count
    from public.conversations as conversation
    join public.conversation_members as own_member
      on own_member.conversation_id = conversation.id
      and own_member.user_id = v_user_id
    join public.profiles as profile
      on profile.id = case
        when conversation.participant_low = v_user_id then conversation.participant_high
        else conversation.participant_low
      end
    left join lateral (
      select message.body, message.created_at
      from public.messages as message
      where message.conversation_id = conversation.id
      order by message.created_at desc, message.id desc
      limit 1
    ) as latest on true
    cross join lateral (
      select count(*)::integer as message_count
      from public.messages as message
      where message.conversation_id = conversation.id
        and message.sender_id <> v_user_id
        and (own_member.last_read_at is null or message.created_at > own_member.last_read_at)
    ) as unread
    where conversation.participant_low = v_user_id
       or conversation.participant_high = v_user_id
    order by coalesce(latest.created_at, conversation.created_at) desc, conversation.id;
end;
$$;

create or replace function public.list_conversation_messages(
  p_conversation_id uuid,
  p_before_created_at timestamptz default null,
  p_before_message_id uuid default null,
  p_limit integer default 50
)
returns table (
  message_id uuid,
  conversation_id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  if (p_before_created_at is null) <> (p_before_message_id is null) then
    raise exception using errcode = '22023', message = 'Provide both message cursor values or neither.';
  end if;

  if not private.is_current_user_conversation_participant(p_conversation_id) then
    raise exception using errcode = 'P0002', message = 'Conversation not found.';
  end if;

  return query
    select page.id, page.conversation_id, page.sender_id, page.body, page.created_at
    from (
      select message.id, message.conversation_id, message.sender_id, message.body, message.created_at
      from public.messages as message
      where message.conversation_id = p_conversation_id
        and (
          p_before_created_at is null
          or (message.created_at, message.id) < (p_before_created_at, p_before_message_id)
        )
      order by message.created_at desc, message.id desc
      limit v_limit
    ) as page
    order by page.created_at, page.id;
end;
$$;

create or replace function public.send_message(p_conversation_id uuid, p_body text)
returns table (
  message_id uuid,
  conversation_id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_message_id uuid;
  v_created_at timestamptz;
  v_body text := btrim(coalesce(p_body, ''));
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  if char_length(v_body) not between 1 and private.message_body_max_length() then
    raise exception using
      errcode = '22023',
      message = 'Messages must contain between 1 and 4000 characters.';
  end if;

  if not private.is_current_user_conversation_participant(p_conversation_id) then
    raise exception using errcode = 'P0002', message = 'Conversation not found.';
  end if;

  insert into public.messages (conversation_id, sender_id, body)
  values (p_conversation_id, v_user_id, v_body)
  returning id, created_at into v_message_id, v_created_at;

  update public.conversations as conversation
  set last_message_at = v_created_at
  where conversation.id = p_conversation_id;

  return query
    select v_message_id, p_conversation_id, v_user_id, v_body, v_created_at;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  update public.conversation_members as member
  set last_read_at = greatest(coalesce(member.last_read_at, '-infinity'::timestamptz), pg_catalog.now())
  where member.conversation_id = p_conversation_id
    and member.user_id = v_user_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Conversation not found.';
  end if;
end;
$$;

revoke all on function public.get_or_create_direct_conversation(uuid) from public, anon, authenticated;
revoke all on function public.list_my_conversations() from public, anon, authenticated;
revoke all on function public.list_conversation_messages(uuid, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.send_message(uuid, text) from public, anon, authenticated;
revoke all on function public.mark_conversation_read(uuid) from public, anon, authenticated;

grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;
grant execute on function public.list_my_conversations() to authenticated;
grant execute on function public.list_conversation_messages(uuid, timestamptz, uuid, integer) to authenticated;
grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
  ) then
    raise exception 'The supabase_realtime publication is required for live messaging.';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
end;
$$;

commit;
