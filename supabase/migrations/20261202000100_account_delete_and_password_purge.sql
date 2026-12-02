-- Self-serve account deletion, and removal of the retired password sign-in.
--
-- account_delete removes the user row; foreign keys cascade to the account,
-- its commands, OAuth codes and tokens, activity (with undo copies) and usage
-- counters. An active Pro subscription must be cancelled first so billing
-- can't continue for a deleted account. Stripe keeps its own billing records.
--
-- Sign-in moved to Clerk in 20260927000700_clerk_auth, so the password hash,
-- lockout counters, the old sessions table and its helper are dropped.

create or replace function public.account_delete(p_secret text, p_session text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account public.accounts;
begin
  perform private.require_server(p_secret);
  select a.* into v_account from public.accounts a where a.id = private.session_account(p_session);
  if v_account.id is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;

  if v_account.subscription_status in ('active', 'trialing', 'past_due')
     and not v_account.subscription_cancel_at_period_end then
    raise exception 'subscription_active' using errcode = 'P0001';
  end if;

  if v_account.user_id is not null then
    delete from public.users where id = v_account.user_id;
  else
    delete from public.accounts where id = v_account.id;
  end if;
end;
$$;

revoke all on function public.account_delete(text, text) from public, authenticated;
grant execute on function public.account_delete(text, text) to anon;

-- account_for_clerk without the password column (same behaviour as 20260927000800_clerk_relink).
create or replace function public.account_for_clerk(p_secret text, p_clerk_user_id text, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_account uuid;
  v_user uuid;
begin
  perform private.require_server(p_secret);
  if p_clerk_user_id is null or p_clerk_user_id !~ '^user_[A-Za-z0-9]+$' then
    raise exception 'invalid_clerk_user' using errcode = 'P0001';
  end if;

  select a.id, a.user_id into v_account, v_user from public.accounts a where a.clerk_user_id = p_clerk_user_id;

  if v_account is null then
    -- Clerk has verified this email, so it may claim the account that owns it,
    -- whether that account was never linked or linked to another Clerk instance.
    select a.id, u.id into v_account, v_user
    from public.users u join public.accounts a on a.user_id = u.id
    where lower(u.email) = v_email;

    if v_account is not null then
      update public.accounts set clerk_user_id = p_clerk_user_id where id = v_account;
    else
      insert into public.users (email) values (v_email)
      returning id into v_user;
      insert into public.accounts (label, user_id, clerk_user_id) values (v_email, v_user, p_clerk_user_id)
      returning id into v_account;
    end if;
  end if;

  update public.users u set email = v_email
  where u.id = v_user and lower(u.email) <> v_email
    and not exists (select 1 from public.users o where lower(o.email) = v_email and o.id <> v_user);

  return v_account;
end;
$$;

revoke all on function public.account_for_clerk(text, text, text) from public, authenticated;
grant execute on function public.account_for_clerk(text, text, text) to anon;

drop function if exists private.new_session(uuid);
drop table if exists public.sessions;
alter table public.users
  drop column if exists password_hash,
  drop column if exists failed_logins,
  drop column if exists locked_until;
