-- Moving between Clerk instances (development -> production) gives every user
-- a new Clerk user id. Link the new id to the existing account with the same
-- verified email instead of failing on the duplicate email.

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
      insert into public.users (email, password_hash) values (v_email, '!clerk')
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
