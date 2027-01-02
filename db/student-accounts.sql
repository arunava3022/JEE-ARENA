CREATE TABLE IF NOT EXISTS public.student_accounts (
 username text PRIMARY KEY, uid text UNIQUE NOT NULL, password_hash text NOT NULL,
 session_hash text UNIQUE, expires timestamptz, failures integer NOT NULL DEFAULT 0, retry_after timestamptz
);
