-- Message ticks, online status and notification actions.
-- Adds new tables and functions only; existing messaging functions are unchanged.
begin;

-- ---------- delivered / read ----------
create table public.message_receipts (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  delivered_at timestamptz,
  read_at timestamptz,
  primary key (conversation_id, user_id)
);
alter table public.message_receipts enable row level security;
revoke all on table public.message_receipts from public, anon, authenticated;
grant select on table public.message_receipts to authenticated;
create policy message_receipts_select_participant on public.message_receipts
  for select to authenticated
  using (private.is_current_user_conversation_participant(conversation_id));

insert into public.message_receipts (conversation_id, user_id, delivered_at, read_at)
select m.conversation_id, m.user_id, m.last_read_at,
  case when coalesce(s.read_receipts_enabled, true) then m.last_read_at end
from public.conversation_members m
left join public.user_settings s on s.user_id = m.user_id
where m.last_read_at is not null;

-- Reading a chat (existing mark_conversation_read) records the receipt.
-- With read receipts off, only "delivered" is shared.
create or replace function private.record_read_receipt()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_share boolean;
begin
  if new.last_read_at is null then return new; end if;
  select s.read_receipts_enabled into v_share from public.user_settings s where s.user_id = new.user_id;
  insert into public.message_receipts as r (conversation_id, user_id, delivered_at, read_at)
  values (new.conversation_id, new.user_id, new.last_read_at, case when coalesce(v_share, true) then new.last_read_at end)
  on conflict (conversation_id, user_id) do update set
    delivered_at = greatest(r.delivered_at, excluded.delivered_at),
    read_at = greatest(r.read_at, excluded.read_at);
  return new;
end;
$$;
revoke all on function private.record_read_receipt() from public, anon, authenticated;
create trigger conversation_members_receipt after update of last_read_at on public.conversation_members
  for each row execute function private.record_read_receipt();

create or replace function private.hide_read_receipts()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not new.read_receipts_enabled then
    update public.message_receipts set read_at = null where user_id = new.user_id and read_at is not null;
  end if;
  return new;
end;
$$;
revoke all on function private.hide_read_receipts() from public, anon, authenticated;
create trigger user_settings_receipts after insert or update of read_receipts_enabled on public.user_settings
  for each row execute function private.hide_read_receipts();

create or replace function private.record_delivery(p_user uuid, p_conversation uuid default null)
returns void language sql security definer set search_path = pg_catalog as $$
  insert into public.message_receipts as r (conversation_id, user_id, delivered_at)
  select m.conversation_id, p_user, max(m.created_at)
  from public.conversation_members mine
  join public.messages m on m.conversation_id = mine.conversation_id and m.sender_id <> p_user
  where mine.user_id = p_user and (p_conversation is null or mine.conversation_id = p_conversation)
  group by m.conversation_id
  on conflict (conversation_id, user_id) do update set delivered_at = excluded.delivered_at
    where r.delivered_at is null or r.delivered_at < excluded.delivered_at;
$$;
revoke all on function private.record_delivery(uuid, uuid) from public, anon, authenticated;

create or replace function public.mark_delivered()
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  perform private.record_delivery(auth.uid());
end;
$$;

alter publication supabase_realtime add table public.message_receipts;

-- ---------- online status ----------
create table private.user_presence (
  user_id uuid primary key references auth.users (id) on delete cascade,
  online_until timestamptz not null
);
alter table private.user_presence enable row level security;
revoke all on table private.user_presence from public, anon, authenticated;

create or replace function public.set_presence(p_online boolean)
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  insert into private.user_presence (user_id, online_until)
  values (auth.uid(), now() + case when p_online then interval '40 seconds' else interval '0' end)
  on conflict (user_id) do update set online_until = excluded.online_until;
end;
$$;

-- Honours each person's "Online status" privacy setting.
create or replace function public.get_online(p_user_ids uuid[])
returns table (user_id uuid)
language sql stable security definer set search_path = pg_catalog as $$
  select p.user_id
  from private.user_presence p
  left join public.user_settings s on s.user_id = p.user_id
  where auth.uid() is not null
    and p.user_id = any (p_user_ids[1:200])
    and p.online_until > now()
    and (coalesce(s.online_status_visibility, 'my_contacts') = 'everyone'
      or (coalesce(s.online_status_visibility, 'my_contacts') = 'my_contacts' and exists (
        select 1 from private.phone_contact_requests q
        where q.status = 'accepted'
          and ((q.requester_id = auth.uid() and q.recipient_id = p.user_id)
            or (q.recipient_id = auth.uid() and q.requester_id = p.user_id)))));
$$;

-- ---------- notification actions (notify function only) ----------
create or replace function public.push_targets_v2(p_message_id uuid)
returns table (user_id uuid, endpoint text, p256dh text, auth text, show_preview boolean,
  conversation_id uuid, sender_name text, avatar_path text, body text)
language sql stable security definer set search_path = pg_catalog as $$
  select s.user_id, s.endpoint, s.p256dh, s.auth, s.show_preview, m.conversation_id, p.display_name, p.avatar_path, left(m.body, 160)
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  join public.profiles p on p.id = m.sender_id
  join private.push_subscriptions s on s.user_id =
    case when c.participant_low = m.sender_id then c.participant_high else c.participant_low end
  where m.id = p_message_id and m.created_at > now() - interval '5 minutes';
$$;

-- Acts for a device that is still subscribed, reusing the normal send and read rules.
create or replace function public.push_act(p_user uuid, p_endpoint_hash text, p_op text, p_conversation uuid, p_text text default null)
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not exists (select 1 from private.push_subscriptions s
    where s.user_id = p_user and md5(s.endpoint) = p_endpoint_hash) then
    raise exception using errcode = '42501', message = 'This device is no longer signed up.';
  end if;
  if p_op = 'delivered' then
    perform private.record_delivery(p_user, p_conversation);
    return;
  end if;
  if p_op not in ('read', 'reply') then
    raise exception using errcode = '22023', message = 'Unknown action.';
  end if;
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  if p_op = 'reply' then
    perform public.send_message(p_conversation, p_text);
  end if;
  perform public.mark_conversation_read(p_conversation);
end;
$$;

revoke all on function
  public.mark_delivered(), public.set_presence(boolean), public.get_online(uuid[]),
  public.push_targets_v2(uuid), public.push_act(uuid, text, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.mark_delivered(), public.set_presence(boolean), public.get_online(uuid[]) to authenticated;
grant execute on function public.push_targets_v2(uuid), public.push_act(uuid, text, text, uuid, text) to service_role;

commit;
