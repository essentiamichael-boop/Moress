begin;

create table private.phone_discovery (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone_e164 text not null unique
    check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  updated_at timestamptz not null default now()
);

create trigger phone_discovery_set_updated_at
before update on private.phone_discovery
for each row execute function private.set_updated_at();

create table private.phone_discovery_rate_limits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_started_at timestamptz not null,
  attempts integer not null check (attempts > 0)
);

create table private.phone_contact_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint phone_contact_requests_not_self check (requester_id <> recipient_id),
  constraint phone_contact_requests_response_time check (
    (status = 'pending' and responded_at is null)
    or (status <> 'pending' and responded_at is not null)
  )
);

create unique index phone_contact_requests_pending_unique
  on private.phone_contact_requests (requester_id, recipient_id)
  where status = 'pending';

create index phone_contact_requests_recipient_status_created
  on private.phone_contact_requests (recipient_id, status, created_at desc);

alter table private.phone_discovery enable row level security;
alter table private.phone_discovery_rate_limits enable row level security;
alter table private.phone_contact_requests enable row level security;

revoke all on table private.phone_discovery from public, anon, authenticated;
revoke all on table private.phone_discovery_rate_limits from public, anon, authenticated;
revoke all on table private.phone_contact_requests from public, anon, authenticated;

create or replace function private.normalize_phone_e164(p_phone text)
returns text
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  normalized_phone text;
begin
  normalized_phone := pg_catalog.regexp_replace(
    pg_catalog.btrim(coalesce(p_phone, '')),
    '[[:space:]().-]',
    '',
    'g'
  );

  if normalized_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception using
      errcode = '22023',
      message = 'Enter a phone number in international format, including its country code.';
  end if;

  return normalized_phone;
end;
$$;

create or replace function private.consume_phone_discovery_attempt(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  attempt_count integer;
begin
  insert into private.phone_discovery_rate_limits as rate_limit (
    user_id,
    window_started_at,
    attempts
  )
  values (p_user_id, v_now, 1)
  on conflict (user_id) do update
    set window_started_at = case
          when rate_limit.window_started_at <= v_now - interval '1 minute'
            then v_now
          else rate_limit.window_started_at
        end,
        attempts = case
          when rate_limit.window_started_at <= v_now - interval '1 minute'
            then 1
          else rate_limit.attempts + 1
        end
  returning attempts into attempt_count;

  if attempt_count > 10 then
    raise exception using
      errcode = 'P0001',
      message = 'Too many phone discovery requests. Try again in a minute.';
  end if;
end;
$$;

create or replace function public.get_my_phone_discovery()
returns table (phone_number text)
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  return query
    select discovery.phone_e164
    from private.phone_discovery as discovery
    where discovery.user_id = current_user_id;
end;
$$;

create or replace function public.set_my_phone_discovery(p_phone text)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  current_user_id uuid := auth.uid();
  normalized_phone text;
begin
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  normalized_phone := private.normalize_phone_e164(p_phone);

  insert into private.phone_discovery as existing_phone (user_id, phone_e164)
  values (current_user_id, normalized_phone)
  on conflict (user_id) do update
    set phone_e164 = excluded.phone_e164,
        updated_at = pg_catalog.now();
exception
  when unique_violation then
    raise exception using
      errcode = '23505',
      message = 'This number cannot be used for phone discovery.';
end;
$$;

create or replace function public.remove_my_phone_discovery()
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  delete from private.phone_discovery as discovery
  where discovery.user_id = current_user_id;
end;
$$;

create or replace function public.search_phone_discovery(p_phone text)
returns table (user_id uuid, display_name text, username text)
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  current_user_id uuid := auth.uid();
  normalized_phone text;
begin
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  normalized_phone := private.normalize_phone_e164(p_phone);

  perform private.consume_phone_discovery_attempt(current_user_id);

  return query
    select profile.id, profile.display_name, profile.username
    from private.phone_discovery as discovery
    join public.profiles as profile on profile.id = discovery.user_id
    where discovery.phone_e164 = normalized_phone
      and discovery.user_id <> current_user_id
    limit 1;
end;
$$;

create or replace function public.send_phone_contact_request(p_phone text)
returns table (request_id uuid, display_name text, username text)
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  current_user_id uuid := auth.uid();
  normalized_phone text;
  target_user_id uuid;
  target_display_name text;
  target_username text;
  new_request_id uuid;
begin
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  normalized_phone := private.normalize_phone_e164(p_phone);

  perform private.consume_phone_discovery_attempt(current_user_id);

  select profile.id, profile.display_name, profile.username
  into target_user_id, target_display_name, target_username
  from private.phone_discovery as discovery
  join public.profiles as profile on profile.id = discovery.user_id
  where discovery.phone_e164 = normalized_phone
    and discovery.user_id <> current_user_id;

  if target_user_id is null then
    raise exception using errcode = 'P0002', message = 'No discoverable account was found for that number.';
  end if;

  if exists (
    select 1
    from private.phone_contact_requests as request
    where request.requester_id = target_user_id
      and request.recipient_id = current_user_id
      and request.status = 'pending'
  ) then
    raise exception using errcode = 'P0001', message = 'This person has already sent you a request.';
  end if;

  insert into private.phone_contact_requests (requester_id, recipient_id)
  values (current_user_id, target_user_id)
  on conflict (requester_id, recipient_id) where status = 'pending'
    do nothing
  returning id into new_request_id;

  if new_request_id is null then
    select request.id
    into new_request_id
    from private.phone_contact_requests as request
    where request.requester_id = current_user_id
      and request.recipient_id = target_user_id
      and request.status = 'pending';
  end if;

  return query select new_request_id, target_display_name, target_username;
end;
$$;

create or replace function public.list_phone_contact_requests()
returns table (
  request_id uuid,
  other_user_id uuid,
  display_name text,
  username text,
  direction text,
  status text,
  created_at timestamptz,
  responded_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  return query
    select
      request.id,
      profile.id,
      profile.display_name,
      profile.username,
      case
        when request.requester_id = current_user_id then 'outgoing'
        else 'incoming'
      end,
      request.status,
      request.created_at,
      request.responded_at
    from private.phone_contact_requests as request
    join public.profiles as profile
      on profile.id = case
        when request.requester_id = current_user_id then request.recipient_id
        else request.requester_id
      end
    where request.requester_id = current_user_id
       or request.recipient_id = current_user_id
    order by request.created_at desc
    limit 50;
end;
$$;

create or replace function public.respond_phone_contact_request(
  p_request_id uuid,
  p_accept boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;

  if p_accept is null then
    raise exception using errcode = '22023', message = 'Choose whether to accept or decline the request.';
  end if;

  update private.phone_contact_requests as request
  set status = case when p_accept then 'accepted' else 'declined' end,
      responded_at = pg_catalog.now()
  where request.id = p_request_id
    and request.recipient_id = current_user_id
    and request.status = 'pending';

  if not found then
    raise exception using errcode = 'P0002', message = 'Pending request not found.';
  end if;
end;
$$;

revoke all on function private.normalize_phone_e164(text) from public, anon, authenticated;
revoke all on function private.consume_phone_discovery_attempt(uuid) from public, anon, authenticated;
revoke all on function public.get_my_phone_discovery() from public, anon, authenticated;
revoke all on function public.set_my_phone_discovery(text) from public, anon, authenticated;
revoke all on function public.remove_my_phone_discovery() from public, anon, authenticated;
revoke all on function public.search_phone_discovery(text) from public, anon, authenticated;
revoke all on function public.send_phone_contact_request(text) from public, anon, authenticated;
revoke all on function public.list_phone_contact_requests() from public, anon, authenticated;
revoke all on function public.respond_phone_contact_request(uuid, boolean) from public, anon, authenticated;

grant execute on function public.get_my_phone_discovery() to authenticated;
grant execute on function public.set_my_phone_discovery(text) to authenticated;
grant execute on function public.remove_my_phone_discovery() to authenticated;
grant execute on function public.search_phone_discovery(text) to authenticated;
grant execute on function public.send_phone_contact_request(text) to authenticated;
grant execute on function public.list_phone_contact_requests() to authenticated;
grant execute on function public.respond_phone_contact_request(uuid, boolean) to authenticated;

commit;
