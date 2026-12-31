-- Cat Music accounts database (Postgres). Run once in your database (Neon, Supabase, Vercel Postgres, ...):
--   psql "$DATABASE_URL" -f server/schema.sql
-- The server also runs this CREATE TABLE IF NOT EXISTS on the first request, so running it by hand is optional.

create table if not exists catmusic_kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- key = 'users', value = { "users": [ ... ], "sessions": { "<token>": { "userId": "...", "exp": 123 } } }
-- Passwords are bcrypt hashes (bcryptjs), never plain text.
