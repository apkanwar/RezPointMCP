-- Activity log (what Claude changed, with undo data for iCloud Calendar) and
-- a monthly change counter for the Free plan limit.

create table public.activity (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  app text not null check (app in ('calendar', 'reminders', 'notes', 'contacts')),
  action text not null,
  params jsonb not null default '{}'::jsonb,
  via text not null check (via in ('icloud', 'mac')),
  undo jsonb,
  undone_at timestamptz,
  created_at timestamptz not null default now()
);
create index activity_account_created_idx on public.activity (account_id, created_at desc);

create table public.usage_monthly (
  account_id uuid not null references public.accounts(id) on delete cascade,
  month date not null,
  changes int not null default 0,
  primary key (account_id, month)
);

alter table public.activity enable row level security;
alter table public.usage_monthly enable row level security;
revoke all on public.activity, public.usage_monthly from anon, authenticated;

create or replace function private.free_change_limit()
returns int language sql immutable set search_path = '' as $$ select 200 $$;

-- History window by plan: Free 7 days, Pro 30 days. Rows older than 30 days are deleted.
create or replace function private.activity_window(p_account uuid)
returns interval
language sql
stable
security definer
set search_path = ''
as $$
  select case when a.plan = 'pro' then interval '30 days' else interval '7 days' end
  from public.accounts a where a.id = p_account
$$;

create or replace function private.activity_rows(p_account uuid, p_limit int)
returns table (id uuid, app text, action text, params jsonb, via text, undoable boolean, undone_at timestamptz, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.activity old_row where old_row.account_id = p_account and old_row.created_at < now() - interval '30 days';
  return query
    select x.id, x.app, x.action, x.params, x.via, x.undo is not null and x.undone_at is null, x.undone_at, x.created_at
    from public.activity x
    where x.account_id = p_account and x.created_at > now() - private.activity_window(p_account)
    order by x.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- An undoable row, only for Pro accounts and within 30 days.
create or replace function private.activity_undo_row(p_account uuid, p_activity uuid)
returns table (id uuid, app text, action text, params jsonb, undo jsonb, plan text)
language sql
stable
security definer
set search_path = ''
as $$
  select x.id, x.app, x.action, x.params, x.undo, a.plan
  from public.activity x
  join public.accounts a on a.id = x.account_id
  where x.account_id = p_account
    and x.undo is not null and x.undone_at is null
    and x.created_at > now() - interval '30 days'
    and (p_activity is null or x.id = p_activity)
  order by x.created_at desc
  limit 1
$$;

create or replace function private.usage_row(p_account uuid)
returns table (used int, change_limit int, plan text, resets_on date)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select u.changes from public.usage_monthly u
                   where u.account_id = a.id and u.month = date_trunc('month', now() at time zone 'utc')::date), 0),
         private.free_change_limit(),
         a.plan,
         (date_trunc('month', now() at time zone 'utc') + interval '1 month')::date
  from public.accounts a where a.id = p_account
$$;

-- MCP (token-gated) -------------------------------------------------------

create or replace function public.activity_record(p_mcp_token text, p_app text, p_action text, p_params jsonb, p_undo jsonb)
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
  insert into public.activity (account_id, app, action, params, via, undo)
  values (v_account, p_app, p_action, coalesce(p_params, '{}'::jsonb), 'icloud', p_undo)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.activity_list(p_mcp_token text, p_limit int default 20)
returns table (id uuid, app text, action text, params jsonb, via text, undoable boolean, undone_at timestamptz, created_at timestamptz)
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
  return query select * from private.activity_rows(v_account, p_limit);
end;
$$;

create or replace function public.activity_for_undo(p_mcp_token text, p_activity uuid)
returns table (id uuid, app text, action text, params jsonb, undo jsonb, plan text)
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
  return query select * from private.activity_undo_row(v_account, p_activity);
end;
$$;

create or replace function public.activity_mark_undone(p_mcp_token text, p_activity uuid)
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
  update public.activity set undone_at = now()
  where id = p_activity and account_id = v_account and undone_at is null;
  return found;
end;
$$;

-- Counts one change. Free accounts are refused past the monthly limit.
create or replace function public.usage_consume(p_mcp_token text)
returns table (allowed boolean, used int, change_limit int, plan text, resets_on date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := private.account_for_mcp_token(p_mcp_token);
  v_plan text;
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_used int;
begin
  if v_account is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  select a.plan into v_plan from public.accounts a where a.id = v_account;

  insert into public.usage_monthly (account_id, month, changes) values (v_account, v_month, 0)
  on conflict (account_id, month) do nothing;
  select u.changes into v_used from public.usage_monthly u
  where u.account_id = v_account and u.month = v_month for update;

  if v_plan <> 'pro' and v_used >= private.free_change_limit() then
    return query select false, v_used, private.free_change_limit(), v_plan, (v_month + interval '1 month')::date;
    return;
  end if;
  update public.usage_monthly set changes = changes + 1 where account_id = v_account and month = v_month;
  return query select true, v_used + 1, private.free_change_limit(), v_plan, (v_month + interval '1 month')::date;
end;
$$;

-- Dashboard (session + server secret) ------------------------------------

create or replace function public.account_activity(p_secret text, p_session text, p_limit int default 50)
returns table (id uuid, app text, action text, params jsonb, via text, undoable boolean, undone_at timestamptz, created_at timestamptz)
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
  return query select * from private.activity_rows(v_account, p_limit);
end;
$$;

create or replace function public.account_activity_for_undo(p_secret text, p_session text, p_activity uuid)
returns table (id uuid, app text, action text, params jsonb, undo jsonb, plan text)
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
  return query select * from private.activity_undo_row(v_account, p_activity);
end;
$$;

create or replace function public.account_activity_mark_undone(p_secret text, p_session text, p_activity uuid)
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
  update public.activity set undone_at = now()
  where id = p_activity and account_id = v_account and undone_at is null;
  return found;
end;
$$;

create or replace function public.account_usage(p_secret text, p_session text)
returns table (used int, change_limit int, plan text, resets_on date)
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
  return query select * from private.usage_row(v_account);
end;
$$;

-- Mac changes: log them when the helper reports success.
create or replace function private.log_mac_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'succeeded' and old.status is distinct from 'succeeded'
     and not new.is_read and new.app in ('calendar', 'reminders', 'notes') then
    insert into public.activity (account_id, app, action, params, via, created_at)
    values (new.account_id, new.app, new.action, new.params, 'mac', coalesce(new.completed_at, now()));
  end if;
  return new;
end;
$$;

create trigger commands_log_activity
after update of status on public.commands
for each row execute function private.log_mac_activity();

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.activity_record(text, text, text, jsonb, jsonb)',
    'public.activity_list(text, int)',
    'public.activity_for_undo(text, uuid)',
    'public.activity_mark_undone(text, uuid)',
    'public.usage_consume(text)',
    'public.account_activity(text, text, int)',
    'public.account_activity_for_undo(text, text, uuid)',
    'public.account_activity_mark_undone(text, text, uuid)',
    'public.account_usage(text, text)'
  ] loop
    execute format('revoke all on function %s from public, authenticated', f);
    execute format('grant execute on function %s to anon', f);
  end loop;
end $$;

revoke all on function private.log_mac_activity() from public, anon, authenticated;
