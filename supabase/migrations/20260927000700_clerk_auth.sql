-- Sign-in moves to Clerk (verified email, password reset, social login).
--
-- The Vercel app verifies the Clerk session and then identifies the account to
-- the database as 'clerk:<userId>' through the existing server-secret gated
-- RPCs (every p_session parameter). Only callers holding the server secret can
-- reach those RPCs, so the identifier can't be forged from a browser.

alter table public.accounts add column clerk_user_id text unique;

-- Resolve an app "session" to an account: Clerk identities only.
create or replace function private.session_account(p_session text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id from public.accounts a
  where p_session like 'clerk:%' and a.clerk_user_id = substr(p_session, 7);
$$;

-- Create or refresh the account for a Clerk user with a verified email.
-- An existing account with the same email (from the old password sign-up) is
-- linked instead of duplicated, since Clerk has verified the address.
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
    select a.id, u.id into v_account, v_user
    from public.users u join public.accounts a on a.user_id = u.id
    where lower(u.email) = v_email and a.clerk_user_id is null;

    if v_account is not null then
      update public.accounts set clerk_user_id = p_clerk_user_id where id = v_account;
    else
      insert into public.users (email, password_hash) values (v_email, '!clerk')
      returning id into v_user;
      insert into public.accounts (label, user_id, clerk_user_id) values (v_email, v_user, p_clerk_user_id)
      returning id into v_account;
    end if;
  end if;

  -- Keep the email in sync with Clerk (used for display and Stripe receipts).
  update public.users u set email = v_email
  where u.id = v_user and lower(u.email) <> v_email
    and not exists (select 1 from public.users o where lower(o.email) = v_email and o.id <> v_user);

  return v_account;
end;
$$;

revoke all on function public.account_for_clerk(text, text, text) from public, authenticated;
grant execute on function public.account_for_clerk(text, text, text) to anon;

-- The app's own password sign-in is retired.
drop function if exists public.auth_signup(text, text, text, text);
drop function if exists public.auth_login(text, text, text, text);
drop function if exists public.auth_logout(text, text);
delete from public.sessions;
