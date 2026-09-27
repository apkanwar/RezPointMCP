-- iCloud credentials and time zone for the signed-in user (server only),
-- used to undo iCloud Calendar changes from the dashboard.
create or replace function public.account_icloud_context(p_secret text, p_session text)
returns table (icloud_apple_id text, icloud_secret text, time_zone text, agent_info jsonb, plan text)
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
    select a.icloud_apple_id, a.icloud_secret, a.time_zone, a.agent_info, a.plan
    from public.accounts a where a.id = v_account;
end;
$$;

revoke all on function public.account_icloud_context(text, text) from public, authenticated;
grant execute on function public.account_icloud_context(text, text) to anon;
