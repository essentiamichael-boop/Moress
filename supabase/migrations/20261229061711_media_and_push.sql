-- Profile pictures, attachments, voice notes and push notifications.
-- Additions only: no existing table column, function or policy is changed or removed.
begin;

create extension if not exists pg_net;

-- ---------- who may see whose photo ----------
create or replace function private.can_see_profile(p_owner text)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select auth.uid() is not null and (
    p_owner = auth.uid()::text
    or exists (
      select 1 from private.phone_contact_requests r
      where r.status in ('pending', 'accepted')
        and ((r.requester_id = auth.uid() and r.recipient_id::text = p_owner)
          or (r.recipient_id = auth.uid() and r.requester_id::text = p_owner))
    )
  );
$$;

create or replace function private.is_participant_text(p_conversation text)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.conversations c
    where c.id::text = p_conversation and auth.uid() in (c.participant_low, c.participant_high)
  );
$$;

revoke all on function private.can_see_profile(text) from public, anon;
revoke all on function private.is_participant_text(text) from public, anon;
grant execute on function private.can_see_profile(text) to authenticated;
grant execute on function private.is_participant_text(text) to authenticated;

alter table public.profiles add constraint profiles_avatar_in_own_folder
  check (avatar_path is null or split_part(avatar_path, '/', 1) = id::text);

create or replace function public.get_profile_avatars(p_user_ids uuid[])
returns table (user_id uuid, avatar_path text)
language sql stable security definer set search_path = pg_catalog as $$
  select p.id, p.avatar_path from public.profiles p
  where p.id = any (p_user_ids[1:200]) and private.can_see_profile(p.id::text);
$$;

-- ---------- attachments and voice notes ----------
create table public.message_attachments (
  message_id uuid primary key references public.messages (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  kind text not null check (kind in ('image', 'file', 'voice')),
  path text not null unique,
  name text not null check (char_length(name) between 1 and 180),
  mime text not null,
  size_bytes bigint not null check (size_bytes > 0),
  duration_ms integer check (duration_ms between 0 and 600000),
  width integer check (width between 1 and 10000),
  height integer check (height between 1 and 10000),
  peaks smallint[] check (cardinality(peaks) <= 64)
);
alter table public.message_attachments enable row level security;
revoke all on table public.message_attachments from public, anon, authenticated;
grant select on table public.message_attachments to authenticated;
create policy message_attachments_select_participant on public.message_attachments
  for select to authenticated
  using (private.is_current_user_conversation_participant(conversation_id));

create or replace function public.send_attachment(
  p_conversation_id uuid, p_path text, p_kind text, p_name text,
  p_duration_ms integer default null, p_width integer default null,
  p_height integer default null, p_peaks smallint[] default null
)
returns table (message_id uuid, conversation_id uuid, sender_id uuid, body text, created_at timestamptz)
language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_user uuid := auth.uid();
  v_mime text;
  v_size bigint;
  v_name text := left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]/\\]', '', 'g')), 180);
  v_body text;
  v_id uuid;
  v_at timestamptz;
begin
  if v_user is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if not private.is_current_user_conversation_participant(p_conversation_id) then
    raise exception using errcode = 'P0002', message = 'Conversation not found.';
  end if;
  if p_path is null or p_path not like p_conversation_id::text || '/' || v_user::text || '/%' then
    raise exception using errcode = '22023', message = 'That file does not belong to this chat.';
  end if;

  -- Type and size come from what storage actually received, not from the app.
  select o.metadata ->> 'mimetype', (o.metadata ->> 'size')::bigint into v_mime, v_size
  from storage.objects o where o.bucket_id = 'attachments' and o.name = p_path;
  if v_mime is null or coalesce(v_size, 0) <= 0 then
    raise exception using errcode = 'P0002', message = 'The upload did not finish. Try again.';
  end if;

  if p_kind not in ('image', 'file', 'voice')
     or (p_kind = 'image' and v_mime not like 'image/%')
     or (p_kind = 'voice' and v_mime not like 'audio/%') then
    raise exception using errcode = '22023', message = 'That file type cannot be sent.';
  end if;

  if v_name = '' then v_name := 'file'; end if;
  v_body := case p_kind
    when 'image' then '📷 Photo'
    when 'voice' then '🎤 Voice message'
    else '📄 ' || v_name end;

  insert into public.messages (conversation_id, sender_id, body)
  values (p_conversation_id, v_user, v_body)
  returning messages.id, messages.created_at into v_id, v_at;

  insert into public.message_attachments
    (message_id, conversation_id, kind, path, name, mime, size_bytes, duration_ms, width, height, peaks)
  values (v_id, p_conversation_id, p_kind, p_path, v_name, v_mime, v_size, p_duration_ms, p_width, p_height, p_peaks);

  update public.conversations c set last_message_at = v_at where c.id = p_conversation_id;

  return query select v_id, p_conversation_id, v_user, v_body, v_at;
end;
$$;

-- ---------- private storage buckets ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', false, 2097152, array['image/jpeg']),
  ('attachments', 'attachments', false, 10485760, array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'audio/mp4', 'audio/webm', 'audio/ogg'])
on conflict (id) do nothing;

create policy moress_avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and private.can_see_profile((storage.foldername(name))[1]));
create policy moress_avatars_add on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy moress_avatars_remove on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy moress_attachments_read on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and private.is_participant_text((storage.foldername(name))[1]));
create policy moress_attachments_add on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments'
    and private.is_participant_text((storage.foldername(name))[1])
    and (storage.foldername(name))[2] = (select auth.uid())::text);
-- Only an upload that never became a message can be removed.
create policy moress_attachments_remove_unsent on storage.objects for delete to authenticated
  using (bucket_id = 'attachments'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and not exists (select 1 from public.message_attachments a where a.path = objects.name));

-- ---------- push notifications ----------
create table private.push_config (
  id boolean primary key default true check (id),
  public_key text,
  private_key text,
  hook_secret text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
insert into private.push_config default values;

create table private.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://([a-z0-9.-]+\.)?(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  show_preview boolean not null default true,
  updated_at timestamptz not null default now()
);
create index push_subscriptions_user on private.push_subscriptions (user_id);
alter table private.push_config enable row level security;
alter table private.push_subscriptions enable row level security;
revoke all on table private.push_config, private.push_subscriptions from public, anon, authenticated;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_show_preview boolean)
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  insert into private.push_subscriptions (endpoint, user_id, p256dh, auth, show_preview)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, coalesce(p_show_preview, true))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, show_preview = excluded.show_preview, updated_at = now();
  -- Keep at most ten devices per person.
  delete from private.push_subscriptions s where s.user_id = auth.uid() and s.endpoint not in (
    select k.endpoint from private.push_subscriptions k where k.user_id = auth.uid()
    order by k.updated_at desc limit 10);
end;
$$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = pg_catalog as $$
  delete from private.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

create or replace function public.get_push_public_key()
returns text language sql stable security definer set search_path = pg_catalog as $$
  select public_key from private.push_config where auth.uid() is not null;
$$;

-- The next four are for the notify function only (service role).
create or replace function public.push_read_config()
returns table (public_key text, private_key text, hook_secret text)
language sql stable security definer set search_path = pg_catalog as $$
  select public_key, private_key, hook_secret from private.push_config;
$$;
create or replace function public.push_init_keys(p_public text, p_private text)
returns void language sql security definer set search_path = pg_catalog as $$
  update private.push_config set public_key = p_public, private_key = p_private where public_key is null;
$$;
create or replace function public.push_targets(p_message_id uuid)
returns table (endpoint text, p256dh text, auth text, show_preview boolean,
  conversation_id uuid, sender_name text, avatar_path text, body text)
language sql stable security definer set search_path = pg_catalog as $$
  select s.endpoint, s.p256dh, s.auth, s.show_preview, m.conversation_id, p.display_name, p.avatar_path, left(m.body, 160)
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  join public.profiles p on p.id = m.sender_id
  join private.push_subscriptions s on s.user_id =
    case when c.participant_low = m.sender_id then c.participant_high else c.participant_low end
  where m.id = p_message_id and m.created_at > now() - interval '5 minutes';
$$;
create or replace function public.push_drop_endpoint(p_endpoint text)
returns void language sql security definer set search_path = pg_catalog as $$
  delete from private.push_subscriptions where endpoint = p_endpoint;
$$;

-- A failed notification must never stop a message from being sent.
create or replace function private.notify_new_message()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  begin
    perform net.http_post(
      url := 'https://nyiafnfzuojzynlvsqgv.supabase.co/functions/v1/notify',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-hook-secret', (select hook_secret from private.push_config)),
      body := jsonb_build_object('message_id', new.id));
  exception when others then
    raise warning 'Moress notification not queued: %', sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function private.notify_new_message() from public, anon, authenticated;
create trigger messages_notify after insert on public.messages
  for each row execute function private.notify_new_message();

-- ---------- who may call what ----------
revoke all on function
  public.get_profile_avatars(uuid[]),
  public.send_attachment(uuid, text, text, text, integer, integer, integer, smallint[]),
  public.save_push_subscription(text, text, text, boolean),
  public.remove_push_subscription(text),
  public.get_push_public_key(),
  public.push_read_config(), public.push_init_keys(text, text),
  public.push_targets(uuid), public.push_drop_endpoint(text)
from public, anon, authenticated;
grant execute on function
  public.get_profile_avatars(uuid[]),
  public.send_attachment(uuid, text, text, text, integer, integer, integer, smallint[]),
  public.save_push_subscription(text, text, text, boolean),
  public.remove_push_subscription(text),
  public.get_push_public_key()
to authenticated;
grant execute on function
  public.push_read_config(), public.push_init_keys(text, text),
  public.push_targets(uuid), public.push_drop_endpoint(text)
to service_role;

commit;
