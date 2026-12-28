begin;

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

  select profile.display_name, profile.username
  into v_display_name, v_username
  from public.profiles as profile
  where profile.id = p_other_user_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Contact not found.';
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
  on conflict on constraint conversation_members_pkey do nothing;

  return query
    select v_conversation_id, p_other_user_id, v_display_name, v_username;
end;
$$;

commit;
