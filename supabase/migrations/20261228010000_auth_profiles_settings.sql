begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text,
  display_name text not null
    check (display_name = btrim(display_name) and char_length(display_name) between 1 and 80),
  avatar_path text
    check (
      avatar_path is null
      or (
        char_length(avatar_path) <= 512
        and avatar_path !~ '(^/|(^|/)\.\.(/|$)|^https?://)'
      )
    ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (
    username is null or username ~ '^[a-z0-9_]{3,30}$'
  )
);

create unique index profiles_username_lower_unique
  on public.profiles (lower(username))
  where username is not null;

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  online_status_visibility text not null default 'my_contacts'
    check (online_status_visibility in ('everyone', 'my_contacts', 'nobody')),
  read_receipts_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  profile_name text;
begin
  profile_name := left(
    btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')),
    80
  );

  if profile_name = '' then
    profile_name := 'Moress user';
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, profile_name);

  insert into public.user_settings (user_id)
  values (new.id);

  return new;
end;
$$;

revoke all on function private.set_updated_at() from public, anon, authenticated;
revoke all on function private.handle_new_auth_user() from public, anon, authenticated;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function private.set_updated_at();

create trigger user_settings_set_updated_at
before update on public.user_settings
for each row execute function private.set_updated_at();

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_auth_user();

alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (username, display_name, avatar_path) on table public.profiles to authenticated;

revoke all on table public.user_settings from anon, authenticated;
grant select (user_id, online_status_visibility, read_receipts_enabled, created_at, updated_at)
  on table public.user_settings to authenticated;
grant update (online_status_visibility, read_receipts_enabled)
  on table public.user_settings to authenticated;

create policy profiles_select_self
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

create policy profiles_update_self
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy user_settings_select_self
  on public.user_settings
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy user_settings_update_self
  on public.user_settings
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

commit;
