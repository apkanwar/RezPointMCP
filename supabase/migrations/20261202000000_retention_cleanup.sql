-- Scheduled retention, so the periods in the privacy policy hold even for
-- accounts that never open their activity or whose Mac never checks in.
--
-- Until now old rows were only removed opportunistically: activity when its
-- owner listed it, finished commands on ~1% of Mac helper polls. A daily
-- pg_cron job now applies every retention period in one place.
--
--   activity (including undo copies)          30 days
--   finished Mac helper commands               7 days
--   finished lookups (read results)            1 day
--   commands claimed but never finished        7 days
--   revoked / expired OAuth tokens            30 days after revocation or expiry
--   expired OAuth authorization codes          1 day after expiry
--   rate-limit counters (keyed by IP)          1 day
--   monthly usage counters                    12 months
--   Stripe webhook event ids                  90 days
--
-- Pending changes on Pro accounts are kept until the Mac claims them, as the
-- plan promises; Free pending changes expire after 24 hours and are then
-- removed with the other finished commands.

create extension if not exists pg_cron;

create or replace function private.daily_cleanup()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_activity int;
  v_commands int;
  v_reads int;
  v_stuck int;
  v_tokens int;
  v_codes int;
  v_limits int;
  v_usage int;
  v_events int;
begin
  -- Expire Free pending changes for every account, not just ones that poll.
  update public.commands c
  set status = 'expired', completed_at = now(),
      error = case when c.is_read
        then 'The Mac helper was offline, so this lookup was skipped.'
        else 'The Mac helper stayed offline until this change expired (24 hours on the Free plan).' end
  where c.status = 'pending' and c.expires_at is not null and c.expires_at < now();

  delete from public.activity where created_at < now() - interval '30 days';
  get diagnostics v_activity = row_count;

  delete from public.commands
  where is_read and status in ('succeeded', 'failed', 'expired', 'cancelled')
    and coalesce(completed_at, created_at) < now() - interval '1 day';
  get diagnostics v_reads = row_count;

  delete from public.commands
  where status in ('succeeded', 'failed', 'expired', 'cancelled')
    and coalesce(completed_at, created_at) < now() - interval '7 days';
  get diagnostics v_commands = row_count;

  delete from public.commands
  where status = 'claimed' and coalesce(claimed_at, created_at) < now() - interval '7 days';
  get diagnostics v_stuck = row_count;

  delete from public.oauth_tokens
  where (revoked_at is not null and revoked_at < now() - interval '30 days')
     or refresh_expires_at < now() - interval '30 days';
  get diagnostics v_tokens = row_count;

  delete from public.oauth_codes where expires_at < now() - interval '1 day';
  get diagnostics v_codes = row_count;

  delete from private.rate_limits where window_start < now() - interval '1 day';
  get diagnostics v_limits = row_count;

  delete from public.usage_monthly where month < (date_trunc('month', now()) - interval '12 months')::date;
  get diagnostics v_usage = row_count;

  delete from private.stripe_events where received_at < now() - interval '90 days';
  get diagnostics v_events = row_count;

  return jsonb_build_object(
    'activity', v_activity, 'commands', v_commands, 'reads', v_reads, 'stuck', v_stuck,
    'oauth_tokens', v_tokens, 'oauth_codes', v_codes, 'rate_limits', v_limits,
    'usage_monthly', v_usage, 'stripe_events', v_events
  );
end;
$$;

revoke all on function private.daily_cleanup() from public, anon, authenticated;

-- 04:23 UTC every day. Re-running the migration replaces the job.
select cron.unschedule(jobid) from cron.job where jobname = 'rezpoint-daily-cleanup';
select cron.schedule('rezpoint-daily-cleanup', '23 4 * * *', 'select private.daily_cleanup()');
