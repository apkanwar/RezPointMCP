-- Stripe billing for the Pro plan.
--
-- The Vercel app verifies Stripe webhook signatures and calls
-- stripe_apply_event (server-secret gated). Events are idempotent (by event
-- id) and ordered (older events than the last applied one are ignored).

alter table public.accounts
  add column stripe_customer_id text unique,
  add column stripe_subscription_id text unique,
  add column subscription_status text,
  add column subscription_period_end timestamptz,
  add column subscription_cancel_at_period_end boolean not null default false,
  add column stripe_event_at timestamptz;

create table private.stripe_events (
  id text primary key,
  type text not null,
  outcome text,
  received_at timestamptz not null default now()
);

create or replace function public.stripe_apply_event(
  p_secret text,
  p_event_id text,
  p_event_type text,
  p_event_created timestamptz,
  p_account_id text,
  p_customer text,
  p_subscription text,
  p_status text,
  p_period_end timestamptz,
  p_cancel_at_period_end boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account public.accounts;
  v_plan text;
  v_outcome text;
begin
  perform private.require_server(p_secret);

  insert into private.stripe_events (id, type) values (p_event_id, p_event_type)
  on conflict (id) do nothing;
  if not found then
    return 'duplicate';
  end if;

  -- Match the account: explicit reference first, then known subscription/customer.
  if p_account_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_account from public.accounts a where a.id = p_account_id::uuid;
  end if;
  if v_account.id is null and p_subscription is not null then
    select * into v_account from public.accounts a where a.stripe_subscription_id = p_subscription;
  end if;
  if v_account.id is null and p_customer is not null then
    select * into v_account from public.accounts a where a.stripe_customer_id = p_customer;
  end if;

  if v_account.id is null then
    v_outcome := 'unmatched';
  elsif v_account.stripe_event_at is not null and p_event_created < v_account.stripe_event_at then
    v_outcome := 'stale';
  elsif v_account.stripe_subscription_id is not null and p_subscription is not null
        and v_account.stripe_subscription_id <> p_subscription
        and v_account.subscription_status in ('active', 'trialing', 'past_due')
        and p_status not in ('active', 'trialing', 'past_due') then
    -- An old, different subscription ending doesn't downgrade a current one.
    v_outcome := 'ignored_other_subscription';
  else
    -- past_due keeps Pro while Stripe retries the payment.
    v_plan := case when p_status in ('active', 'trialing', 'past_due') then 'pro' else 'free' end;

    update public.accounts a set
      stripe_customer_id = coalesce(p_customer, a.stripe_customer_id),
      stripe_subscription_id = coalesce(p_subscription, a.stripe_subscription_id),
      subscription_status = p_status,
      subscription_period_end = coalesce(p_period_end, a.subscription_period_end),
      subscription_cancel_at_period_end = coalesce(p_cancel_at_period_end, false),
      stripe_event_at = p_event_created,
      plan = v_plan
    where a.id = v_account.id;

    -- Re-time changes already waiting for the Mac to match the new plan.
    if v_plan = 'pro' and v_account.plan <> 'pro' then
      update public.commands c set expires_at = null
      where c.account_id = v_account.id and c.status = 'pending' and not c.is_read;
    elsif v_plan = 'free' and v_account.plan = 'pro' then
      update public.commands c set expires_at = now() + interval '24 hours'
      where c.account_id = v_account.id and c.status = 'pending' and not c.is_read and c.expires_at is null;
    end if;

    v_outcome := 'applied:' || v_plan;
  end if;

  update private.stripe_events set outcome = v_outcome where id = p_event_id;
  return v_outcome;
end;
$$;

-- Overview now carries billing state and the account id (used as the Stripe
-- checkout client_reference_id).
drop function public.account_overview(text, text);
create function public.account_overview(p_secret text, p_session text)
returns table (
  account_id uuid,
  email text,
  agent_configured boolean,
  agent_last_seen timestamptz,
  agent_info jsonb,
  personal_token_configured boolean,
  connections jsonb,
  icloud_apple_id text,
  icloud_connected_at timestamptz,
  time_zone text,
  plan text,
  subscription_status text,
  subscription_period_end timestamptz,
  subscription_cancel_at_period_end boolean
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
    select a.id,
      u.email,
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
      a.plan,
      a.subscription_status,
      a.subscription_period_end,
      a.subscription_cancel_at_period_end
    from public.accounts a
    join public.users u on u.id = a.user_id
    where a.id = v_account;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.stripe_apply_event(text, text, text, timestamptz, text, text, text, text, timestamptz, boolean)',
    'public.account_overview(text, text)'
  ] loop
    execute format('revoke all on function %s from public, authenticated', f);
    execute format('grant execute on function %s to anon', f);
  end loop;
end $$;
