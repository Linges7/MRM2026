# MRM2026
MCQ and a whole lot more

## User accounts (Supabase)

Optional accounts let users save answered questions, reports and their quiz in progress
to their own account. Guests can still use everything without logging in.

- `account.js` handles log in, sign up, password reset and saving progress (no external library).
- `supabase/setup.sql` creates the `progress` table with row level security, so each user can
  only read and change their own row. Run it once in Supabase: SQL Editor → New query → Run.
- Supabase settings: Authentication → URL Configuration → set **Site URL** to the live site address.
  Email confirmation and password-reset emails need either "Confirm email" turned off or a custom
  SMTP provider (Supabase's built-in email only sends to the project's own team members).
