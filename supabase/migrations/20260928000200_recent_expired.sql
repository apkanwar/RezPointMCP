-- How many queued changes expired in the last 24 hours (for a gentle notice
-- in the dashboard's Queue tab).
create or replace function public.account_recent_expired(p_secret text, p_session text)
returns table (expired int, latest timestamptz)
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
  return query
    select count(*)::int, max(coalesce(c.completed_at, c.expires_at))
    from public.commands c
    where c.account_id = v_account and c.status = 'expired' and not c.is_read
      and coalesce(c.completed_at, c.expires_at) > now() - interval '24 hours';
end;
$$;

revoke all on function public.account_recent_expired(text, text) from public, authenticated;
grant execute on function public.account_recent_expired(text, text) to anon;
