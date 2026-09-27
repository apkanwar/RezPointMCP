-- Plans + an editable queue for Mac helper commands.
--
-- Free: queued changes wait up to 24 hours for the Mac. Pro: they wait until
-- the Mac comes back. Reads always expire quickly (a stale answer is useless).
-- Pending commands can be listed, edited and cancelled until the Mac claims them.

alter table public.accounts
  add column plan text not null default 'free' check (plan in ('free', 'pro'));

alter table public.commands
  add column expires_at timestamptz,
  add column is_read boolean not null default false,
  add column updated_at timestamptz;

alter table public.commands drop constraint commands_status_check;
alter table public.commands add constraint commands_status_check
  check (status in ('pending', 'claimed', 'succeeded', 'failed', 'expired', 'cancelled'));

update public.commands set expires_at = created_at + interval '24 hours' where status = 'pending';

-- Shared expiry sweep for one account.
create or replace function private.expire_commands(p_account uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.commands c
  set status = 'expired', completed_at = now(),
      error = case when c.is_read
        then 'The Mac helper was offline, so this lookup was skipped.'
        else 'The Mac helper stayed offline until this change expired (24 hours on the Free plan).' end
  where c.account_id = p_account and c.status = 'pending'
    and c.expires_at is not null and c.expires_at < now();
$$;
revoke all on function private.expire_commands(uuid) from public, anon, authenticated;

-- Queue a command. Expiry is decided here from the account's plan.
drop function public.enqueue_command(text, text, text, jsonb);
create function public.enqueue_command(p_mcp_token text, p_app text, p_action text, p_params jsonb, p_is_read boolean default false)
returns table (id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := private.account_for_mcp_token(p_mcp_token);
  v_plan text;
  v_expires timestamptz;
begin
  if v_account is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  select a.plan into v_plan from public.accounts a where a.id = v_account;

  v_expires := case
    when p_is_read then now() + interval '2 minutes'
    when v_plan = 'pro' then null
    else now() + interval '24 hours'
  end;

  return query
    insert into public.commands (account_id, app, action, params, is_read, expires_at)
    values (v_account, p_app, p_action, coalesce(p_params, '{}'::jsonb), p_is_read, v_expires)
    returning public.commands.id, public.commands.expires_at;
end;
$$;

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
  perform private.expire_commands(v_account);
  return query
    select c.id, c.app, c.action, c.status, c.result, c.error, c.created_at, c.completed_at
    from public.commands c
    where c.id = p_command_id and c.account_id = v_account;
end;
$$;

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

  perform private.expire_commands(v_account);

  if random() < 0.01 then
    perform private.prune_commands();
  end if;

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

-- Prune finished commands after 7 days, but never pending ones (Pro queues can wait indefinitely).
create or replace function private.prune_commands()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.commands
  where created_at < now() - interval '7 days' and status not in ('pending', 'claimed');
$$;

-- ------------------------------------------------------------ queue editing

create or replace function private.pending_for(p_account uuid)
returns table (id uuid, app text, action text, params jsonb, created_at timestamptz, updated_at timestamptz, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.app, c.action, c.params, c.created_at, c.updated_at, c.expires_at
  from public.commands c
  where c.account_id = p_account and c.status = 'pending' and not c.is_read
  order by c.created_at;
$$;
revoke all on function private.pending_for(uuid) from public, anon, authenticated;

create or replace function public.queue_list(p_mcp_token text)
returns table (id uuid, app text, action text, params jsonb, created_at timestamptz, updated_at timestamptz, expires_at timestamptz)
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
  perform private.expire_commands(v_account);
  return query select * from private.pending_for(v_account);
end;
$$;

-- Replace a pending command's params (the server validates the merged params).
-- Returns no row when the command is no longer pending (e.g. the Mac just took it).
create or replace function public.queue_update(p_mcp_token text, p_command_id uuid, p_params jsonb)
returns table (id uuid, app text, action text, params jsonb, created_at timestamptz, updated_at timestamptz, expires_at timestamptz)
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
  perform private.expire_commands(v_account);
  return query
    update public.commands c
    set params = p_params, updated_at = now()
    where c.id = p_command_id and c.account_id = v_account and c.status = 'pending' and not c.is_read
    returning c.id, c.app, c.action, c.params, c.created_at, c.updated_at, c.expires_at;
end;
$$;

create or replace function public.queue_cancel(p_mcp_token text, p_command_id uuid)
returns boolean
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
  update public.commands c
  set status = 'cancelled', completed_at = now()
  where c.id = p_command_id and c.account_id = v_account and c.status = 'pending';
  return found;
end;
$$;

-- Dashboard (session) variants.
create or replace function public.account_queue(p_secret text, p_session text)
returns table (id uuid, app text, action text, params jsonb, created_at timestamptz, updated_at timestamptz, expires_at timestamptz)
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
  perform private.expire_commands(v_account);
  return query select * from private.pending_for(v_account);
end;
$$;

create or replace function public.account_queue_cancel(p_secret text, p_session text, p_command_id uuid)
returns boolean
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
  update public.commands c
  set status = 'cancelled', completed_at = now()
  where c.id = p_command_id and c.account_id = v_account and c.status = 'pending';
  return found;
end;
$$;

-- ------------------------------------------------- plan in overview/context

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
  time_zone text,
  plan text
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
      a.time_zone,
      a.plan
    from public.accounts a
    join public.users u on u.id = a.user_id
    where a.id = v_account;
end;
$$;

drop function public.mcp_context(text, text);
create function public.mcp_context(p_secret text, p_mcp_token text)
returns table (
  account_id uuid,
  icloud_apple_id text,
  icloud_secret text,
  time_zone text,
  agent_configured boolean,
  agent_last_seen timestamptz,
  agent_info jsonb,
  plan text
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
      a.agent_token_hash is not null, a.agent_last_seen, a.agent_info, a.plan
    from public.accounts a where a.id = v_account;
end;
$$;

-- ------------------------------------------------------------------ grants

do $$
declare
  f text;
begin
  -- Token-gated (bearer token is the credential).
  foreach f in array array[
    'public.enqueue_command(text, text, text, jsonb, boolean)',
    'public.queue_list(text)',
    'public.queue_update(text, uuid, jsonb)',
    'public.queue_cancel(text, uuid)'
  ] loop
    execute format('revoke all on function %s from public, authenticated', f);
    execute format('grant execute on function %s to anon', f);
  end loop;
  -- Server-secret gated.
  foreach f in array array[
    'public.account_queue(text, text)',
    'public.account_queue_cancel(text, text, uuid)',
    'public.account_overview(text, text)',
    'public.mcp_context(text, text)'
  ] loop
    execute format('revoke all on function %s from public, authenticated', f);
    execute format('grant execute on function %s to anon', f);
  end loop;
end $$;
