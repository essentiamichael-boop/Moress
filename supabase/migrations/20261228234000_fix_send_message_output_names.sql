begin;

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

  insert into public.messages as saved_message (conversation_id, sender_id, body)
  values (p_conversation_id, v_user_id, v_body)
  returning saved_message.id, saved_message.created_at
  into v_message_id, v_created_at;

  update public.conversations as conversation
  set last_message_at = v_created_at
  where conversation.id = p_conversation_id;

  return query
    select v_message_id, p_conversation_id, v_user_id, v_body, v_created_at;
end;
$$;

commit;
