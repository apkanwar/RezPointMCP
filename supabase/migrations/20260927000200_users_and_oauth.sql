-- Self-serve users + OAuth 2.1 authorization server state.
--
-- Everything added here is reached through SECURITY DEFINER RPCs that require
-- the server secret (held only by the Vercel app), in addition to whatever user
-- credential the call carries. The agent/MCP RPCs from the core migration stay
-- token-gated only.

-- ------------------------------------------------------------------ tables

create table public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  password_hash text not null,
  failed_logins int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index users_email_key on public.users (lower(email));

alter table public.accounts
  add column user_id uuid unique references public.users(id) on delete cascade,
  alter column mcp_token_hash drop not null,
  alter column agent_token_hash drop not null;

create table public.sessions (
  token_hash text primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index sessions_user_idx on public.sessions (user_id);

create table public.oauth_clients (
  client_id text primary key,
  client_name text,
  redirect_uris text[] not null,
  -- 'none' (public client, PKCE only) or 'client_secret_post' / 'client_secret_basic'
  token_endpoint_auth_method text not null default 'none',
  client_secret_hash text,
  is_cimd boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.oauth_codes (
  code_hash text primary key,
  client_id text not null references public.oauth_clients(client_id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  scope text not null,
  resource text,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  client_id text not null references public.oauth_clients(client_id) on delete cascade,
  access_hash text not null unique,
  refresh_hash text not null unique,
  scope text not null,
  resource text,
  access_expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index oauth_tokens_account_idx on public.oauth_tokens (account_id);

create table private.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  hits int not null
);

alter table public.users enable row level security;
alter table public.sessions enable row level security;
alter table public.oauth_clients enable row level security;
alter table public.oauth_codes enable row level security;
alter table public.oauth_tokens enable row level security;
revoke all on public.users, public.sessions, public.oauth_clients, public.oauth_codes, public.oauth_tokens
  from anon, authenticated;

-- The admin-secret account flow is replaced by self-serve signup.
drop function if exists public.create_account(text, text);
delete from private.settings where key = 'admin_secret_hash';

-- ----------------------------------------------------------------- helpers

create or replace function private.random_token(p_prefix text)
returns text
language sql
volatile
set search_path = ''
as $$
  select p_prefix || encode(extensions.gen_random_bytes(32), 'hex');
$$;

create or replace function private.require_server(p_secret text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_secret is null or not exists (
    select 1 from private.settings
    where key = 'server_secret_hash' and value = private.hash_token(p_secret)
  ) then
    raise exception 'forbidden' using errcode = '28000';
  end if;
end;
$$;

-- Fixed-window rate limit. Raises 'rate_limited' when exceeded.
create or replace function private.rate_limit(p_key text, p_max int, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hits int;
begin
  insert into private.rate_limits as r (key, window_start, hits)
  values (p_key, now(), 1)
  on conflict (key) do update
    set hits = case when r.window_start < now() - p_window then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - p_window then now() else r.window_start end
  returning hits into v_hits;

  if v_hits > p_max then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  -- Opportunistic cleanup.
  if random() < 0.01 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;
end;
$$;

create or replace function private.new_session(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := private.random_token('amss_');
begin
  insert into public.sessions (token_hash, user_id, expires_at)
  values (private.hash_token(v_token), p_user, now() + interval '30 days');
  delete from public.sessions where user_id = p_user and expires_at < now();
  return v_token;
end;
$$;

create or replace function private.session_account(p_session text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id
  from public.sessions s
  join public.accounts a on a.user_id = s.user_id
  where s.token_hash = private.hash_token(p_session) and s.expires_at > now();
$$;

create or replace function private.pkce_s256(p_verifier text)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(encode(extensions.digest(p_verifier, 'sha256'), 'base64'), '+/=', '-_');
$$;

create or replace function private.check_client_secret(p_client public.oauth_clients, p_secret text)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_client.token_endpoint_auth_method <> 'none'
     and (p_secret is null or p_client.client_secret_hash <> private.hash_token(p_secret)) then
    raise exception 'invalid_client' using errcode = 'P0001';
  end if;
end;
$$;

-- Connector token (amcp_, personal URL) or OAuth access token (amoa_) -> account.
create or replace function private.account_for_mcp_token(p_token text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_account uuid;
  v_token_id uuid;
  v_last timestamptz;
begin
  if p_token like 'amoa\_%' then
    select t.account_id, t.id, t.last_used_at into v_account, v_token_id, v_last
    from public.oauth_tokens t
    where t.access_hash = private.hash_token(p_token)
      and t.revoked_at is null and t.access_expires_at > now();
    if v_token_id is not null and (v_last is null or v_last < now() - interval '5 minutes') then
      update public.oauth_tokens set last_used_at = now() where id = v_token_id;
    end if;
    return v_account;
  end if;
  select id into v_account from public.accounts where mcp_token_hash = private.hash_token(p_token);
  return v_account;
end;
$$;

-- ------------------------------------------------------------------- auth

-- Validation failures are returned (not raised) so rate-limit hits and
-- failed-login counters are committed.
create or replace function public.auth_signup(p_secret text, p_email text, p_password text, p_ip text)
returns table (session_token text, error text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_user uuid;
begin
  perform private.require_server(p_secret);
  perform private.rate_limit('signup:' || coalesce(p_ip, '?'), 5, interval '1 hour');

  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then
    return query select null::text, 'invalid_email'::text;
    return;
  end if;
  if length(p_password) < 8 or length(p_password) > 200 then
    return query select null::text, 'weak_password'::text;
    return;
  end if;
  if exists (select 1 from public.users u where lower(u.email) = v_email) then
    return query select null::text, 'email_taken'::text;
    return;
  end if;

  insert into public.users (email, password_hash)
  values (v_email, extensions.crypt(p_password, extensions.gen_salt('bf', 10)))
  returning id into v_user;

  insert into public.accounts (label, user_id) values (v_email, v_user);

  return query select private.new_session(v_user), null::text;
end;
$$;

create or replace function public.auth_login(p_secret text, p_email text, p_password text, p_ip text)
returns table (session_token text, error text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user public.users;
begin
  perform private.require_server(p_secret);
  perform private.rate_limit('login:' || coalesce(p_ip, '?'), 30, interval '15 minutes');

  select * into v_user from public.users u where lower(u.email) = lower(trim(p_email));

  if v_user.id is not null and v_user.locked_until > now() then
    return query select null::text, 'locked'::text;
    return;
  end if;

  if v_user.id is null or v_user.password_hash <> extensions.crypt(p_password, v_user.password_hash) then
    if v_user.id is not null then
      update public.users u
      set failed_logins = u.failed_logins + 1,
          locked_until = case when u.failed_logins + 1 >= 10 then now() + interval '15 minutes' else null end
      where u.id = v_user.id;
    end if;
    return query select null::text, 'invalid_credentials'::text;
    return;
  end if;

  update public.users u set failed_logins = 0, locked_until = null where u.id = v_user.id;
  return query select private.new_session(v_user.id), null::text;
end;
$$;

create or replace function public.auth_logout(p_secret text, p_session text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_server(p_secret);
  delete from public.sessions where token_hash = private.hash_token(p_session);
end;
$$;

-- ---------------------------------------------------------------- account

create or replace function public.account_overview(p_secret text, p_session text)
returns table (
  email text,
  agent_configured boolean,
  agent_last_seen timestamptz,
  agent_info jsonb,
  personal_token_configured boolean,
  connections jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  perform private.require_server(p_secret);
  v_account := private.session_account(p_session);
  if v_account is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;

  return query
    select u.email,
      a.agent_token_hash is not null,
      a.agent_last_seen,
      a.agent_info,
      a.mcp_token_hash is not null,
      coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', t.id,
          'client', coalesce(c.client_name, c.client_id),
          'connected_at', t.created_at,
          'last_used_at', t.last_used_at
        ) order by t.created_at desc)
        from public.oauth_tokens t
        join public.oauth_clients c on c.client_id = t.client_id
        where t.account_id = a.id and t.revoked_at is null and t.refresh_expires_at > now()
      ), '[]'::jsonb)
    from public.accounts a
    join public.users u on u.id = a.user_id
    where a.id = v_account;
end;
$$;

create or replace function public.account_rotate_agent_token(p_secret text, p_session text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
  v_token text := private.random_token('amag_');
begin
  perform private.require_server(p_secret);
  v_account := private.session_account(p_session);
  if v_account is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  update public.accounts set agent_token_hash = private.hash_token(v_token) where id = v_account;
  return v_token;
end;
$$;

create or replace function public.account_rotate_personal_token(p_secret text, p_session text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
  v_token text := private.random_token('amcp_');
begin
  perform private.require_server(p_secret);
  v_account := private.session_account(p_session);
  if v_account is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  update public.accounts set mcp_token_hash = private.hash_token(v_token) where id = v_account;
  return v_token;
end;
$$;

create or replace function public.account_disable_personal_token(p_secret text, p_session text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  perform private.require_server(p_secret);
  v_account := private.session_account(p_session);
  if v_account is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  update public.accounts set mcp_token_hash = null where id = v_account;
end;
$$;

create or replace function public.account_revoke_connection(p_secret text, p_session text, p_token_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  perform private.require_server(p_secret);
  v_account := private.session_account(p_session);
  if v_account is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  update public.oauth_tokens set revoked_at = now()
  where id = p_token_id and account_id = v_account and revoked_at is null;
end;
$$;

-- ------------------------------------------------------------------ oauth

create or replace function public.oauth_register_client(
  p_secret text, p_client_name text, p_redirect_uris text[], p_auth_method text, p_ip text
)
returns table (client_id text, client_secret text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := private.random_token('amcl_');
  v_client_secret text;
begin
  perform private.require_server(p_secret);
  perform private.rate_limit('register:' || coalesce(p_ip, '?'), 30, interval '1 hour');

  if p_auth_method not in ('none', 'client_secret_post', 'client_secret_basic') then
    raise exception 'invalid_client_metadata' using errcode = 'P0001';
  end if;
  if p_auth_method <> 'none' then
    v_client_secret := private.random_token('amcs_');
  end if;

  insert into public.oauth_clients (client_id, client_name, redirect_uris, token_endpoint_auth_method, client_secret_hash)
  values (v_id, left(p_client_name, 200), p_redirect_uris, p_auth_method,
          case when v_client_secret is null then null else private.hash_token(v_client_secret) end);

  return query select v_id, v_client_secret;
end;
$$;

-- Cache a Client ID Metadata Document client (client_id is its HTTPS URL).
create or replace function public.oauth_upsert_cimd_client(
  p_secret text, p_client_id text, p_client_name text, p_redirect_uris text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_server(p_secret);
  insert into public.oauth_clients (client_id, client_name, redirect_uris, is_cimd)
  values (p_client_id, left(p_client_name, 200), p_redirect_uris, true)
  on conflict (client_id) do update
    set client_name = excluded.client_name,
        redirect_uris = excluded.redirect_uris,
        updated_at = now()
    where public.oauth_clients.is_cimd;
end;
$$;

create or replace function public.oauth_get_client(p_secret text, p_client_id text)
returns table (client_id text, client_name text, redirect_uris text[], is_cimd boolean, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_server(p_secret);
  return query
    select c.client_id, c.client_name, c.redirect_uris, c.is_cimd, c.updated_at
    from public.oauth_clients c where c.client_id = p_client_id;
end;
$$;

create or replace function public.oauth_create_code(
  p_secret text, p_session text, p_client_id text, p_redirect_uri text,
  p_code_challenge text, p_scope text, p_resource text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
  v_code text := private.random_token('amco_');
begin
  perform private.require_server(p_secret);
  v_account := private.session_account(p_session);
  if v_account is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.oauth_clients c
    where c.client_id = p_client_id and p_redirect_uri = any (c.redirect_uris)
  ) then
    raise exception 'invalid_client' using errcode = 'P0001';
  end if;

  insert into public.oauth_codes (code_hash, client_id, account_id, redirect_uri, code_challenge, scope, resource, expires_at)
  values (private.hash_token(v_code), p_client_id, v_account, p_redirect_uri, p_code_challenge, p_scope, p_resource,
          now() + interval '10 minutes');

  delete from public.oauth_codes where expires_at < now() - interval '1 day';
  return v_code;
end;
$$;

create or replace function private.issue_tokens(p_account uuid, p_client text, p_scope text, p_resource text)
returns table (access_token text, refresh_token text, expires_in int, scope text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_access text := private.random_token('amoa_');
  v_refresh text := private.random_token('amor_');
begin
  insert into public.oauth_tokens (account_id, client_id, access_hash, refresh_hash, scope, resource,
                                   access_expires_at, refresh_expires_at)
  values (p_account, p_client, private.hash_token(v_access), private.hash_token(v_refresh), p_scope, p_resource,
          now() + interval '1 hour', now() + interval '90 days');
  return query select v_access, v_refresh, 3600, p_scope;
end;
$$;

create or replace function public.oauth_exchange_code(
  p_secret text, p_code text, p_client_id text, p_client_secret text, p_redirect_uri text, p_code_verifier text
)
returns table (access_token text, refresh_token text, expires_in int, scope text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code public.oauth_codes;
  v_client public.oauth_clients;
begin
  perform private.require_server(p_secret);

  select * into v_client from public.oauth_clients c where c.client_id = p_client_id;
  if v_client.client_id is null then
    raise exception 'invalid_client' using errcode = 'P0001';
  end if;
  perform private.check_client_secret(v_client, p_client_secret);

  -- Single use: claim the code atomically.
  update public.oauth_codes c set used_at = now()
  where c.code_hash = private.hash_token(p_code) and c.used_at is null
  returning * into v_code;

  if v_code.code_hash is null
     or v_code.expires_at < now()
     or v_code.client_id <> p_client_id
     or v_code.redirect_uri <> p_redirect_uri
     or p_code_verifier is null
     or private.pkce_s256(p_code_verifier) <> v_code.code_challenge then
    raise exception 'invalid_grant' using errcode = 'P0001';
  end if;

  return query select * from private.issue_tokens(v_code.account_id, v_code.client_id, v_code.scope, v_code.resource);
end;
$$;

create or replace function public.oauth_refresh(p_secret text, p_refresh_token text, p_client_id text, p_client_secret text)
returns table (access_token text, refresh_token text, expires_in int, scope text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.oauth_tokens;
  v_client public.oauth_clients;
begin
  perform private.require_server(p_secret);

  select * into v_client from public.oauth_clients c where c.client_id = p_client_id;
  if v_client.client_id is null then
    raise exception 'invalid_client' using errcode = 'P0001';
  end if;
  perform private.check_client_secret(v_client, p_client_secret);

  -- Rotate: revoke the presented refresh token and issue a new pair.
  update public.oauth_tokens t set revoked_at = now()
  where t.refresh_hash = private.hash_token(p_refresh_token)
    and t.client_id = p_client_id
    and t.revoked_at is null
    and t.refresh_expires_at > now()
  returning * into v_old;

  if v_old.id is null then
    raise exception 'invalid_grant' using errcode = 'P0001';
  end if;

  return query select * from private.issue_tokens(v_old.account_id, v_old.client_id, v_old.scope, v_old.resource);
end;
$$;

create or replace function public.oauth_revoke(p_secret text, p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_server(p_secret);
  update public.oauth_tokens set revoked_at = now()
  where revoked_at is null
    and (access_hash = private.hash_token(p_token) or refresh_hash = private.hash_token(p_token));
end;
$$;

-- ------------------------------------------------------------------ grants

revoke all on function private.random_token(text) from public, anon, authenticated;
revoke all on function private.require_server(text) from public, anon, authenticated;
revoke all on function private.rate_limit(text, int, interval) from public, anon, authenticated;
revoke all on function private.new_session(uuid) from public, anon, authenticated;
revoke all on function private.session_account(text) from public, anon, authenticated;
revoke all on function private.pkce_s256(text) from public, anon, authenticated;
revoke all on function private.check_client_secret(public.oauth_clients, text) from public, anon, authenticated;
revoke all on function private.issue_tokens(uuid, text, text, text) from public, anon, authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.auth_signup(text, text, text, text)',
    'public.auth_login(text, text, text, text)',
    'public.auth_logout(text, text)',
    'public.account_overview(text, text)',
    'public.account_rotate_agent_token(text, text)',
    'public.account_rotate_personal_token(text, text)',
    'public.account_disable_personal_token(text, text)',
    'public.account_revoke_connection(text, text, uuid)',
    'public.oauth_register_client(text, text, text[], text, text)',
    'public.oauth_upsert_cimd_client(text, text, text, text[])',
    'public.oauth_get_client(text, text)',
    'public.oauth_create_code(text, text, text, text, text, text, text)',
    'public.oauth_exchange_code(text, text, text, text, text, text)',
    'public.oauth_refresh(text, text, text, text)',
    'public.oauth_revoke(text, text)'
  ] loop
    execute format('revoke all on function %s from public, authenticated', f);
    execute format('grant execute on function %s to anon', f);
  end loop;
end $$;
