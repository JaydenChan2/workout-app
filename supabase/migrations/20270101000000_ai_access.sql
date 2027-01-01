-- Anyone can now sign up in the app, so being signed in is no longer enough to use the AI. Otherwise
-- strangers could use up the free Gemini quota.
--
-- The accounts that exist when this runs can use it, and so can anyone in a crew with one of them.
-- Inviting a friend is all it takes. To allow someone else by hand:
--   insert into private.ai_accounts select id from auth.users where email = '...';

create table private.ai_accounts (
  user_id uuid primary key references auth.users on delete cascade
);
-- Nobody can read or change this from the app.
alter table private.ai_accounts enable row level security;
revoke all on private.ai_accounts from public, anon, authenticated;

insert into private.ai_accounts select id from auth.users;

create function public.can_use_ai() returns boolean
language sql stable security definer set search_path = '' as $$
  -- can_view is true for yourself and your crew.
  select auth.uid() is not null
    and exists (select 1 from private.ai_accounts where private.can_view(user_id));
$$;
revoke all on function public.can_use_ai() from public, anon;
grant execute on function public.can_use_ai() to authenticated;
