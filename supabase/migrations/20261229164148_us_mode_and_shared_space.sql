-- Us mode, sealed letters and the shared space. New tables and functions only.
begin;

create table public.us_bonds (
  conversation_id uuid primary key references public.conversations (id) on delete cascade,
  invited_by uuid not null references auth.users (id) on delete cascade,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.letters (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  message_id uuid references public.messages (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  open_at timestamptz not null,
  opened_at timestamptz,
  created_at timestamptz not null default now()
);
create index letters_conversation on public.letters (conversation_id);
-- The words stay out of reach until the chosen time.
create table private.letter_bodies (
  letter_id uuid primary key references public.letters (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000)
);
create table public.shared_items (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('day', 'promise', 'keep')),
  title text not null check (char_length(title) between 1 and 300),
  due_at timestamptz,
  done_at timestamptz,
  message_id uuid references public.messages (id) on delete set null,
  created_at timestamptz not null default now()
);
create index shared_items_conversation on public.shared_items (conversation_id);

alter table public.us_bonds enable row level security;
alter table public.letters enable row level security;
alter table private.letter_bodies enable row level security;
alter table public.shared_items enable row level security;
revoke all on table public.us_bonds, public.letters, private.letter_bodies, public.shared_items from public, anon, authenticated;
grant select on table public.us_bonds, public.letters, public.shared_items to authenticated;
grant insert (conversation_id, kind, title, due_at, message_id), update (done_at), delete on table public.shared_items to authenticated;

create policy us_bonds_read on public.us_bonds for select to authenticated
  using (private.is_current_user_conversation_participant(conversation_id));
create policy letters_read on public.letters for select to authenticated
  using (private.is_current_user_conversation_participant(conversation_id));
create policy shared_read on public.shared_items for select to authenticated
  using (private.is_current_user_conversation_participant(conversation_id));
create policy shared_add on public.shared_items for insert to authenticated
  with check (created_by = auth.uid() and private.is_current_user_conversation_participant(conversation_id));
create policy shared_change on public.shared_items for update to authenticated
  using (private.is_current_user_conversation_participant(conversation_id))
  with check (private.is_current_user_conversation_participant(conversation_id));
create policy shared_remove on public.shared_items for delete to authenticated
  using (private.is_current_user_conversation_participant(conversation_id));

create or replace function public.us_invite(p_conversation_id uuid)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare n int;
begin
  if auth.uid() is null or not private.is_current_user_conversation_participant(p_conversation_id) then
    raise exception using errcode = '42501', message = 'Not your chat.';
  end if;
  insert into public.us_bonds (conversation_id, invited_by) values (p_conversation_id, auth.uid()) on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then perform public.send_message(p_conversation_id, '💞 I’d like to start Us mode with you'); end if;
end;
$$;

create or replace function public.us_respond(p_conversation_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare n int;
begin
  if auth.uid() is null or not private.is_current_user_conversation_participant(p_conversation_id) then
    raise exception using errcode = '42501', message = 'Not your chat.';
  end if;
  if p_accept then
    update public.us_bonds set accepted_at = now()
      where conversation_id = p_conversation_id and invited_by <> auth.uid() and accepted_at is null;
    get diagnostics n = row_count;
    if n > 0 then perform public.send_message(p_conversation_id, '💞 Us mode is on'); end if;
  else
    delete from public.us_bonds where conversation_id = p_conversation_id and accepted_at is null;
  end if;
end;
$$;

create or replace function public.us_leave(p_conversation_id uuid)
returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  if auth.uid() is null or not private.is_current_user_conversation_participant(p_conversation_id) then
    raise exception using errcode = '42501', message = 'Not your chat.';
  end if;
  delete from public.us_bonds where conversation_id = p_conversation_id;
end;
$$;

create or replace function public.seal_letter(p_conversation_id uuid, p_title text, p_body text, p_open_at timestamptz)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare v_message uuid; v_id uuid;
begin
  if auth.uid() is null or not private.is_current_user_conversation_participant(p_conversation_id)
    or not exists (select 1 from public.us_bonds b where b.conversation_id = p_conversation_id and b.accepted_at is not null) then
    raise exception using errcode = '42501', message = 'Letters need Us mode in this chat.';
  end if;
  if p_open_at is null or p_open_at > now() + interval '5 years' then
    raise exception using errcode = '22023', message = 'Choose a time within five years.';
  end if;
  select s.message_id into v_message from public.send_message(p_conversation_id, '💌 A sealed letter for you') s;
  insert into public.letters (conversation_id, sender_id, message_id, title, open_at)
  values (p_conversation_id, auth.uid(), v_message, btrim(p_title), p_open_at) returning id into v_id;
  insert into private.letter_bodies (letter_id, body) values (v_id, btrim(p_body));
  return v_id;
end;
$$;

create or replace function public.open_letter(p_letter_id uuid)
returns text language plpgsql security definer set search_path = pg_catalog as $$
declare v public.letters%rowtype;
begin
  select * into v from public.letters where id = p_letter_id;
  if v.id is null or auth.uid() is null or not private.is_current_user_conversation_participant(v.conversation_id) then
    raise exception using errcode = '42501', message = 'Letter not found.';
  end if;
  if v.sender_id <> auth.uid() then
    if v.open_at > now() then
      raise exception using errcode = '22023', message = 'This letter is still sealed.';
    end if;
    update public.letters set opened_at = now() where id = v.id and opened_at is null;
  end if;
  return (select b.body from private.letter_bodies b where b.letter_id = v.id);
end;
$$;

revoke all on function public.us_invite(uuid), public.us_respond(uuid, boolean), public.us_leave(uuid),
  public.seal_letter(uuid, text, text, timestamptz), public.open_letter(uuid) from public, anon, authenticated;
grant execute on function public.us_invite(uuid), public.us_respond(uuid, boolean), public.us_leave(uuid),
  public.seal_letter(uuid, text, text, timestamptz), public.open_letter(uuid) to authenticated;

alter publication supabase_realtime add table public.us_bonds, public.letters, public.shared_items;

commit;
