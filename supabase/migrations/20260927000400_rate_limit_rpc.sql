-- Server-side rate limiting for app routes (e.g. iCloud connection attempts).
create or replace function public.check_rate_limit(p_secret text, p_key text, p_max int, p_window_seconds int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_server(p_secret);
  perform private.rate_limit(p_key, p_max, make_interval(secs => p_window_seconds));
end;
$$;

revoke all on function public.check_rate_limit(text, text, int, int) from public, authenticated;
grant execute on function public.check_rate_limit(text, text, int, int) to anon;
