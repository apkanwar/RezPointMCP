-- Direct iCloud Calendar (CalDAV) access without a Mac.
--
-- The app-specific password is encrypted by the Vercel app (AES-256-GCM, key
-- held only in Vercel) before it reaches the database; the database only ever
-- stores ciphertext.

alter table public.accounts
  add column icloud_apple_id text,
  add column icloud_secret text,
  add column icloud_connected_at timestamptz,
  add column time_zone text;

-- Return type changes, so recreate.
drop function public.account_overview(text, text);

create function public.account_overview(p_secret text, p_session text)
returns table (
  email text,
  agent_configured boolean,
  agent_last_seen timestamptz,
  agent_info jsonb,
  personal_token_configured boolean,
  connections jsonb,
  icloud_apple_id text,
  icloud_connected_at timestamptz,
  time_zone text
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
      ), '[]'::jsonb),
      a.icloud_apple_id,
      a.icloud_connected_at,
      a.time_zone
    from public.accounts a
    join public.users u on u.id = a.user_id
    where a.id = v_account;
end;
$$;

create or replace function public.account_set_icloud(p_secret text, p_session text, p_apple_id text, p_ciphertext text)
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
  update public.accounts
  set icloud_apple_id = p_apple_id, icloud_secret = p_ciphertext, icloud_connected_at = now()
  where id = v_account;
end;
$$;

create or replace function public.account_clear_icloud(p_secret text, p_session text)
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
  update public.accounts
  set icloud_apple_id = null, icloud_secret = null, icloud_connected_at = null
  where id = v_account;
end;
$$;

create or replace function public.account_set_time_zone(p_secret text, p_session text, p_time_zone text)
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
  if p_time_zone is not null and not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'invalid_time_zone' using errcode = 'P0001';
  end if;
  update public.accounts set time_zone = p_time_zone where id = v_account;
end;
$$;

-- Everything the MCP server needs for one request: validates the bearer token
-- and returns routing info. Requires the server secret because it returns the
-- (encrypted) iCloud credential.
create or replace function public.mcp_context(p_secret text, p_mcp_token text)
returns table (
  account_id uuid,
  icloud_apple_id text,
  icloud_secret text,
  time_zone text,
  agent_configured boolean,
  agent_last_seen timestamptz,
  agent_info jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  perform private.require_server(p_secret);
  v_account := private.account_for_mcp_token(p_mcp_token);
  if v_account is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  return query
    select a.id, a.icloud_apple_id, a.icloud_secret, a.time_zone,
      a.agent_token_hash is not null, a.agent_last_seen, a.agent_info
    from public.accounts a where a.id = v_account;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.account_overview(text, text)',
    'public.account_set_icloud(text, text, text, text)',
    'public.account_clear_icloud(text, text)',
    'public.account_set_time_zone(text, text, text)',
    'public.mcp_context(text, text)'
  ] loop
    execute format('revoke all on function %s from public, authenticated', f);
    execute format('grant execute on function %s to anon', f);
  end loop;
end $$;
