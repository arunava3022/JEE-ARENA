CREATE TABLE IF NOT EXISTS public.teacher_accounts (
 username text PRIMARY KEY,
 uid text UNIQUE NOT NULL,
 label text NOT NULL,
 password_hash text NOT NULL,
 failures integer NOT NULL DEFAULT 0,
 retry_after timestamptz
);
