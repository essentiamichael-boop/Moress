-- Replying to a particular message. Additive only: existing tables and functions are untouched.
create table public.message_replies (
  message_id uuid primary key references public.messages (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  reply_to uuid not null references public.messages (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index message_replies_conversation_idx on public.message_replies (conversation_id, created_at desc);
create index message_replies_reply_to_idx on public.message_replies (reply_to);

alter table public.message_replies enable row level security;
revoke all on table public.message_replies from public, anon, authenticated;
grant select on table public.message_replies to authenticated;
create policy message_replies_select_participant on public.message_replies
  for select to authenticated
  using (private.is_current_user_conversation_participant(conversation_id));

-- Marks one of my own messages as a reply to another message in the same chat.
create function public.link_reply(p_message_id uuid, p_reply_to uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_conversation uuid;
begin
  select m.conversation_id into v_conversation
  from public.messages m
  join public.messages original on original.id = p_reply_to and original.conversation_id = m.conversation_id
  where m.id = p_message_id and m.sender_id = auth.uid() and m.id <> original.id;
  if v_conversation is null or not private.is_current_user_conversation_participant(v_conversation) then
    raise exception using errcode = 'P0002', message = 'Message not found.';
  end if;
  insert into public.message_replies (message_id, conversation_id, reply_to)
  values (p_message_id, v_conversation, p_reply_to)
  on conflict (message_id) do nothing;
end;
$$;

-- Sends a text message and its reply link together.
create function public.send_reply(p_conversation_id uuid, p_body text, p_reply_to uuid)
returns table (message_id uuid, conversation_id uuid, sender_id uuid, body text, created_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
#variable_conflict use_column
declare
  v_sent record;
begin
  select * into v_sent from public.send_message(p_conversation_id, p_body);
  perform public.link_reply(v_sent.message_id, p_reply_to);
  return query select v_sent.message_id, v_sent.conversation_id, v_sent.sender_id, v_sent.body, v_sent.created_at;
end;
$$;

revoke all on function public.link_reply(uuid, uuid) from public, anon, authenticated;
revoke all on function public.send_reply(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.link_reply(uuid, uuid) to authenticated;
grant execute on function public.send_reply(uuid, text, uuid) to authenticated;

alter publication supabase_realtime add table public.message_replies;
