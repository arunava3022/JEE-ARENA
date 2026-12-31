CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS public.teacher_classes (
 uid text PRIMARY KEY,
 code text UNIQUE NOT NULL,
 label text NOT NULL,
 password_hash text NOT NULL,
 revision integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS public.class_students (
 teacher text REFERENCES public.teacher_classes(uid) ON DELETE CASCADE,
 student text NOT NULL,
 revision integer,
 expires_at timestamptz,
 failures integer NOT NULL DEFAULT 0,
 retry_after timestamptz,
 PRIMARY KEY (teacher,student)
);
CREATE INDEX IF NOT EXISTS class_students_student_idx ON public.class_students(student);
