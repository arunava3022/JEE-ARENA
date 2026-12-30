import { neon } from "@neondatabase/serverless";
import { randomUUID } from "node:crypto";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required.");
const sql = neon(url);
const pid = randomUUID();
const host = "api-smoke-teacher-" + pid;
const student = "api-smoke-student-" + pid;
const code = pid.replaceAll("-", "").slice(0, 12).toUpperCase();
const attemptId = pid + ":" + student;
const paperKey = "paper-key:" + pid;
const roomKey = "pyq:" + code;
const now = Date.now();
const paper = {
  id: pid,
  title: "Neon API integration smoke test",
  min: 10,
  live: true,
  qs: [{ text: "1 + 1?", options: ["1", "2", "3", "4"], key: "B", points: 4, subject: "Math" }],
  maxMarks: 4,
};

try {
  await sql.transaction([
    sql`INSERT INTO public.arena_settings(id,value)
        VALUES (${paperKey}, ${JSON.stringify({ uid: host })}::jsonb)`,
    sql`INSERT INTO public.papers(id,data,live)
        VALUES (${pid}, ${JSON.stringify(paper)}::jsonb, 1)`,
    sql`INSERT INTO public.attempts(id,pid,uid,name,"end",answers,score)
        VALUES (${attemptId},${pid},${student},'Smoke Student',${now + 600000},'{}'::jsonb,NULL)`,
  ]);

  const saved = await sql`UPDATE public.attempts
    SET answers = ${JSON.stringify({ 0: { v: "B" } })}::jsonb
    WHERE id = ${attemptId} AND uid = ${student}
      AND score IS NULL AND "end" > ${Date.now()}
    RETURNING answers`;
  if (saved.length !== 1 || saved[0].answers?.[0]?.v !== "B") {
    throw new Error("Student answer save failed.");
  }

  const submitted = await sql`UPDATE public.attempts
    SET score = 4
    WHERE id = ${attemptId} AND uid = ${student} AND score IS NULL
    RETURNING score`;
  if (Number(submitted[0]?.score) !== 4) throw new Error("Answer submission/scoring failed.");

  const result = await sql`SELECT p.data->>'title' AS title, a.uid, a.score
    FROM public.attempts a JOIN public.papers p ON p.id = a.pid
    WHERE a.id = ${attemptId} AND a.score IS NOT NULL`;
  if (result.length !== 1 || Number(result[0].score) !== 4) {
    throw new Error("Student result retrieval failed.");
  }

  const initialRoom = {
    mode: "group", minutes: 10, ids: [1], start: 0,
    people: [{ uid: host, a: {}, done: false }],
  };
  await sql`INSERT INTO public.arena_settings(id,value)
    VALUES (${roomKey}, ${JSON.stringify(initialRoom)}::jsonb)`;
  const joined = await sql`UPDATE public.arena_settings
    SET value = jsonb_set(value, '{people}',
      (value->'people') || ${JSON.stringify([{ uid: student, a: {}, done: false }])}::jsonb)
    WHERE id = ${roomKey} AND value->>'mode' = 'group'
      AND (value->>'start')::bigint = 0
      AND jsonb_array_length(value->'people') < 12
    RETURNING value`;
  if (joined.length !== 1 || joined[0].value.people.length !== 2) {
    throw new Error("PYQ room join failed.");
  }

  const roomBeforeSave = JSON.stringify(joined[0].value);
  const roomAfterSave = {
    ...joined[0].value,
    people: joined[0].value.people.map((person) =>
      person.uid === student ? { ...person, a: { 1: "B" }, done: true } : person),
  };
  const savedRoom = await sql`UPDATE public.arena_settings
    SET value = ${JSON.stringify(roomAfterSave)}::jsonb
    WHERE id = ${roomKey} AND value = ${roomBeforeSave}::jsonb
    RETURNING value`;
  if (savedRoom.length !== 1 ||
      savedRoom[0].value.people.find((person) => person.uid === student)?.a?.[1] !== "B") {
    throw new Error("PYQ answer save failed.");
  }

  const roomResult = await sql`SELECT value->'people' AS people
    FROM public.arena_settings WHERE id = ${roomKey}`;
  const player = roomResult[0]?.people?.find((person) => person.uid === student);
  if (!player?.done || player.a?.[1] !== "B") throw new Error("PYQ result retrieval failed.");

  console.log("Passed: teacher paper creation, student attempt, answer save, submission, result retrieval, PYQ join, PYQ answer save and room result retrieval.");
} finally {
  await sql.transaction([
    sql`DELETE FROM public.arena_settings WHERE id IN (${paperKey}, ${roomKey})`,
    sql`DELETE FROM public.attempts WHERE id = ${attemptId}`,
    sql`DELETE FROM public.papers WHERE id = ${pid}`,
  ]);
  console.log("Smoke-test records cleaned up.");
}
