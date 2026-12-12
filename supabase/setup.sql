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

-- JSON shape and size limits so malformed payloads or compressed TOAST blobs cannot fill the database.
alter table public.progress drop constraint if exists progress_json_types;
alter table public.progress add constraint progress_json_types check (
  jsonb_typeof(answered_ids) = 'array'
  and jsonb_typeof(flags) = 'array'
  and (session is null or jsonb_typeof(session) = 'object')
);

alter table public.progress drop constraint if exists progress_size_limit;
alter table public.progress add constraint progress_size_limit check (
  jsonb_array_length(answered_ids) <= 20000
  and jsonb_array_length(flags) <= 5000
  and octet_length(answered_ids::text) < 500000
  and octet_length(flags::text) < 1000000
  and coalesce(octet_length(session::text), 0) < 500000
);

-- Always maintain updated_at on the database server rather than trusting client clocks.
create or replace function public.set_progress_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists progress_set_updated_at on public.progress;
create trigger progress_set_updated_at
  before insert or update on public.progress
  for each row
  execute function public.set_progress_updated_at();
