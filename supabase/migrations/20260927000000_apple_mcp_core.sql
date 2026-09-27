-- AppleMCP core schema.
-- Tables are locked down with RLS and no policies; every access goes through
-- SECURITY DEFINER functions that authenticate with a bearer token (stored hashed).

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Admin secret (hashed) used to authorize account creation.
create table private.settings (
  key text primary key,
  value text not null
);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  mcp_token_hash text not null unique,
  agent_token_hash text not null unique,
  agent_last_seen timestamptz,
  agent_info jsonb,
  created_at timestamptz not null default now()
);

create table public.commands (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  app text not null check (app in ('calendar', 'reminders', 'notes', 'system')),
  action text not null,
  params jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'claimed', 'succeeded', 'failed', 'expired')),
  result jsonb,
  error text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  completed_at timestamptz
);

create index commands_account_pending_idx on public.commands (account_id, created_at)
  where status = 'pending';

alter table public.accounts enable row level security;
alter table public.commands enable row level security;
revoke all on public.accounts, public.commands from anon, authenticated;

create or replace function private.hash_token(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

create or replace function private.account_for_mcp_token(p_token text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.accounts where mcp_token_hash = private.hash_token(p_token);
$$;

create or replace function private.account_for_agent_token(p_token text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.accounts where agent_token_hash = private.hash_token(p_token);
$$;

-- Create an account. Returns plaintext tokens exactly once.
create or replace function public.create_account(p_admin_secret text, p_label text)
returns table (account_id uuid, mcp_token text, agent_token text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mcp text := 'amcp_' || encode(extensions.gen_random_bytes(24), 'hex');
  v_agent text := 'amag_' || encode(extensions.gen_random_bytes(24), 'hex');
  v_id uuid;
begin
  if not exists (
    select 1 from private.settings
    where key = 'admin_secret_hash' and value = private.hash_token(p_admin_secret)
  ) then
    raise exception 'invalid admin secret' using errcode = '28000';
  end if;

  insert into public.accounts (label, mcp_token_hash, agent_token_hash)
  values (coalesce(nullif(trim(p_label), ''), 'default'), private.hash_token(v_mcp), private.hash_token(v_agent))
  returning id into v_id;

  return query select v_id, v_mcp, v_agent;
end;
$$;

-- MCP side: queue a command for the account's Mac agent.
create or replace function public.enqueue_command(p_mcp_token text, p_app text, p_action text, p_params jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := private.account_for_mcp_token(p_mcp_token);
  v_id uuid;
begin
  if v_account is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;

  insert into public.commands (account_id, app, action, params)
  values (v_account, p_app, p_action, coalesce(p_params, '{}'::jsonb))
  returning id into v_id;

  return v_id;
end;
$$;

-- MCP side: read a command's state.
create or replace function public.get_command(p_mcp_token text, p_command_id uuid)
returns table (id uuid, app text, action text, status text, result jsonb, error text, created_at timestamptz, completed_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := private.account_for_mcp_token(p_mcp_token);
begin
  if v_account is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;

  -- Commands the agent never picked up within 10 minutes are expired so they
  -- don't fire unexpectedly when the Mac wakes up later.
  update public.commands c
  set status = 'expired', completed_at = now(), error = 'Mac agent did not pick up the command within 10 minutes'
  where c.account_id = v_account and c.status = 'pending' and c.created_at < now() - interval '10 minutes';

  return query
    select c.id, c.app, c.action, c.status, c.result, c.error, c.created_at, c.completed_at
    from public.commands c
    where c.id = p_command_id and c.account_id = v_account;
end;
$$;

-- MCP side: agent connectivity.
create or replace function public.account_status(p_mcp_token text)
returns table (label text, agent_last_seen timestamptz, agent_info jsonb, pending_commands bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := private.account_for_mcp_token(p_mcp_token);
begin
  if v_account is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;

  return query
    select a.label, a.agent_last_seen, a.agent_info,
      (select count(*) from public.commands c where c.account_id = a.id and c.status = 'pending')
    from public.accounts a where a.id = v_account;
end;
$$;

-- Agent side: claim pending commands (also acts as heartbeat).
create or replace function public.agent_claim(p_agent_token text, p_agent_info jsonb default null, p_limit int default 5)
returns table (id uuid, app text, action text, params jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := private.account_for_agent_token(p_agent_token);
begin
  if v_account is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;

  update public.accounts a
  set agent_last_seen = now(), agent_info = coalesce(p_agent_info, a.agent_info)
  where a.id = v_account;

  update public.commands c
  set status = 'expired', completed_at = now(), error = 'Mac agent did not pick up the command within 10 minutes'
  where c.account_id = v_account and c.status = 'pending' and c.created_at < now() - interval '10 minutes';

  return query
    with next as (
      select c.id from public.commands c
      where c.account_id = v_account and c.status = 'pending'
      order by c.created_at
      limit greatest(1, least(p_limit, 20))
      for update skip locked
    )
    update public.commands c
    set status = 'claimed', claimed_at = now()
    from next
    where c.id = next.id
    returning c.id, c.app, c.action, c.params;
end;
$$;

-- Agent side: report a result.
create or replace function public.agent_complete(p_agent_token text, p_command_id uuid, p_ok boolean, p_result jsonb, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := private.account_for_agent_token(p_agent_token);
begin
  if v_account is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;

  update public.commands c
  set status = case when p_ok then 'succeeded' else 'failed' end,
      result = p_result,
      error = p_error,
      completed_at = now()
  where c.id = p_command_id and c.account_id = v_account and c.status = 'claimed';
end;
$$;

-- Housekeeping: drop finished commands older than 7 days (called opportunistically by the server).
create or replace function public.prune_commands()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.commands where created_at < now() - interval '7 days';
$$;

revoke all on function private.hash_token(text) from public, anon, authenticated;
revoke all on function private.account_for_mcp_token(text) from public, anon, authenticated;
revoke all on function private.account_for_agent_token(text) from public, anon, authenticated;

revoke all on function public.create_account(text, text) from public;
revoke all on function public.enqueue_command(text, text, text, jsonb) from public;
revoke all on function public.get_command(text, uuid) from public;
revoke all on function public.account_status(text) from public;
revoke all on function public.agent_claim(text, jsonb, int) from public;
revoke all on function public.agent_complete(text, uuid, boolean, jsonb, text) from public;
revoke all on function public.prune_commands() from public;

grant execute on function public.create_account(text, text) to anon;
grant execute on function public.enqueue_command(text, text, text, jsonb) to anon;
grant execute on function public.get_command(text, uuid) to anon;
grant execute on function public.account_status(text) to anon;
grant execute on function public.agent_claim(text, jsonb, int) to anon;
grant execute on function public.agent_complete(text, uuid, boolean, jsonb, text) to anon;
grant execute on function public.prune_commands() to anon;
