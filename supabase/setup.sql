-- MRM 2026: user accounts and saved progress
-- Run this ONCE in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- It is safe to run again; it will not delete existing data.

-- One row per user holding their study progress.
create table if not exists public.progress (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  answered_ids jsonb not null default '[]'::jsonb,   -- question ids the user has answered
  flags        jsonb not null default '[]'::jsonb,   -- questions the user has reported
  session      jsonb,                                -- quiz in progress (or last finished one)
  updated_at   timestamptz not null default now()
);

-- Row Level Security: every user can only ever see and change their OWN row.
alter table public.progress enable row level security;

drop policy if exists "Users read own progress"   on public.progress;
drop policy if exists "Users insert own progress" on public.progress;
drop policy if exists "Users update own progress" on public.progress;
drop policy if exists "Users delete own progress" on public.progress;

create policy "Users read own progress"   on public.progress for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own progress" on public.progress for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own progress" on public.progress for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own progress" on public.progress for delete to authenticated using ((select auth.uid()) = user_id);

-- Logged-out visitors get no access at all; logged-in users get only what the policies above allow.
revoke all on public.progress from anon;
grant select, insert, update, delete on public.progress to authenticated;

-- Basic size limits so one account cannot fill the database.
alter table public.progress drop constraint if exists progress_size_limit;
alter table public.progress add constraint progress_size_limit check (
  pg_column_size(answered_ids) < 500000 and pg_column_size(flags) < 500000 and coalesce(pg_column_size(session), 0) < 500000
);
