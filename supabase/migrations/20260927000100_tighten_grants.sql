-- Pruning runs inside agent_claim instead of being a public RPC, and the
-- `authenticated` role (unused: this app has no Supabase Auth users) gets no access.

drop function if exists public.prune_commands();

create or replace function private.prune_commands()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.commands where created_at < now() - interval '7 days';
$$;
revoke all on function private.prune_commands() from public, anon, authenticated;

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

  -- Opportunistic cleanup (~1% of polls).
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

revoke execute on function public.create_account(text, text) from authenticated;
revoke execute on function public.enqueue_command(text, text, text, jsonb) from authenticated;
revoke execute on function public.get_command(text, uuid) from authenticated;
revoke execute on function public.account_status(text) from authenticated;
revoke execute on function public.agent_claim(text, jsonb, int) from authenticated;
revoke execute on function public.agent_complete(text, uuid, boolean, jsonb, text) from authenticated;
